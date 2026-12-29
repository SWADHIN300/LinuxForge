"""Privileged, temporary-rootfs integration checks for the foreground runner."""
import os
from pathlib import Path
import pwd
import re
import selectors
import shutil
import signal
import subprocess
import tempfile


REPO = Path(__file__).resolve().parent
ENGINE = REPO / "mycontainer_linux"
CGROUP = Path("/sys/fs/cgroup")


def copy_shell(root):
    shell = Path("/bin/sh")
    (root / "bin").mkdir()
    shutil.copy2(shell.resolve(), root / "bin/sh")
    dependencies = subprocess.check_output(["ldd", shell], text=True)
    for filename in re.findall(r"(/[^\s()]+)", dependencies):
        destination = root / filename.lstrip("/")
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(filename, destination)


def check_launch(root, uid):
    payload = '"/probe" "$@" || exit 1; exit 37'
    args = [ENGINE, "contained", "-m", root, "-u", str(uid), "-c",
            "/bin/sh", "-c", payload, "sh", "two words", "--json", "$(literal)"]
    with open(__file__, "rb") as inherited, subprocess.Popen(
        args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, pass_fds=(inherited.fileno(),)
    ) as run:
        try:
            with selectors.DefaultSelector() as ready:
                ready.register(run.stdout, selectors.EVENT_READ)
                assert ready.select(10), "payload did not start within 10 seconds"
            first = run.stdout.readline().decode()
            match = re.fullmatch(
                rf"hostname=(linuxforge-[A-Za-z0-9]+) pid=2 uid={uid} gid={uid} files=64/64\n",
                first,
            )
            assert match, f"unexpected probe output {first!r}"
            group = CGROUP / match[1]
            pids = (group / "cgroup.procs").read_text().split()
            assert len(pids) == 2, pids
            for pid in pids:
                proc = Path("/proc") / pid
                for ns in ("pid", "uts", "ipc", "net", "mnt", "user", "cgroup"):
                    assert os.readlink(proc / "ns" / ns) != os.readlink(f"/proc/self/ns/{ns}"), ns
                status = dict(line.split(":", 1) for line in (proc / "status").read_text().splitlines())
                for field in ("CapInh", "CapPrm", "CapEff", "CapBnd", "CapAmb"):
                    assert int(status[field], 16) == 0, field
                assert status["NoNewPrivs"].strip() == "1"
                assert status["Seccomp"].strip() == "2"
                assert status["Groups"].strip() == ""
                account = pwd.getpwnam("nobody")
                assert (proc / "uid_map").read_text().split() == [str(uid), str(account.pw_uid), "1"]
                assert (proc / "gid_map").read_text().split() == [str(uid), str(account.pw_gid), "1"]
                assert all(os.readlink(fd) != str(Path(__file__).resolve())
                           for fd in (proc / "fd").iterdir())
                assert not (proc / "root/proc/self").exists()
                assert len((proc / "net/dev").read_text().splitlines()) == 3  # loopback only
            for file, value in {"memory.max": "1073741824", "memory.swap.max": "0",
                                "cpu.weight": "25", "pids.max": "64"}.items():
                assert (group / file).read_text().strip() == value, file
            if (group / "io.weight").exists():
                assert "default 50" in (group / "io.weight").read_text()
            else:
                assert "rbps=16777216" in (group / "io.max").read_text()
            if uid:
                run.send_signal(signal.SIGTERM)
            else:
                run.stdin.close()
            code = run.wait(timeout=10)
            output = run.stdout.read().decode().splitlines()
            assert code == (137 if uid else 37), (code, output)
            assert output == ["argv[1]=two words", "argv[2]=--json", "argv[3]=$(literal)",
                              "seccomp_check=ok rootfs_readonly=ok"], output
            assert not group.exists(), group
        finally:
            if run.poll() is None:
                run.terminate()
                run.wait(timeout=10)


def main():
    if os.geteuid():
        raise SystemExit("Run as root on a cgroup v2 Linux host")
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        root.chmod(0o755)
        copy_shell(root)
        subprocess.run(["cc", "-Wall", "-Wextra", "-static", REPO / "examples/contained/probe.c",
                        "-o", root / "probe"], check=True)
        for uid in (0, 1234):
            check_launch(root, uid)
        for args, code in [(["-u", "-1", "-m", root, "-c", "/probe"], 2),
                           (["-m", "/", "-c", "/probe"], 125),
                           (["-m", root, "-c", "/missing"], 127)]:
            assert subprocess.run([ENGINE, "contained", *args], timeout=10).returncode == code
    print("Foreground container integration checks passed")


if __name__ == "__main__":
    main()

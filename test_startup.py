"""Live native startup tests. Run as root in a private PID and network namespace."""
import json
import os
import subprocess
import tarfile
import tempfile
import time
from pathlib import Path

from test_json import ENGINE, check_failed_start, query


def build_shell_image(root):
    paths = {"/bin/sh", "/bin/sleep"}
    for program in list(paths):
        deps = subprocess.check_output(["ldd", program], text=True)
        paths.update(word for word in deps.split() if word.startswith("/"))
    with tarfile.open(root / "shell.tar.gz", "w:gz", dereference=True) as archive:
        for path in sorted(paths):
            archive.add(path, arcname=path.lstrip("/"))
    subprocess.run([ENGINE, "image", "push", "shell:test", "shell.tar.gz"],
                   cwd=root, check=True, stdout=subprocess.DEVNULL)


def run_tests(root):
    check_failed_start(root, "exec /bin/sh", "--name=empty-rootfs")
    build_shell_image(root)
    image = "--image=shell:test"
    check_failed_start(root, "command not found", image, "/missing")
    check_failed_start(root, "code 42", image, "exit 42")
    print("Missing shell, missing command and immediate startup errors passed.")

    def launch(command):
        output = subprocess.check_output([ENGINE, "run", "--json", image, command],
                                         cwd=root, timeout=5)
        return json.loads(output)

    once = launch("exit 0")
    assert once["status"] == "exited" and once["runtime_live"] is False, once
    live = launch("exec /bin/sleep 1")
    assert live["status"] == "running" and live["runtime_live"] is True, live
    assert [row["id"] for row in query(root, "commit", "ls", "--live")] == [live["id"]]
    state_file = root / "containers" / live["id"] / "state.json"
    for _ in range(60):
        time.sleep(0.05)
        state = json.loads(state_file.read_text())
        if state["status"] == "exited":
            break
    assert state["status"] == "exited" and state["pid"] == 0, state
    assert state["runtime_live"] is False and "failure_reason" not in state
    assert query(root, "rm", live["id"])["success"]
    print("Short-lived success and running-to-exited transition passed.")

    # Simulate a saved network whose bridge disappeared after a reboot.
    network = root / "network"
    network.mkdir()
    (network / "state.json").write_text('{"connections":[]}')
    check_failed_start(root, "attach veth", image, "exit 0")
    assert query(root, "network", "ls")["containers"] == []
    print("Missing network bridge failed before the command ran.")

    subprocess.run(["ip", "link", "add", "mycontainer0", "type", "bridge"], check=True)
    subprocess.run(["ip", "link", "set", "mycontainer0", "up"], check=True)
    check_failed_start(root, "command not found", image, "/missing")
    assert query(root, "network", "ls")["containers"] == []
    assert launch("exit 0")["status"] == "exited"
    print("Network setup and cleanup after a command failure passed.")


if __name__ == "__main__":
    if os.getpid() != 1:
        raise SystemExit("Use sudo make test-startup to run in private namespaces.")
    with tempfile.TemporaryDirectory() as directory:
        run_tests(Path(directory))

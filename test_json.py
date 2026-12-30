"""Regression checks for the engine's dashboard-facing JSON commands."""
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path


ENGINE = Path(__file__).resolve().with_name("mycontainer_linux")
CONTAINER = "1234abcd"


def query(root, *args):
    result = subprocess.run(
        [ENGINE, *args, "--json"], cwd=root, check=True, stdout=subprocess.PIPE, text=True
    )
    return json.loads(result.stdout)


def check_live(root):
    root = root / "inventory"
    fixtures = [
        ("11111111", "running", 0, "simulated"),
        ("22222222", "running", os.getpid(), "inactive"),
        ("33333333", "running", 2147483647, "inactive"),
        ("44444444", "stopped", 0, "stopped"),
    ]
    for cid, status, pid, _ in fixtures:
        directory = root / "containers" / cid
        directory.mkdir(parents=True)
        (directory / "state.json").write_text(json.dumps({"id": cid, "status": status, "pid": pid}))
    assert query(root, "commit", "ls", "--live") == []
    assert query(root, "stats", "--all") == []
    assert not list(root.glob("stats/*.db"))
    rows = query(root, "commit", "ls")
    assert all(row["runtime_live"] is False for row in rows)
    assert {row["id"]: row["status"] for row in rows} == {
        cid: expected for cid, _, _, expected in fixtures
    }


def check_logs(root):
    restored = root / "containers" / "128c0b57"
    restored.mkdir(parents=True)
    (restored / "state.json").write_text(json.dumps({"id": restored.name, "status": "restored"}))
    result = query(root, "logs", restored.name, "--tail=100")
    assert result == {"container_id": restored.name, "total_lines": 0, "lines": []}
    assert not (root / "logs" / f"{restored.name}.log").exists()

    missing = subprocess.run(
        [ENGINE, "logs", "deadbeef", "--json"], cwd=root, capture_output=True, text=True
    )
    assert missing.returncode != 0 and "logs not found" in missing.stderr

    messages = [f'{i}\t"quoted" \\ text' for i in range(173)]
    messages[30] += "x" * 2500
    stamp = "2026-01-01T01:02:03Z"
    logs = root / "logs"
    logs.mkdir()
    (logs / f"{CONTAINER}.log").write_text("".join(f"[{stamp}] {msg}\n" for msg in messages))
    expected = [{"timestamp": stamp, "message": msg} for msg in messages]
    for options, lines in [((), expected), (("--tail=3",), expected[-3:])]:
        result = query(root, "logs", CONTAINER, *options)
        assert result["total_lines"] == len(expected)
        assert result["lines"] == lines


def check_stats(root):
    stats = root / "stats"
    stats.mkdir()
    now = int(time.time())
    points = [{"timestamp": now - i, "memory_usage": i} for i in range(173)]
    records = [{"timestamp": now - 600}, *points]
    (stats / f"{CONTAINER}.db").write_text("".join(json.dumps(row) + "\n" for row in records))
    assert query(root, "stats", CONTAINER, "--history=5")["datapoints"] == points


def check_health(root):
    container = root / "containers" / CONTAINER
    container.mkdir(parents=True)
    state = {"id": CONTAINER, "pid": 0, "status": "running",
             "healthcheck": {"command": "true", "status": "unknown"}}
    (container / "state.json").write_text(json.dumps(state))
    result = query(root, "health", CONTAINER, "--run")
    assert result == {"container_id": CONTAINER, "status": "skipped", "exit_code": None}
    assert not (container / "health_history.jsonl").exists()


def check_remove(root):
    root = root / "removal"
    container = root / "containers" / CONTAINER
    container.mkdir(parents=True)
    neighbor = root / "containers" / "128c0b57"
    neighbor.mkdir()
    (neighbor / "state.json").write_text(json.dumps({"id": neighbor.name, "status": "stopped", "pid": 0}))
    state = container / "state.json"
    sentinel = root / "host-data"
    sentinel.write_text("preserve me")
    (container / "volume").symlink_to(sentinel)
    (container / "rootfs").mkdir()
    (container / "rootfs" / "file").write_text("temporary")
    log = root / "logs" / f"{CONTAINER}.log"
    log.parent.mkdir()
    log.write_text("current log")
    rotated = log.with_suffix(".log.1")
    rotated.write_text("old log")
    stats = root / "stats" / f"{CONTAINER}.db"
    stats.parent.mkdir()
    stats.touch()
    network = root / "network" / "state.json"
    network.parent.mkdir()
    network.write_text(json.dumps({"connections": [
        {"container_id": CONTAINER, "connected_to": ["128c0b57"]},
        {"container_id": "128c0b57", "connected_to": [CONTAINER]},
    ]}))

    def reject(identifier, code):
        result = subprocess.run([ENGINE, "rm", identifier, "--json"], cwd=root, capture_output=True)
        assert result.returncode == code, result.stderr

    saved = {"id": CONTAINER, "status": "running", "pid": os.getpid(), "rootfs": str(sentinel)}
    state.write_text(json.dumps(saved))
    reject(CONTAINER, 4)
    state.write_text(json.dumps({**saved, "pid": 0, "stack_name": "test"}))
    reject(CONTAINER, 4)
    reject("../other", 1)
    reject("deadbeef", 3)
    state.write_text(json.dumps({**saved, "pid": 0, "id": "deadbeef"}))
    reject(CONTAINER, 1)
    assert all(file.exists() for file in (state, log, rotated, stats))

    state.write_text(json.dumps({**saved, "pid": 0}))
    assert query(root, "rm", CONTAINER) == {"success": True, "container_id": CONTAINER}
    assert not any(file.exists() for file in (container, log, rotated, stats))
    assert sentinel.read_text() == "preserve me"
    assert [row["id"] for row in query(root, "commit", "ls")] == ["128c0b57"]
    remaining = query(root, "network", "ls")["containers"]
    assert len(remaining) == 1 and remaining[0]["container_id"] == "128c0b57"
    assert remaining[0]["connected_to"] == []
    reject(CONTAINER, 3)
    assert query(root, "rm", neighbor.name)["success"]
    assert query(root, "commit", "ls") == []


def check_network(root):
    network = root / "network"
    network.mkdir()
    connections = [
        {"container_id": f"{i:08x}", "container_name": f'node {i} ] " {{',
         "connected_to": [f"{(i + j) % 55:08x}" for j in range(1, 16)]}
        for i in range(55)
    ]
    (network / "state.json").write_text(json.dumps({"connections": connections}))
    nodes = query(root, "network", "ls")["containers"]
    assert [(row["container_id"], row["name"], row["connected_to"]) for row in nodes] == [
        (row["container_id"], row["container_name"], row["connected_to"]) for row in connections
    ]


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        for check in (check_live, check_logs, check_stats, check_health, check_network, check_remove):
            check(root)
            print(f"{check.__name__} passed")

"""Regression checks for the engine's dashboard-facing JSON commands."""
import json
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
        for check in (check_logs, check_stats, check_health, check_network):
            check(root)
            print(f"{check.__name__} passed")

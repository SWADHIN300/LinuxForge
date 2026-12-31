#!/usr/bin/env bash
# Run after make in WSL with iproute2, iptables, CRIU and root privileges.
set -euo pipefail
engine=$(realpath "$(dirname "$0")/mycontainer_linux")
unshare --mount --pid --fork --mount-proc --net bash -s -- "$engine" <<'ISOLATED'
set -euo pipefail
engine=$1
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
ip link set lo up

"$engine" network init
"$engine" network init
for family in iptables ip6tables; do
    rules=$("$family" -S FORWARD)
    test "$(grep -Fxc -- '-A FORWARD -i mycontainer0 -o mycontainer0 -j ACCEPT' <<<"$rules")" -eq 1
done
nat=$(iptables -t nat -S POSTROUTING)
test "$(grep -Fxc -- '-A POSTROUTING -s 172.18.0.0/24 -j MASQUERADE' <<<"$nat")" -eq 1
"$engine" network destroy
for family in iptables ip6tables; do
    rules=$("$family" -S FORWARD)
    [[ "$rules" != *mycontainer0* ]]
done
nat=$(iptables -t nat -S POSTROUTING)
[[ "$nat" != *MASQUERADE* ]]
echo 'Firewall setup, repeat initialization and cleanup passed.'

criu check
cat > worker.py <<'PY'
import os
import secrets
import signal
from pathlib import Path

# WSL can pass open terminal handles that CRIU cannot restore.
os.closerange(3, os.sysconf("SC_OPEN_MAX"))
token = secrets.token_hex(32)
def report(*_):
    Path("response").write_text(token)

signal.signal(signal.SIGUSR1, report)
report()
while True:
    signal.pause()
PY
setsid python3 worker.py </dev/null >worker.log 2>&1 &
pid=$!
for _ in {1..100}; do [[ -s response ]] && break; sleep 0.05; done
token=$(cat response)
rm response
id=1234abcd
mkdir -p "containers/$id/overlay/lower"
printf '{"id":"%s","name":"live-test","pid":%d,"status":"running"}\n' "$id" "$pid" > "containers/$id/state.json"
"$engine" checkpoint "$id" checkpoints/live --json > result.json
python3 -c 'import json; assert json.load(open("result.json"))["criu_dumped"]'
kill "$pid"
wait "$pid" || true
criu restore --images-dir checkpoints/live --shell-job --restore-detached
kill -USR1 "$pid"
for _ in {1..100}; do [[ -s response ]] && break; sleep 0.05; done
test "$(cat response)" = "$token"
kill "$pid"
echo 'LinuxForge live dump and CRIU process-memory restore passed.'
ISOLATED

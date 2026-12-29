#!/bin/sh
set -eu
binary="$(cd "$(dirname "$0")" && pwd)/mycontainer_linux"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir network bin
for tool in iptables ip6tables; do
    printf '%s\n' '#!/bin/sh' 'exit 0' > "bin/$tool"
    chmod +x "bin/$tool"
done
export PATH="$work/bin:$PATH"

cat > network/state.json << 'EOF'
{
  "bridge": {
    "name": "mycontainer0",
    "ip": "172.18.0.1",
    "ipv6": "fd42:18::1",
    "subnet": "172.18.0.0/24",
    "ipv6_subnet": "fd42:18::/64"
  },
  "next_ip_octet": 4,
  "next_ipv6_suffix": 4,
  "connections": [
    {
      "container_id": "a3f9c2b1",
      "container_name": "web-01",
      "veth_host": "veth_a3f9c2b1",
      "veth_container": "eth0",
      "ip": "172.18.0.2",
      "ipv6": "fd42:18::2",
      "connected_to": []
    },
    {
      "container_id": "b7e3d1c2",
      "container_name": "db-01",
      "veth_host": "veth_b7e3d1c2",
      "veth_container": "eth0",
      "ip": "172.18.0.3",
      "ipv6": "fd42:18::3",
      "connected_to": []
    }
  ]
}
EOF


assert_links() {
    python3 - "$1" <<'PY'
import json, sys
with open("network/state.json") as state:
    first, second = json.load(state)["connections"]
for current, peer in [(first, second), (second, first)]:
    expected = [peer["container_id"]] if sys.argv[1] == "connected" else []
    assert current["connected_to"] == expected, current
PY
}
"$binary" network ls
"$binary" network connect a3f9c2b1 b7e3d1c2
assert_links connected
"$binary" network inspect b7e3d1c2 --json | python3 -m json.tool >/dev/null
"$binary" network disconnect a3f9c2b1 b7e3d1c2
assert_links disconnected

# LinuxForge

LinuxForge is a web dashboard and a command-line tool for managing containers on a Linux or WSL2 host. The website runs on Next.js, React and Tailwind CSS. A Node.js and Express API connects it to a C engine that runs programs and keeps their files on the host.

**New here?** Follow the [quick start](#quick-start), then open **Documentation** in the dashboard at [localhost:3000/docs](http://localhost:3000/docs). For a walkthrough without installing anything, read the [website guide](frontend/README.md).

[Website workflow](#website-workflow) · [Architecture](#how-the-pieces-fit-together) · [Deployment](frontend/README.md#practice-on-vercel) · [HTTP API](#http-api) · [Tests](#verification)

## Website workflow

**For a real Docker workload**, start Docker, follow the quick start below and open **Run Container → Docker**. Choose a local image or enter a public Docker Hub tag and select **Pull from Docker Hub**. Try the [local web server walkthrough](#run-a-local-web-server) to exercise port publishing and persistent storage.

**For the educational C engine**, follow these steps.

1. **Choose an image.** An image is a saved set of files and startup settings. In **Container Registry**, choose an existing image or select **Create Image** to build from a directory on the engine host or upload an archive.
2. **Launch a container.** Open **Dashboard → Run Container**, select the image, optionally enter a name and command, and select **Launch Container**. A container is an instance of that image. Only instances with a verified Linux process appear on the dashboard.
3. **Check the result.** Read **Logs Viewer** for messages, **Performance** for CPU and memory use, and **Health Monitor** for configured checks. A saved simulation has no process. Use `./mycontainer_linux commit ls` in the repository root to see every local record.
4. **Save your work.** Use **Container Commit** to make a reusable image or **Checkpoints** to save files and configuration for recovery. Restoring a checkpoint creates a new ID without starting a process.

## What makes LinuxForge different

- **You can trace a dashboard action down to a Linux system call.** Starting a container sends an HTTP request to Express. A Node.js bridge invokes the C engine, which can create PID, mount, network, IPC, and UTS namespaces, set up cgroups, mount the root filesystem, and apply a seccomp profile before launching the payload.
- **Native launches require a real runtime.** A non-root engine rejects a launch before creating a record. Use Docker from the local dashboard as an ordinary user. The dashboard and `./mycontainer_linux commit ls --live` verify native processes against the matching LinuxForge cgroup. The dashboard refreshes the list every five seconds.
- **You can inspect failed starts.** Run `./mycontainer_linux commit ls` to see saved records and failure reasons. When image preparation or live startup fails, `run` returns a nonzero exit code and saves `status: failed`, `failure_reason`, PID `0` and `runtime_live: false` in `containers/<id>/state.json`. The engine waits for the shell to start and watches for immediate exits for about 100 ms. During that window a nonzero exit or signal counts as a failed start and a successful exit counts as `exited`. Later exits are recorded as `exited`. Use `./mycontainer_linux logs <id>` for command output.
- **You can inspect the evidence on disk.** A container has its own state file and overlay directories. Images have root filesystem archives and configuration files. Logs and statistics history are readable files. The CLI and dashboard use the same engine and state.
- **You can test kernel behavior independently.** The WSL integration test creates a disposable network namespace, inspects actual firewall rules, and checks that a process retains a memory-only value across a CRIU dump and restore.

## Quick start

Use a Linux shell for the commands below. On Windows, open Ubuntu in WSL2 and work from the repository root. You need GCC and GNU Make for the engine, and Node.js **22 or newer** with npm for the dashboard. Python 3 is used by the examples and tests. The basic walkthrough works as an ordinary user.

**1. Build and inspect the engine.**

```bash
make
./mycontainer_linux --version
./mycontainer_linux image ls --json
```

The build produces `mycontainer_linux`. Run engine commands from the repository root to see the same registry and containers as the dashboard. A fresh checkout has an empty LinuxForge registry and no saved containers or checkpoints. The dashboard also counts images already present in Docker.

**2. Start the API in one terminal.**

```bash
docker pull alpine:3.22  # for new Docker volumes, also available in the UI
cd backend
npm ci
npm run setup
npm start
```

**3. Start the dashboard in a second terminal, starting at the repository root.**

```bash
cd frontend
npm ci
npm run dev
```

Open the [dashboard](http://localhost:3000). To check the services separately, open the [API health endpoint](http://localhost:3001/api/healthz), then the [registry through the dashboard proxy](http://localhost:3000/api/registry). The first checks Express. The second also exercises the proxy, bridge, and engine.

For a production frontend build, run `npm run build` and `npm start` from `frontend/` with the API running separately.

The [practice dashboard](frontend/README.md#practice-on-vercel) opens without a login and simulates containers in your browser. Real controls are available on localhost.

## Deploy a Git repository

Use the [local dashboard](http://127.0.0.1:3000) with Git and the Docker CLI installed on the API machine. Use the same local Docker engine for the CLI and API. The hosted practice dashboard has no access to your machine.

1. Select **Deploy repository**. Enter a public GitHub URL or choose **Local Git** and enter an absolute checkout path. LinuxForge clones committed files from the default branch unless you specify a branch or tag. For a monorepo, select a self-contained app directory such as `apps/web`.
2. Set **App port** to the HTTP server's listening port. Choose a free **Local port** and select **Build and run**. For example, try `https://github.com/SWADHIN300/HaX` with app port `3000` and local port `18080`.
3. Open the loopback link in **Running**. **Stop** leaves the container available under **Stopped → Start**. Auto-restart defaults to **Never**. To deploy new commits, build again with a fresh name and a free port.
4. For a public preview, choose **Share publicly → Create public link**. Wait for **Public link ready**. LinuxForge checks DNS and makes an HTTPS request to the app before showing the URL. This can take about 90 seconds.
5. Anyone with the temporary [Cloudflare Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) link can reach the app. Keep your computer, Docker and the API running. **Stop sharing** revokes the link while the app stays local. Stopping or restarting the app also ends sharing. If the API crashes, stop the `linuxforge-share-<id>` helper in Docker or restart the API to clean it up.

Only build repositories you trust. Dockerfiles and npm scripts execute code. LinuxForge uses a Dockerfile when present. Otherwise it supports npm projects with a start script, Vite builds producing `dist/`, and static directories with `index.html`. Custom servers should listen on `0.0.0.0` and run as UID 65534. Generated npm servers get `PORT` from the app port setting.

Keep secrets out of Git. The build removes Git metadata, common credentials and `.env` files and rejects symlinks. Use `.dockerignore` to exclude other private files. For static sites, every file copied into the image's site directory is served. Setting `LINUXFORGE_IMAGES` disables repository builds.

## Run a local web server

1. Open **Run Container → Docker**. Pull `alpine:3.22` once for volume setup if needed. Enter `busybox:1.37` under **Image** and pull it if missing. Only pull images you trust.
2. Set **Command** to `test -f /data/index.html || echo Hello > /data/index.html; exec httpd -f -p 8080 -h /data`.
3. Choose **Add port**. Set host and container to `8080` and keep TCP. Choose **Add volume**, enter `site`, set mount path to `/data` and keep write access.
4. Launch and open [the published port](http://127.0.0.1:8080). In **Terminal**, run `echo Updated > /data/index.html` and refresh the page. Stop and delete the container, then repeat the launch with the same volume name. The page still says “Updated”.

Ports bind to `127.0.0.1` on the Docker host. Use a free host port and make the application listen on all container interfaces. LinuxForge creates local Docker volumes named `linuxforge-<name>` and leaves them in place after container deletion. A new mount starts empty and hides existing files at its target. Use read-only access when the app only needs to read existing data. Volume mounts accept named volumes only.

The app runs as UID/GID 65534 with dropped capabilities, 256 MiB of memory and one CPU. Images that need root or extra configuration may fail. A custom command and the terminal require `/bin/sh`. The image's default working directory and entrypoint are preserved.

## Run a foreground container from a directory

`contained` implements the article's rootfs-and-command workflow. It runs a local executable as PID 1, waits for it, and returns its exit status. Everything after `-c` is the executable and its literal argument list. [Linux containers in 500 lines of code](https://blog.lizzie.io/linux-containers-in-500-loc.html)

Try the included probe on **x86-64 Linux** with GCC, static libc, and a writable cgroup v2 hierarchy. Build the payload as your ordinary user. Only the launcher needs root.

```bash
make
rootfs=$(mktemp -d)
chmod 755 "$rootfs"
cc -Wall -Wextra -static examples/contained/probe.c -o "$rootfs/probe"
sudo ./mycontainer_linux contained -m "$rootfs" -u 1234 -c /probe "two words" </dev/null
rm "$rootfs/probe" && rmdir "$rootfs"
```

The probe prints its hostname, PID, IDs, descriptor limits, and arguments. It checks the root mount flags and the result of a filtered system call. With a complete Linux rootfs, use `-c /bin/sh` to open a foreground shell. Dynamically linked programs need their loader and libraries inside the rootfs. Use a directory containing only the files you intend to expose.

| Mechanism | What the foreground command applies |
| --- | --- |
| Namespaces | Each launch gets its own PID, mount, IPC, UTS, network, user, and cgroup namespaces. The hostname matches its unique cgroup name. The network contains only loopback, with no external link or route. |
| Identity and capabilities | The requested UID and matching GID (default 0) map to the host's unprivileged `nobody` account and primary group. Supplementary groups and all capability sets are cleared. `no_new_privs` applies before exec. |
| Filesystem | Mount propagation is private. A read-only, nodev, nosuid bind mount becomes the root via `pivot_root`. The launcher detaches the old root. It supplies no procfs, sysfs, or host device mounts. |
| System calls | A native x86-64 seccomp allowlist supports basic file reads, process creation, pipes, and shell commands. Unlisted calls return a permission error. The filter also checks clone flags and terminal ioctl requests. |
| Resources | Each invocation gets 1 GiB memory, zero swap, 64 tasks, CPU weight 25, and a soft and hard limit of 64 open descriptors per process. I/O uses weight 50 where supported. Kernels without `io.weight` use a 16 MiB/s read and write limit on the rootfs block device. |
| Lifecycle | The supervisor stays outside the container cgroup. It removes the temporary mountpoint and cgroup after the payload exits or setup fails. Interrupting the supervisor terminates the container. Setup failures return 125, execution errors 126, and a missing executable or loader 127. |

The parent cgroup at `/sys/fs/cgroup` must already delegate CPU, memory, PIDs, and I/O to children. A missing controller, unavailable user namespace, or unsupported isolation step produces a launch error. The I/O bandwidth fallback requires a block-backed rootfs. The existing `run` command provides the dashboard, registry, writable overlays, and bridge networking. The foreground command is an educational runtime and has not undergone a security audit. [Kernel cgroup v2 documentation](https://docs.kernel.org/admin-guide/cgroup-v2.html)

## Try the container lifecycle

This optional CLI example builds a sample image and simulates a launch in a temporary directory. The records and checkpoint are removed when the subshell exits. For a real workload, use Docker or a root-capable native engine with a complete root filesystem.

```bash
(
set -e
engine="$PWD/mycontainer_linux"
context="$PWD/examples/node-app"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
"$engine" image build "$context" demo:node --node
id=$(LINUXFORGE_SIMULATE=1 "$engine" run --name=readme-demo --image=demo:node --json /bin/sh |
     python3 -c 'import json, sys; print(json.load(sys.stdin)["id"])')

"$engine" logs "$id" --tail=10
"$engine" stats "$id" --json
"$engine" commit "$id" "demo:$id" --json
"$engine" checkpoint "$id" "checkpoints/demo-$id" --json
"$engine" restore "checkpoints/demo-$id" "restored-$id" --json
)
```

**Commit or checkpoint?** A commit produces a tagged image you can use for subsequent runs. A checkpoint saves the container configuration and filesystem together. LinuxForge restore creates a new container ID with no running process. When CRIU is installed and a live process is available, checkpoint creation can also capture process memory. The live integration test resumes that process with CRIU directly.

## Engine and dashboard capabilities

| Area | What you can do |
| --- | --- |
| Containers | Launch from a local image with a command, environment variables, bind mounts, a CPU set, and a security profile. Use the dashboard for inventory and launch, or the CLI for options such as `--env`, `--volume`, and `--security`. |
| Registry and backups | Build an image from a context directory, add a root filesystem archive to the local registry, inspect image metadata, sign or verify images, and export or import archives. The dashboard supports builds and archive uploads. |
| Logs, stats, and health | Read or tail logs, collect CPU, memory, and network samples, query historical samples by time window, and run configured health probes. The dashboard polls the API for updates. |
| Stacks | Describe multiple containers in JSON, deploy them together, inspect their IDs and status, and bring the stack down. A checked-in example is available in [stacks/test.json](stacks/test.json). |
| Networking and name resolution | Initialize the Linux bridge, set up IPv4 NAT and IPv4/IPv6 forwarding rules, and inspect or change peer connections from the CLI. The dashboard displays interfaces, addresses, and peers. DNS updates generate container-local `/etc/hosts` files. |
| Mounts and security | Inspect host-to-container bind mounts and their access modes. Inspect each seccomp profile's blocked system calls in the dashboard. The supplied profiles live in [security/](security/). |
| Recovery | Create and list checkpoints, restore files and configuration under a new name, or commit a container to a tagged image and inspect its commit history. |

Live container startup requires a root engine process and host support for the kernel features it uses. Networking also uses `ip`, `iptables`, and `ip6tables`. Run the ordinary dashboard setup as your own user. Use the isolated test below when you want to exercise privileged networking and checkpoint behavior.

## How the pieces fit together

```text
Browser → Next.js dashboard → Express API → Node.js bridge → C engine
                                                            ↓
                                           Linux kernel and local files
```

| Location | Contents |
| --- | --- |
| [src/](src/) and [include/](include/) | C command dispatcher, runtime, filesystem, networking, registry, health, statistics, checkpoint code, and headers |
| [simulatorBridge.js](simulatorBridge.js) | Engine argument handling, process execution, JSON responses, and optional Unix socket transport |
| [backend/src/](backend/src/) | Express routes, uploads, downloadable exports, and API error handling |
| [frontend/](frontend/) | Next.js 16 App Router, React 19, Tailwind CSS 4, and the dashboard pages |
| [registry/](registry/), `containers/`, [checkpoints/](checkpoints/) | Local images, per-container runtime records, and saved snapshots |
| [stacks/](stacks/), [examples/](examples/) | Stack definitions and a Node application build context |
| `network/`, `logs/`, `stats/` | Engine network state, per-container logs, and resource samples |

The default setup needs two servers: Express and Next.js. Express imports the bridge as a module. On Linux, an optional local socket server can handle command requests. Start it from the repository root with `node simulatorSocketServer.js`. The bridge can execute the engine directly when the socket is unavailable. A Windows-hosted backend invokes the Linux executable through WSL.

| Setting | Purpose |
| --- | --- |
| `PORT` (backend) | Express listening port. Defaults to `3001`. |
| `LINUXFORGE_PRACTICE` (frontend) | Set to `1` for browser-only simulation locally. Vercel always uses practice mode. |
| `LINUXFORGE_SIMULATE` (CLI) | Set to `1` for a single demo or test command to create simulated records. Leave unset for the backend and live launches. |
| `LINUXFORGE_API_KEY` | Shared server secret generated by `npm run setup` in `backend/`. Never expose it in browser variables. |
| `LINUXFORGE_IMAGES` | Optional comma-separated allowlist of exact tags for local launches and public Docker Hub pulls. Unset permits all local tags and public Hub images. Include `alpine:3.22` to initialize new volumes. |
| `MYCONTAINER_BINARY` | Override the executable selected by the bridge. It prefers the locally built `mycontainer_linux`. |
| `MYCONTAINER_SOCKET` / `MYCONTAINER_NO_SOCKET` | Override `/tmp/mycontainer.sock` or set `MYCONTAINER_NO_SOCKET=1` to use direct execution. |

## HTTP API

Use the dashboard proxy on port 3000. Direct Express requests require the `X-LinuxForge-Key` header except for `GET /api/healthz`. The API binds to loopback by default. Keep the API and dashboard restricted to trusted administrators.

All routes below are relative to `/api`. Send JSON request bodies except for archive uploads, which use multipart fields `archive` and `image`. Replace `:id` with the ID returned by the engine.

| Area | Routes |
| --- | --- |
| Availability and containers | `GET /healthz`, `GET /containers`, `POST /containers/run`, `DELETE /containers/:id` |
| Docker | `GET /containers/runtime` lists available images and managed volume names. `POST /containers/pull` accepts `{"image":"busybox:1.37"}` and streams newline-delimited JSON with progress followed by `image` or `error`. Launch with `runtime: "docker"`. Use `GET /containers?all=1` for stopped rows and POST to `/containers/:id/start`, `/stop`, `/restart` or `/policy` with a `restart` value for policy updates. |
| Repository deployments | POST `/containers/deploy` with `source`, numeric `hostPort` and `appPort`, and optional `branch`, `directory` and `name`. POST `/containers/:id/share` with `{"public":true}` for a public preview. These stream progress and finish with `container`, `url` or `error`. POST `/containers/:id/unshare` revokes access. |
| Terminal | POST to `/containers/:id/terminal` with `cols` and `rows`. Append the returned session ID and POST input or DELETE to close. Idle sessions expire after 60 seconds. |
| Logs | `GET /logs`, `GET /logs/:id?tail=10`, `DELETE /logs/:id` |
| Statistics and health | `GET /stats`, `GET /stats/:id`, `GET /stats/:id?history=60` (minutes), `GET /health`, `GET /health/:id`, `POST /health/:id/run` |
| Topology, mounts, and profiles | `GET /network`, `GET /dns`, `POST /dns/update`, `GET /volumes`, `GET /volumes/:id`, `GET /security`, `GET /security/:profile` |
| Stacks | `GET /stacks`, `GET /stacks/:name`, `POST /stacks/up` with `file`, `POST /stacks/down` with `name` or `file` |
| Registry | `GET /registry`, `POST /registry/build` with `image` and `contextDir`, `POST /registry/import` with `tarPath` and `image`, `POST /registry/import-upload` |
| Exports and imports | `GET /export/files`, `POST /export/containers/:id`, `POST /export/images/import`, `POST /export/images/import-upload`. Download generated files at `/exports/<filename>`. |
| Commits | `GET /commit`, `POST /commit` with `id`, `name`, `tag`, and optional `description` |
| Checkpoints | `GET /checkpoints`, `POST /checkpoints/:id` with optional `checkpointDir`, `POST /checkpoints/restore` with `checkpointDir` and `name` |

Stop active processes and running stacks before deleting their records. Once a container leaves the live list, use `./mycontainer_linux commit ls` to find its ID and `./mycontainer_linux rm <id>` to remove its local files, logs and statistics. Registry images and host volumes are kept. Standalone simulations can be removed directly.

For Docker, the optional `ports` and `volumes` arrays on `POST /api/containers/run` accept up to 16 TCP or UDP mappings and eight named mounts. Pull the images first. This example runs the web server above with an existing site volume.

```json
{
  "runtime": "docker",
  "image": "busybox:1.37",
  "command": "exec httpd -f -p 8080 -h /data",
  "ports": [{ "host": 8080, "container": 8080, "protocol": "tcp" }],
  "volumes": [{ "name": "site", "target": "/data", "readOnly": true }]
}
```

With `alpine:3.22` available in Docker, this API call starts a container that prints the date every ten seconds.

```bash
curl -sS http://localhost:3000/api/containers/run \
  -H 'Content-Type: application/json' \
  -d '{"name":"api-demo","runtime":"docker","image":"alpine:3.22","command":"while true; do date; sleep 10; done"}'
```

## Verification

From `backend/`, run `TEST_REPO=1 npm test` in Bash to build a disposable local Git project and verify HTTP access and helper networking without publishing anything.

GitHub Actions runs on pushes to main and pull requests. To run the API tests locally, use `cd backend && npm test`. With Docker running and `alpine:3.22` cached, run `TEST_DOCKER=1 TEST_PULL=1 npm test` in Bash to check the container lifecycle, port publishing, volume persistence and a public BusyBox pull. Omit `TEST_PULL=1` to skip the network download.

| Check | Command | What it covers |
| --- | --- | --- |
| Engine smoke suite | `make test-all` | Builds the engine and exercises images, logs, stats, health, stacks, DNS, network state, and logical checkpoint recovery. Test images, containers and checkpoints stay in temporary directories. |
| JSON regressions | `make test-json` | Checks live container filtering, deletion, large log and stats responses, quoted network names, and skipped health probes using temporary fixtures. |
| Native startup | `make && sudo make test-startup` | Checks failed starts, saved reasons, network cleanup, immediate success and a live process exiting. Requires iproute2 and uses private namespaces and a temporary image built from the host shell, sleep and their libraries. |
| Foreground containment | `make && sudo make test-contained` | Builds a temporary rootfs and checks real namespaces, ID maps, capabilities, seccomp, mounts, cgroup limits, argv, signal handling, exit codes, and cleanup. |
| Frontend | `cd frontend && npm run lint && npm run build` | Lints the dashboard and creates the Next.js production build after dependencies are installed. |
| Live WSL2 integration | `make && sudo bash test_live_wsl.sh` | Uses private mount, PID, and network namespaces. Checks firewall creation, repeat initialization, cleanup, a live process dump, and recovery of a value held in memory. Requires CRIU, iproute2, iptables, Bash, Python 3, and `unshare`. |

The live test has passed on Ubuntu 24.04 under WSL2 with CRIU 4.2. Its steps are in [test_live_wsl.sh](test_live_wsl.sh).

## License

MIT © SWADHIN300

# LinuxForge website guide

LinuxForge lets you manage containers on a Linux machine from a browser. The machine running the engine owns the files and runs the programs. Everyone connected to the same backend sees the same inventory.

[Start locally](#start-locally) · [Use the dashboard](#use-the-dashboard) · [Follow one request](#follow-one-request) · [Practice on Vercel](#practice-on-vercel) · [Troubleshoot](#troubleshoot)

## Start locally

Use Linux or Ubuntu on WSL2 with GCC, Make, Node.js 22 or newer, and npm. Start both terminals in the repository root. Keep the servers running while you use the site.

**Terminal 1** builds the C engine and starts the Express API on port 3001.

```bash
make
docker pull alpine:3.22  # optional for C-only use
cd backend
npm ci
npm run setup
npm start
```

**Terminal 2** starts the Next.js dashboard on port 3000.

```bash
cd frontend
npm ci
npm run dev
```

Open [Documentation](http://localhost:3000/docs) or the [Dashboard](http://localhost:3000). On Windows you can also run `wsl make` from the repository root in PowerShell, then run the npm commands in Windows. The [bridge](../simulatorBridge.js) calls the Linux engine through WSL.

## Use the dashboard

**Docker** uses the local daemon through the Express server. Choose **Run Container → Docker → alpine:3.22** and keep the suggested command to print the current time every ten seconds. The dashboard only manages containers with its own label. The shell runs as UID 65534 with a 256 MiB memory limit, one CPU and 128 processes per container. Try `id` in **Terminal**. Logs and Performance refresh automatically while open. The API keeps up to 3,600 recent samples per monitored container in memory.

Use **Stop**, **Restart** or **Stopped → Start**. Stop a container before deleting it. Auto-restart supports Never, Always, Unless stopped and On failure (up to five retries).

In **Run Container → Docker**, choose a local image or type a public image like `busybox:1.37` and select **Pull from Docker Hub**. A missing tag defaults to `latest`. The backend setting `LINUXFORGE_IMAGES` optionally restricts both pulls and launches. Use trusted images compatible with the unprivileged account. Leave **Command** blank for the default command.

**Add port** publishes a container port on `127.0.0.1` over TCP or UDP. **Add volume** creates or reuses a named volume with read/write or read-only access. Pull `alpine:3.22` once to initialize new volumes. The dashboard shows the mappings after launch. Named volumes survive deletion. Try the [web server walkthrough](../README.md#run-a-local-web-server) to see both features together.

**LinuxForge C engine** uses the separate registry and workflow below. Its stack, network, checkpoint and commit tools operate on C engine records.

An **image** is a package of files and startup settings. A **container** is an instance created from an image. Several containers can use the same image.

| Step | Where to go | What happens |
| --- | --- | --- |
| 1. Prepare | **Container Registry** | Select **Create Image** to build from a folder on the engine machine, such as `examples/node-app`, or upload a root filesystem archive. Give it a name and tag, such as `demo:v1`. You can also use an existing image. |
| 2. Launch | **Dashboard → Run Container** | Choose an image, enter a name and optionally override the startup command. Select **Launch Container** and read the result. |
| 3. Observe | **Logs Viewer**, **Performance**, **Health Monitor** | Select a live container to read messages or inspect CPU, memory and network history. A configured health check can test whether an application responds. |
| 4. Inspect | **Network Topology**, **Container DNS** | See addresses and connected peers. **Update hosts files** writes name mappings into container filesystems. |
| 5. Review access | **Volume Mounts**, **Security Profiles** | See which host folders are shared and whether they are writable. Inspect the Linux system calls each profile blocks. |
| 6. Group services | **Stack Manager** | Deploy related containers from a JSON file on the engine host, inspect them together and bring the stack down. See [the example definition](../stacks/test.json). |
| 7. Save | **Container Commit**, **Checkpoints** | Commit creates a reusable image. A checkpoint saves files and settings for recovery. Restore creates a new ID with no running process. |

**Why might the dashboard be empty?** A non-root C engine rejects launches before creating a record. Choose Docker for local launches as an ordinary user. Native workloads need a root-capable engine, Linux namespace and cgroup support, and an image containing the program and its dependencies. A short command can finish before the next refresh. The dashboard checks every five seconds that the saved process ID still belongs to the container's Linux control group.

From the repository root, use `./mycontainer_linux commit ls --live` for verified processes or `./mycontainer_linux commit ls` for all saved records. After the process and its stack have stopped, `./mycontainer_linux rm <id>` removes the local record, container files, logs and statistics. Replace `<id>` with the actual ID. Images and mounted host folders are kept.

## Follow one request

1. The [Dashboard](app/page.js) renders the launch form with React 19 and Tailwind CSS 4. [The API client](lib/api.js) sends `POST /api/containers/run` with the image and launch options.
2. [Next.js 16](next.config.mjs) forwards the request to [Express](../backend/src/routes/containers.js). The route validates the input and calls [simulatorBridge.js](../simulatorBridge.js).
3. The bridge passes arguments to [the C engine](../src/main.c). [The runtime](../src/container.c) prepares the filesystem, attempts to start the process and saves `containers/<id>/state.json`.
4. Express returns JSON with the ID and launch result. The dashboard requests `GET /api/containers` to refresh the verified list. [The query hook](lib/useEngineQuery.js) handles subsequent refreshes and errors.

The engine stores images in `registry/`, logs in `logs/`, measurements in `stats/` and snapshots in `checkpoints/`. See the [HTTP API](../README.md#http-api) for every route and the [engine guide](../README.md#try-the-container-lifecycle) for CLI examples.

## Practice on Vercel

Deploy `frontend/` to Vercel. The browser simulation starts with an empty container list. Practice containers always have `runtime_live: false`, even when their simulated status is running. No account, tunnel or engine credentials are needed. For a local preview of this mode, set `LINUXFORGE_PRACTICE=1` before starting Next.js or building the frontend.

Try **Run Container**, choose Alpine and select **Launch Container**. Open **Terminal** and type `help`, then try `id` or `pwd`. Stop the container and find it under **Stopped**. Browser storage keeps the inventory between visits. Clear site data to reset it.

Practice mode uses sample metrics and a small set of simulated commands. It never runs a program, reads a build folder or transfers an archive. Stack Manager uses the bundled example. The hosted build has no routes to the engine or its exports.

For real controls, use [the local dashboard](http://127.0.0.1:3000). The setup command pairs `backend/.env` and `frontend/.env.local` with a generated `LINUXFORGE_API_KEY`. The [local proxy](proxy.js) adds the key on the server. Keep both services on loopback.

## Troubleshoot

| Symptom | First check |
| --- | --- |
| `EADDRINUSE` on 3001 | Open [Express health](http://localhost:3001/api/healthz). If your existing LinuxForge API returns `{"ok":true}`, reuse it. The local dashboard expects the API on port 3001. |
| Dashboard loads but images fail | Open [the proxied registry](http://localhost:3000/api/registry). If Express health works, check the proxy destination, run `make` at the repository root and try `./mycontainer_linux image ls --json`. |
| Launch succeeds but the row disappears | Check `./mycontainer_linux commit ls` for an exited program. Inspect `./mycontainer_linux logs <id> --tail=10`. |
| Changes are missing on another device | Practice containers are saved separately in each browser. |

For development checks, run `node --test test/practice.test.mjs`, `npm run lint` and `npm run build` in `frontend/`. Run `make test-json` from the repository root to test the engine with temporary data.

# LinuxForge website guide

LinuxForge lets you manage containers on a Linux machine from a browser. The machine running the engine owns the files and runs the programs. Everyone connected to the same backend sees the same inventory.

[Start locally](#start-locally) · [Use the dashboard](#use-the-dashboard) · [Follow one request](#follow-one-request) · [Connect a hosted dashboard](#connect-a-hosted-dashboard) · [Troubleshoot](#troubleshoot)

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

Use **Stop**, **Restart** or **Stopped → Start**. Stop a container before deleting it. Auto-restart supports Never, Always, Unless stopped and On failure (up to five retries). Launches use local tags allowed by `LINUXFORGE_IMAGES` in the backend environment. Choose trusted images with a shell and a writable `/tmp`.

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

**Why might the dashboard be empty?** A normal user can try the workflow with sample images. If live startup is unavailable, the engine records a simulation with `runtime_live: false`. A real workload needs a root-capable engine, Linux namespace and cgroup support, and an image containing the program and its dependencies. A short command can finish before the next refresh. The dashboard checks every five seconds that the saved process ID still belongs to the container's Linux control group.

From the repository root, use `./mycontainer_linux commit ls --live` for verified processes or `./mycontainer_linux commit ls` for all saved records. After the process and its stack have stopped, `./mycontainer_linux rm <id>` removes the local record, container files, logs and statistics. Replace `<id>` with the actual ID. Images and mounted host folders are kept.

## Follow one request

1. The [Dashboard](app/page.js) renders the launch form with React 19 and Tailwind CSS 4. [The API client](lib/api.js) sends `POST /api/containers/run` with the image and launch options.
2. [Next.js 16](next.config.mjs) forwards the request to [Express](../backend/src/routes/containers.js). The route validates the input and calls [simulatorBridge.js](../simulatorBridge.js).
3. The bridge passes arguments to [the C engine](../src/main.c). [The runtime](../src/container.c) prepares the filesystem, attempts to start the process and saves `containers/<id>/state.json`.
4. Express returns JSON with the ID and launch result. The dashboard requests `GET /api/containers` to refresh the verified list. [The query hook](lib/useEngineQuery.js) handles subsequent refreshes and errors.

The engine stores images in `registry/`, logs in `logs/`, measurements in `stats/` and snapshots in `checkpoints/`. See the [HTTP API](../README.md#http-api) for every route and the [engine guide](../README.md#try-the-container-lifecycle) for CLI examples.

## Connect a hosted dashboard

Vercel builds the Next.js project from `frontend/`. The Linux engine and Express run separately on a host with persistent storage.

- **Browse a preview.** Leave both `API_BASE_URL` and `NEXT_PUBLIC_API_BASE_URL` unset on Vercel. A banner explains that live data and actions are unavailable.
- **Connect an engine.** Configure a protected HTTPS origin that the deployment can reach. Set the frontend's server-side `API_BASE_URL` to that origin, leave `NEXT_PUBLIC_API_BASE_URL` unset, then rebuild and redeploy. The browser uses the dashboard's own `/api` and `/exports` paths. A hosted server cannot reach your laptop through its own `localhost`.
- **Control access.** Keep Express private. The setup command pairs `backend/.env` and `frontend/.env.local` with a generated `LINUXFORGE_API_KEY`. Set this same secret in the production dashboard environment and configure `DASHBOARD_AUTH_SHA256` for sign-in before deploying. Never use a public variable for either value. [The Next.js proxy](proxy.js) adds the key server-side. Restart both servers after configuration changes.

With `DASHBOARD_AUTH_SHA256` configured, enter your existing username and password at `/login`. The dashboard checks the same Basic credential hash as before. Use HTTPS for hosted deployments. The encrypted, HTTP-only session expires after eight hours. Select **Sign out** in the top bar to clear it sooner. For a protected HTTPS `.ngrok-free.dev` backend, the session also holds the verified Basic authorization header so the proxy can authenticate to that tunnel.

LinuxForge does not request a fingerprint. If your password manager asks for one when filling a saved password, dismiss the prompt and type the credentials directly.

## Troubleshoot

| Symptom | First check |
| --- | --- |
| `EADDRINUSE` on 3001 | Open [Express health](http://localhost:3001/api/healthz). If your existing LinuxForge API returns `{"ok":true}`, reuse it. If you change the backend `PORT`, update `API_BASE_URL` and restart Next.js. |
| Dashboard loads but images fail | Open [the proxied registry](http://localhost:3000/api/registry). If Express health works, check the proxy destination, run `make` at the repository root and try `./mycontainer_linux image ls --json`. |
| Launch succeeds but the row disappears | Check `./mycontainer_linux commit ls` for a simulation or an exited program. Inspect `./mycontainer_linux logs <id> --tail=10`. |
| The hosted site shows a preview banner | Check the environment variables for that specific deployment and rebuild after changing them. |

For development checks, run `npm run lint` and `npm run build` in `frontend/`. Run `make test-json` from the repository root to test the engine with temporary data.

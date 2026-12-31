import Link from 'next/link';

export const metadata = {
  title: 'Documentation · LinuxForge',
  description: 'Follow a container from image to checkpoint, understand live status and connect the LinuxForge dashboard to its engine.',
};

const sections = {
  architecture: 'How LinuxForge works',
  workflow: 'Run a container',
  status: 'Check live status',
  cleanup: 'Clean up safely',
  setup: 'Start locally',
  deployment: 'Practice on Vercel',
};

const requestPath = [
  ['web', 'Dashboard', 'React 19 sends your image and command.'],
  ['api', 'Express API', 'Node.js checks the request on port 3001.'],
  ['terminal', 'Runtime', 'Express calls Docker or passes arguments to the C engine.'],
  ['memory', 'Linux', 'The selected engine prepares the filesystem and starts the process.'],
];

function Section({ id, children }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4 border-t border-[#353437] py-8">
      <h2 className="font-['Space_Grotesk'] text-2xl font-bold tracking-tight text-[#e5e1e4]">{sections[id]}</h2>
      {children}
    </section>
  );
}

function RequestDiagram() {
  return (
    <figure className="rounded-xl border border-[#424754] bg-[#1c1b1d] px-5 py-4">
      <figcaption className="flex flex-wrap items-center gap-x-3 font-mono text-sm">
        <span className="font-semibold text-[#4cd7f6]">POST</span>
        <span>/api/containers/run</span>
      </figcaption>
      <ol className="my-5 space-y-4 lg:flex lg:gap-4 lg:space-y-0">
        {requestPath.map(([icon, title, text], index) => (
          <li key={title} className="flex min-w-0 flex-1 gap-3 lg:flex-col">
            <div aria-hidden="true" className="relative flex items-center gap-3 self-start lg:w-full">
              <span className="material-symbols-outlined flex size-9 items-center justify-center rounded-lg bg-[#adc6ff]/10 text-[#adc6ff]">{icon}</span>
              {index < requestPath.length - 1 && (
                <span className="absolute top-11 left-4 h-4 border-l border-[#4cd7f6]/50 lg:static lg:h-0 lg:flex-1 lg:border-t" />
              )}
            </div>
            <div>
              <strong>{title}</strong>
              <p className="mt-1 text-sm leading-relaxed">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex items-start gap-3 border-t border-[#424754] pt-4 text-sm leading-relaxed">
        <span aria-hidden="true" className="material-symbols-outlined text-[#4cd7f6]">keyboard_return</span>
        <p>The JSON response gives the dashboard an ID, a status and a <code>runtime_live</code> flag. The dashboard then requests a fresh list of live containers.</p>
      </div>
    </figure>
  );
}

export default function DocumentationPage() {
  return (
    <main id="top" className="mx-auto max-w-6xl scroll-mt-24 text-base leading-7 text-[#c2c6d6] [overflow-wrap:anywhere] [&_a]:text-[#adc6ff] [&_a]:underline-offset-4 [&_a:hover]:underline [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-[#4cd7f6] [&_code]:font-mono [&_code]:text-[0.9em] [&_code]:text-[#d8e2ff] [&_strong]:font-semibold [&_strong]:text-[#e5e1e4]">
      <header className="max-w-3xl pb-7">
        <h1 className="mb-4 font-['Space_Grotesk'] text-4xl font-bold tracking-tight text-[#e5e1e4] sm:text-5xl">Documentation</h1>
        <p className="text-lg leading-8">
          LinuxForge lets you manage Linux containers from a browser. An <strong>image</strong> packages
          files and settings for an application. A <strong>container</strong> is an instance of that image
          with its own writable files.
        </p>
      </header>

      <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_14rem] xl:gap-12">
        <nav aria-label="On this page" className="self-start xl:sticky xl:top-24 xl:col-start-2 xl:row-start-1 xl:border-l xl:border-[#424754] xl:pl-6">
          <p className="mb-2 font-mono text-xs uppercase tracking-[0.14em] text-[#c2c6d6]">On this page</p>
          <ol className="grid min-[420px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-1">
            {Object.entries(sections).map(([id, title], index) => (
              <li key={id}>
                <a href={`#${id}`} className="flex items-baseline gap-2 py-2 pr-2 text-sm">
                  <span aria-hidden="true" className="font-mono text-xs text-[#8c909f]">0{index + 1}</span>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <article className="min-w-0 pb-10 xl:col-start-1 xl:row-start-1 [&_a]:underline [&_a]:decoration-[#adc6ff]/50 [&_a:hover]:decoration-current">
          <Section id="architecture">
            <p>
              Next.js 16 serves the dashboard, styled with Tailwind CSS 4. When you launch a container,
              Next.js forwards the request to the backend. The engine runs on Linux or inside WSL2 on Windows.
            </p>
            <RequestDiagram />
            <p>
              Docker manages its own images, containers and logs. For the C engine, images live in <code>registry/</code>,
              container records in <code>containers/</code> and history in <code>logs/</code> and <code>stats/</code>.
            </p>
          </Section>

          <Section id="workflow">
            <ol className="list-decimal space-y-4 pl-6 marker:font-mono marker:text-[#4cd7f6] [&_li]:pl-2">
              <li>
                <strong>Choose an image.</strong> In the local Docker launch form, choose a local tag or enter a trusted public
                image like <code>busybox:1.37</code> and select <strong>Pull from Docker Hub</strong>.
                For the C engine, open <Link href="/registry">Container Registry</Link> and note an
                image name and tag. To add one, select <strong>Create Image</strong> and import a root filesystem
                archive or build from a directory on the engine host.
              </li>
              <li>
                <strong>Launch it.</strong> Open <Link href="/#run-container">Run Container</Link>, select the image
                and give the container a name. Keep the default command or enter one the image supports.
                For a Docker web server, choose <strong>Add port</strong> and map a host port to the port the app listens on.
                Use <strong>Add volume</strong> to mount a named volume at a directory like <code>/data</code>.
                Pull <code>alpine:3.22</code> once to prepare new volumes. Reuse a volume name to keep the files across containers.
                Choose <strong>Launch Container</strong>. For several C engine services, <Link href="/stacks">Stack Manager</Link> accepts
                a JSON file path such as <code>stacks/test.json</code>.
              </li>
              <li>
                <strong>Check the result.</strong> Find the name on the <Link href="/">Dashboard</Link>.
                Read startup messages in <Link href="/logs">Logs Viewer</Link>, track CPU, memory and traffic
                in <Link href="/stats">Performance</Link> or pause either view. Docker statistics accumulate while the view is open.
                For Docker, open <strong>Terminal</strong> and try <code>id</code> in the container. For the C engine,
                run a configured check in <Link href="/health">Health Monitor</Link>.
              </li>
              <li>
                <strong>Inspect C engine access.</strong> Use <Link href="/volumes">Volume Mounts</Link> for shared folders
                and <Link href="/security">Security Profiles</Link> for blocked system calls.
                Check IP addresses and peers in <Link href="/network">Network Topology</Link>.
                Use <Link href="/dns">Container DNS</Link> to refresh local hosts files.
              </li>
              <li>
                <strong>Save your work.</strong> Use <Link href="/commit">Container Commit</Link> to turn filesystem
                changes into a reusable image. Use <Link href="/checkpoints">Checkpoints</Link> for a snapshot
                of files and configuration. Restoring creates a new, stopped container with its own ID.
              </li>
            </ol>
          </Section>

          <Section id="status">
            <p>
              <strong>Docker.</strong> The dashboard checks LinuxForge-managed containers every five seconds.
              Use Stop, Start or Restart to change their state. Auto-restart can be off, always on, limited to five retries
              after failures, or active unless you stop the container manually.
            </p>
            <p>
              <strong>C engine.</strong> The dashboard checks whether the saved process ID still
              belongs to that container’s Linux control group. When the program exits, the row disappears.
              A live workload needs a complete filesystem, a long-running command, a root engine process and
              Linux support for namespaces, mounts and control groups.
            </p>
            <p>
              <strong>Simulated.</strong> If live startup is unavailable, the engine can save a local record
              with process ID <code>0</code>. It stays off the dashboard. From the repository root, compare
              all saved records with the live list.
            </p>
            <pre className="rounded-lg bg-[#0e0e10] p-4 text-sm leading-6 whitespace-pre-wrap"><code>{`./mycontainer_linux commit ls
./mycontainer_linux commit ls --live`}</code></pre>
            <p>
              <strong>Practice mode.</strong> Running containers, statistics and logs are simulated in your browser.
              Open a terminal and type <code>help</code> to see which commands you can try.
            </p>
          </Section>

          <Section id="cleanup">
            <p>
              Save any changes first. For Docker, choose Stop, open Stopped and confirm Delete.
              For the C engine, stop the process and bring down its stack if applicable.
              Find the record with <code>./mycontainer_linux commit ls</code>, then replace <code>&lt;id&gt;</code> in <code>./mycontainer_linux rm &lt;id&gt;</code> with
              the exact ID. Removal permanently deletes local container files, logs and statistics.
              Images, named Docker volumes and host volumes remain.
            </p>
          </Section>

          <Section id="setup">
            <p>
              Install GCC, GNU Make, Node.js 22 or newer and npm on Linux or WSL2.
              From the repository root, run <code>make</code> to build the engine.
              Start each server in a separate terminal from the same root as an ordinary user.
            </p>
            <pre className="rounded-lg bg-[#0e0e10] p-4 text-sm leading-6 whitespace-pre-wrap"><code>{`# Terminal 1
docker pull alpine:3.22  # with Docker running
cd backend && npm ci && npm run setup && npm start

# Terminal 2
cd frontend && npm ci && npm run dev`}</code></pre>
            <p>
              Open <a href="http://localhost:3000">localhost:3000</a>.
              If the dashboard cannot load data, check <a href="http://localhost:3001/api/healthz">API health</a> first,
              then <a href="http://localhost:3000/api/registry">the registry through Next.js</a> to test the bridge and engine.
            </p>
          </Section>

          <Section id="deployment">
            <p>
              Vercel runs the dashboard in practice mode without a login. Your examples stay in this browser.
              Clearing site data resets them. To run real commands, follow <a href="#setup">Start locally</a>
              {' '}and open <code>http://127.0.0.1:3000</code>.
            </p>
          </Section>
          <a href="#top" className="inline-flex items-center gap-2 text-sm">Back to top <span aria-hidden="true">↑</span></a>
        </article>
      </div>
    </main>
  );
}

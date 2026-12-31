import { useRef, useState } from 'react';

const input = 'mt-1 w-full min-w-0 rounded-lg border border-[#424754] bg-[#0e0e10] px-2 py-2 font-mono text-sm text-[#e5e1e4]';

function Rows({ title, kind, limit, hint, children }) {
  const counter = useRef(0);
  const [ids, setIds] = useState([]);
  return (
    <section className="min-w-0 border-t border-[#353437] pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3>{title}</h3>
        <button type="button" className="rounded-lg px-2 py-1.5 text-[#adc6ff] hover:bg-[#adc6ff]/10 disabled:opacity-50"
          disabled={ids.length >= limit} onClick={() => setIds([...ids, counter.current++])}>
          + Add {kind}
        </button>
      </div>
      <p className="text-xs font-normal leading-relaxed text-[#c2c6d6]">{hint}</p>
      {ids.map((id, index) => (
        <div key={id} className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_auto] items-end gap-2 text-xs font-normal text-[#c2c6d6]">
          {children}
          <button type="button" aria-label={`Remove ${kind} ${index + 1}`} className="h-9 px-1 text-lg hover:text-[#ffb4ab]"
            onClick={() => setIds(ids.filter(key => key !== id))}>×</button>
        </div>
      ))}
    </section>
  );
}

export function dockerSettings(form) {
  const ports = form.getAll('hostPort').map((port, i) => ({
    host: Number(port), container: Number(form.getAll('containerPort')[i]), protocol: form.getAll('protocol')[i],
  }));
  const volumes = form.getAll('volume').map((name, i) => ({
    name: name.trim(), target: form.getAll('mount')[i].trim(), readOnly: form.getAll('access')[i] === 'ro',
  }));
  return { ports, volumes };
}

export default function DockerSettings({ volumes }) {
  return (
    <>
      <Rows title="Published ports" kind="port" limit={16} hint="Only this computer can connect via 127.0.0.1.">
        <label>Host<input className={input} type="number" name="hostPort" required min="1" max="65535" placeholder="8080" /></label>
        <label>Container<input className={input} type="number" name="containerPort" required min="1" max="65535" placeholder="80" /></label>
        <label>Protocol<select className={input} name="protocol"><option value="tcp">TCP</option><option value="udp">UDP</option></select></label>
      </Rows>
      <Rows title="Persistent volumes" kind="volume" limit={8} hint="Enter a new name or reuse one. Data stays after deletion. New volumes need alpine:3.22.">
        <label>Name<input className={input} name="volume" list="docker-volumes" placeholder="site" required maxLength={63} /></label>
        <label>Mount path<input className={input} name="mount" required placeholder="/data" /></label>
        <label>Access<select className={input} name="access"><option value="rw">Write</option><option value="ro">Read</option></select></label>
      </Rows>
      <datalist id="docker-volumes">{volumes?.map(name => <option key={name} value={name} />)}</datalist>
    </>
  );
}

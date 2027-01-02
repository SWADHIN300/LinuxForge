'use client';

const STATUS_MAP = {
  running: { color: 'bg-lf-accent',  pulse: true  },
  healthy: { color: 'bg-lf-accent',  pulse: false },
  stopped: { color: 'bg-lf-muted',  pulse: false },
  paused:  { color: 'bg-lf-accent',  pulse: false },
  error:   { color: 'bg-lf-ink',  pulse: true  },
  exited:  { color: 'bg-lf-muted',  pulse: false },
};

export default function StatusDot({ status = 'stopped', size = 'sm' }) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.stopped;
  const sz  = size === 'lg' ? 'h-3 w-3' : 'h-2 w-2';

  return (
    <span
      className={`inline-block rounded-full ${sz} ${cfg.color} ${cfg.pulse ? 'animate-pulse' : ''}`}
      title={status}
    />
  );
}

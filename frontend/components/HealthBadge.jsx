'use client';

const HEALTH_MAP = {
  healthy:   { label: 'Healthy',   dot: 'bg-lf-accent', text: 'text-lf-accent', bg: 'bg-lf-accent/10', border: 'border-lf-accent/25' },
  running:   { label: 'Running',   dot: 'bg-lf-accent', text: 'text-lf-accent', bg: 'bg-lf-accent/10',   border: 'border-lf-accent/25' },
  unhealthy: { label: 'Unhealthy', dot: 'bg-lf-ink', text: 'text-lf-ink', bg: 'bg-lf-soft',   border: 'border-lf-muted' },
  degraded:  { label: 'Degraded',  dot: 'bg-lf-accent', text: 'text-lf-accent', bg: 'bg-lf-accent/10',   border: 'border-lf-accent/25' },
  stopped:   { label: 'Stopped',   dot: 'bg-lf-muted', text: 'text-lf-muted', bg: 'bg-lf-soft',   border: 'border-lf-rule' },
  unknown:   { label: 'Unknown',   dot: 'bg-lf-muted', text: 'text-lf-muted', bg: 'bg-lf-soft',   border: 'border-lf-muted' },
};

export default function HealthBadge({ status = 'unknown' }) {
  const cfg = HEALTH_MAP[status] ?? HEALTH_MAP.unknown;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

'use client';

/**
 * StatCard — Stitch design system style
 * accent: 'primary' | 'tertiary' | 'secondary' | 'error' | 'none'
 */
export default function StatCard({ label, value, sub, icon, accent = 'none', pulse = false }) {
  const borderMap = {
    primary:   'border-t-lf-accent',
    tertiary:  'border-t-lf-accent',
    secondary: 'border-t-lf-accent',
    error:     'border-t-lf-ink',
    none:      'border-t-lf-rule',
  };

  const valueColorMap = {
    primary:   'text-lf-accent',
    tertiary:  'text-lf-accent',
    secondary: 'text-lf-accent',
    error:     'text-lf-ink',
    none:      'text-lf-ink',
  };

  const subColorMap = {
    primary:   'text-lf-accent',
    tertiary:  'text-lf-accent',
    secondary: 'text-lf-accent',
    error:     'text-lf-ink',
    none:      'text-lf-muted',
  };

  return (
    <div
      className={`bg-lf-paper rounded p-6 border-t-2 ${borderMap[accent] ?? borderMap.none} relative overflow-hidden transition-colors hover:bg-lf-paper`}
    >
      {/* Label row */}
      <div className="flex justify-between items-start mb-4">
        <span className="text-[11px] font-bold font-['Inter'] uppercase tracking-widest text-lf-muted">
          {label}
        </span>
        {icon && (
          accent === 'tertiary' && pulse ? (
            <span className="h-2 w-2 rounded-full bg-lf-accent animate-pulse" />
          ) : (
            <span className="material-symbols-outlined text-[20px] text-lf-muted">{icon}</span>
          )
        )}
      </div>

      {/* Value */}
      <div className={`font-['Space_Grotesk'] text-5xl font-bold leading-none ${valueColorMap[accent] ?? valueColorMap.none}`}>
        {value}
      </div>

      {/* Sub */}
      {sub && (
        <div className={`mt-2 flex items-center gap-1 text-xs font-mono ${subColorMap[accent] ?? subColorMap.none}`}>
          {sub}
        </div>
      )}
    </div>
  );
}

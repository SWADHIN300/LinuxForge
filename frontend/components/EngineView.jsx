'use client';

export function EngineView({ title, query, children }) {
  return (
    <main className="lf-section space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="lf-title">{title}</h1>
        <button className="lf-btn" onClick={query.refresh}>Refresh</button>
      </header>
      {query.loading && <p role="status">Loading…</p>}
      {query.error && <p role="alert" className="text-lf-ink">{query.error}</p>}
      {children}
    </main>
  );
}

export function Records({ columns, rows, empty }) {
  if (!rows) return null;
  if (!rows.length) return <p className="text-sm text-[var(--text-muted)]">{empty}</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr>{columns.map((column) => <th className="px-4 py-3" key={column}>{column}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => (
          <tr key={index} className="border-t border-[var(--border-color)]">
            {row.map((cell, i) => <td className="px-4 py-3" key={columns[i]}>{cell ?? '—'}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

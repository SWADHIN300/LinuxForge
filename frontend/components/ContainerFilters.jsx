'use client';

import { Button } from '@ui-sdk/react/button';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  SegmentedControl, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';

export default function ContainerFilters({ status, setStatus, query, setQuery, counts, inactive, refresh, refreshing }) {
  const labels = { all: 'All', running: 'Running', stopped: inactive ? 'Inactive' : 'Stopped' };

  return (
    <header className="lf-inventory-header">
      <h2 className="sr-only">Container inventory</h2>
      <SegmentedControl aria-label="Container status" className="lf-filter" value={status} onValueChange={setStatus}>
        {Object.entries(labels).map(([value, label]) => (
          <SegmentedControlItem key={value} value={value}>
            {label} <span aria-hidden="true">{counts?.[value] ?? '—'}</span>
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <InputGroup className="lf-search">
        <span className="material-symbols-outlined" aria-hidden="true">search</span>
        <Input value={query} onValueChange={setQuery} aria-label="Search containers" placeholder="Search containers…" />
        <InputClear aria-label="Clear search">
          <span className="material-symbols-outlined" aria-hidden="true">close</span>
        </InputClear>
      </InputGroup>
      <Button aria-label="Refresh dashboard" title="Refresh dashboard" onClick={refresh}
        className="lf-btn lf-refresh" disabled={refreshing}>
        <span aria-hidden="true" className="material-symbols-outlined">refresh</span>
      </Button>
    </header>
  );
}

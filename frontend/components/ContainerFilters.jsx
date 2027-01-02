'use client';

import { useRef } from 'react';
import { Button } from '@ui-sdk/react/button';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { useShortcut, useShortcutHint } from '@ui-sdk/react/shortcuts';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import RollingCount from './RollingCount';

export default function ContainerFilters({ status, setStatus, query, setQuery, counts, inactive, refresh, refreshing }) {
  const labels = { all: 'All', running: 'Running', stopped: inactive ? 'Inactive' : 'Stopped' };
  const search = useRef(null);
  const hint = useShortcutHint('/');
  useShortcut('/', () => search.current?.focus(), {
    description: 'Search containers',
    allowInInput: false,
    when: () => !document.querySelector('dialog[open]'),
  });

  return (
    <header className="lf-inventory-header">
      <h2 className="sr-only">Container inventory</h2>
      <SegmentedControl aria-label="Container status" className="lf-filter" value={status} onValueChange={setStatus}>
        <SegmentedControlIndicator />
        {Object.entries(labels).map(([value, label]) => (
          <SegmentedControlItem key={value} value={value} aria-label={label}
            aria-description={counts ? `${counts[value]} ${counts[value] === 1 ? 'container' : 'containers'}` : undefined}>
            {label} <span className="lf-filter-count">{counts ? <RollingCount value={counts[value]} /> : '—'}</span>
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <InputGroup className="lf-search">
        <span className="material-symbols-outlined" aria-hidden="true">search</span>
        <Input ref={search} value={query} onValueChange={setQuery} aria-keyshortcuts={hint.ariaKeyshortcuts}
          aria-label="Search containers" placeholder="Search containers…" enterKeyHint="search" />
        {!query && <kbd aria-hidden="true">{hint.text}</kbd>}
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

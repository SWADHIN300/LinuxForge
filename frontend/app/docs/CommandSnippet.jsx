'use client';

import { useEffect, useState } from 'react';
import { Button } from '@ui-sdk/react/button';
import styles from './CommandSnippet.module.css';

export default function CommandSnippet({ title, commands }) {
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (status !== 'copied') return;
    const timeout = setTimeout(() => setStatus(''), 2500);
    return () => clearTimeout(timeout);
  }, [status]);

  async function copy() {
    setStatus('');
    try {
      await navigator.clipboard.writeText(commands);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  const copied = status === 'copied';
  return (
    <figure className={styles.snippet}>
      <figcaption className={styles.caption}>
        <h3>{title}</h3>
        <Button className={styles.copy} onClick={copy} pendingAnnouncement="Copying commands">
          <span aria-hidden="true" className="material-symbols-outlined">{copied ? 'check' : 'content_copy'}</span>
          <span>{copied ? 'Copied' : 'Copy'}<span className="sr-only"> commands for {title}</span></span>
        </Button>
      </figcaption>
      <pre dir="ltr"><code>{commands}</code></pre>
      <p aria-live="polite" className={status === 'failed' ? styles.error : 'sr-only'}>
        {copied && 'Commands copied to clipboard.'}
        {status === 'failed' && 'Couldn’t access the clipboard. Select the commands above and copy them manually.'}
      </p>
    </figure>
  );
}

'use client';

import { Button } from '@ui-sdk/react/button';
import { useTheme } from '@/lib/ThemeContext';

export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <Button className="lf-tool lf-theme" onClick={toggle} title={label} aria-label={label}>
      <span className="material-symbols-outlined" aria-hidden="true">dark_mode</span>
      <span className="material-symbols-outlined" aria-hidden="true">light_mode</span>
    </Button>
  );
}

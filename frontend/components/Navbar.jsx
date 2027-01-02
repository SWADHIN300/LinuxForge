'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger,
} from '@ui-sdk/react/drawer';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import NotificationBell from './NotificationBell';
import ThemeToggle from './ThemeToggle';

const primary = [
  ['/', 'Containers'], ['/registry', 'Registry'], ['/stacks', 'Stacks'], ['/logs', 'Logs'],
];
const tools = [
  ['/volumes', 'Volume Mounts'], ['/stats', 'Performance'], ['/health', 'Health Monitor'],
  ['/network', 'Network Topology'], ['/dns', 'Container DNS'], ['/security', 'Security Profiles'],
  ['/checkpoints', 'Checkpoints'], ['/commit', 'Container Commit'],
];
const docs = ['/docs', 'Docs'];
const practice = process.env.NEXT_PUBLIC_PRACTICE === 'true';
const engine = practice ? 'Practice mode' : 'Local engine';

function Brand({ onNavigate }) {
  return (
    <Link href="/" aria-label="LinuxForge home" className="lf-brand" onClick={onNavigate}>
      <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true" fill="currentColor">
        <path d="M1 9 18 0l17 9-17 9zM1 12l6 3.2V24l9.5 5v7L1 27.8z"/>
        <path d="M10 16.8l6.5 3.5v5.4L10 22.2zm9.5 3.5L35 12v6l-9.5 5v2.5l7-3.7v5.5l-7 3.7v1.8l-6 3.2z"/>
      </svg>
      LinuxForge
    </Link>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const close = () => { setMobileOpen(false); setMoreOpen(false); };

  function link([href, label]) {
    return <Link key={href} href={href} onClick={close} aria-current={pathname === href ? 'page' : undefined}>{label}</Link>;
  }

  const shortcuts = pathname === '/' ? tools : [...tools, ['/#run-container', 'Run container']];

  return (
    <header className="lf-header">
      <div className="lf-masthead">
        <Brand />
        <nav className="lf-nav" aria-label="Main">
          {primary.map(link)}
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger data-current={tools.some(([href]) => pathname === href) || undefined}>
              More <span className="material-symbols-outlined" aria-hidden="true">keyboard_arrow_down</span>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={-4} className="lf-more">
              <PopoverTitle className="sr-only">More tools</PopoverTitle>
              {shortcuts.map(link)}
            </PopoverContent>
          </Popover>
        </nav>
        <div className="lf-header-tools">
          <Link href="/docs" className="lf-docs" aria-current={pathname === '/docs' ? 'page' : undefined}>
            <span className="material-symbols-outlined" aria-hidden="true">menu_book</span>Docs
          </Link>
          <ThemeToggle />
          <NotificationBell />
          <span className="lf-mode">
            <span className="material-symbols-outlined" aria-hidden="true">{practice ? 'science' : 'computer'}</span>
            {engine}
          </span>
          <Drawer side="right" preventEdgeSwipe open={mobileOpen} onOpenChange={setMobileOpen}>
            <DrawerTrigger aria-label="Open navigation" className="lf-tool lf-mobile-menu">
              <span className="material-symbols-outlined" aria-hidden="true">menu</span>
            </DrawerTrigger>
            <DrawerBackdrop />
            <DrawerContent className="lf-drawer">
              <DrawerTitle className="sr-only">Navigation</DrawerTitle>
              <div className="flex items-center justify-between">
                <Brand onNavigate={close} />
                <DrawerClose className="lf-tool" aria-label="Close navigation">
                  <span className="material-symbols-outlined" aria-hidden="true">close</span>
                </DrawerClose>
              </div>
              <span className="lf-drawer-mode">{engine}</span>
              <nav aria-label="Main">
                {primary.map(link)}
                {shortcuts.map(link)}
                {link(docs)}
              </nav>
            </DrawerContent>
          </Drawer>
        </div>
      </div>
    </header>
  );
}

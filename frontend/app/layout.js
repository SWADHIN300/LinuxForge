import './globals.css';
import './dashboard.css';
import { ThemeProvider } from '@/lib/ThemeContext';
import { NotificationProvider } from '@/lib/NotificationContext';
import Navbar from '@/components/Navbar';

export const metadata = {
  title: 'LinuxForge — Container Management Dashboard',
  description: 'Manage Linux containers, deploy stacks and inspect logs, resource usage and network connections.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="antialiased">
        <script id="theme-init" dangerouslySetInnerHTML={{ __html: `
          try {
            if (localStorage.getItem('theme') === 'dark') document.documentElement.classList.add('dark')
          } catch {}
        ` }} />
        <ThemeProvider>
          <NotificationProvider>
            <a className="lf-skip" href="#content">Skip to content</a>
            <Navbar />
            <div className="lf-page" id="content" tabIndex={-1}>
              {process.env.NEXT_PUBLIC_PRACTICE === 'true' && (
                <aside aria-label="Practice notice" className="lf-practice">
                  <span className="material-symbols-outlined" aria-hidden="true">info</span>
                  Containers and commands are simulated. Changes stay in this browser.
                </aside>
              )}
              {children}
            </div>
          </NotificationProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

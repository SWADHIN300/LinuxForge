import './globals.css';
import { ThemeProvider } from '@/lib/ThemeContext';
import { NotificationProvider } from '@/lib/NotificationContext';
import { DashboardShell } from '@/components/Navbar';

export const metadata = {
  title: 'LinuxForge — Container Management Dashboard',
  description: 'A powerful Linux container simulator with real-time monitoring, log viewing, health checks, stack management, network topology, and more.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="antialiased overflow-x-hidden">
        <ThemeProvider>
          <NotificationProvider>
            <DashboardShell authEnabled={Boolean(process.env.DASHBOARD_AUTH_SHA256)}>
              {children}
            </DashboardShell>
          </NotificationProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

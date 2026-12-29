import './globals.css';
import { ThemeProvider } from '@/lib/ThemeContext';
import { NotificationProvider } from '@/lib/NotificationContext';
import Sidebar from '@/components/Navbar';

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
            {/* Sidebar + TopBar */}
            <Sidebar />
            {/* Main content offset for sidebar + topbar */}
            <div className="lf-main">
              <div className="lf-page">
                {process.env.NEXT_PUBLIC_FRONTEND_ONLY === 'true' && (
                  <p className="mb-5 rounded-lg border border-[#424754] px-4 py-3 text-sm">
                    Frontend preview · The engine is offline. You can browse the dashboard. Live data and engine actions are unavailable.
                  </p>
                )}
                {children}
              </div>
            </div>
          </NotificationProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

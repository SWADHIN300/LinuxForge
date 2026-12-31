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
    <html lang="en" className="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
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
                {process.env.NEXT_PUBLIC_PRACTICE === 'true' && (
                  <p className="mb-5 rounded-lg border border-[#424754] px-4 py-3 text-sm">
                    <strong>Practice mode</strong> · Containers and commands are simulated. Changes stay in this browser.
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

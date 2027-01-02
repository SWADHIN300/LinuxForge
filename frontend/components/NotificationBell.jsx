'use client';

import { Button } from '@ui-sdk/react/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover';
import { useNotifications } from '@/lib/NotificationContext';

export default function NotificationBell() {
  const { notifications, unreadCount, clearAll, markAllRead } = useNotifications();

  return (
    <Popover onOpenChange={open => { if (open) markAllRead(); }}>
      <PopoverTrigger aria-label="Notifications" className="lf-tool relative">
        <span className="material-symbols-outlined" aria-hidden="true">notifications</span>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-lf-accent text-xs font-bold text-lf-on-accent">
            {unreadCount}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="lf-notifications w-80 max-w-[92vw] rounded border border-lf-muted bg-lf-paper text-lf-ink gap-0 overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-lf-rule p-4">
          <PopoverTitle>Notifications</PopoverTitle>
          {notifications.length > 0 && <Button onClick={clearAll} className="text-xs font-medium underline underline-offset-4">Clear all</Button>}
        </div>
        <div className="max-h-72 overflow-y-auto">
          {notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-lf-muted">No notifications</p>
          ) : notifications.map(n => (
            <div key={n.id} className="flex items-start gap-2 border-b border-lf-rule px-4 py-3 last:border-0">
              <span aria-hidden="true">{n.icon}</span>
              <div className="min-w-0">
                <p className="break-words text-sm">{n.message}</p>
                <p className="mt-1 text-xs text-lf-muted">{n.time}</p>
              </div>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

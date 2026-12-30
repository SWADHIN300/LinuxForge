'use client';
import { createContext, useContext, useState, useCallback } from 'react';

const NotificationContext = createContext({
  notifications: [],
  unreadCount: 0,
  addNotification: () => {},
  clearAll: () => {},
  markAllRead: () => {},
});

let nextId = 1;

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const addNotification = useCallback((icon, message) => {
    setNotifications((prev) => [
      { id: nextId++, icon, message, time: 'Just now', read: false },
      ...prev,
    ]);
  }, []);

  const clearAll = useCallback(() => setNotifications([]), []);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  return (
    <NotificationContext.Provider
      value={{ notifications, unreadCount, addNotification, clearAll, markAllRead }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}

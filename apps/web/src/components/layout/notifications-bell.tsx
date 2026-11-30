'use client';

import { formatDateTimeDouala } from '@cecaw/shared';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useMarkNotification, useNotifications } from '@/features/actions/api';

/** Notifications internes de l'utilisateur (D-021) : événements seulement, ni e-mail ni SMS. */
export function NotificationsBell() {
  const list = useNotifications();
  const mark = useMarkNotification();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = list.data?.unread ?? 0;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Notifications${unread ? ` (${unread} non lue${unread > 1 ? 's' : ''})` : ''}`}
        className="text-cecaw-blue-900 hover:bg-cecaw-gray-100 relative rounded-md p-2"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="bg-status-danger absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-[10px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="border-cecaw-gray-300 absolute right-0 z-20 mt-2 w-80 rounded-lg border bg-white shadow-lg"
        >
          <div className="border-cecaw-gray-100 flex items-center justify-between border-b px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                className="text-cecaw-blue-700 text-xs underline"
                onClick={() => mark.mutate('all')}
              >
                Tout marquer comme lu
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(list.data?.items ?? []).length === 0 && (
              <li className="text-cecaw-gray-700 px-3 py-4 text-center text-sm">
                Aucune notification.
              </li>
            )}
            {list.data?.items.map((n) => (
              <li
                key={n.id}
                className={`border-cecaw-gray-100 border-b px-3 py-2 text-sm ${n.readAt ? '' : 'bg-cecaw-blue-50'}`}
              >
                <Link
                  href={n.link ?? '#'}
                  onClick={() => {
                    if (!n.readAt) mark.mutate(n.id);
                    setOpen(false);
                  }}
                  className="block"
                >
                  <span className="font-semibold">{n.title}</span>
                  <span className="text-cecaw-gray-700 block text-xs">{n.message}</span>
                  <span className="text-cecaw-gray-500 block text-[10px]">
                    {formatDateTimeDouala(n.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

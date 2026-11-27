import { cn } from '@cecaw/ui';
import type { HTMLAttributes } from 'react';

const tones = {
  danger: 'border-status-danger/40 bg-red-50 text-status-danger',
  info: 'border-cecaw-blue-700/30 bg-cecaw-blue-50 text-cecaw-blue-900',
  warning: 'border-status-warning/40 bg-cecaw-yellow-50 text-status-warning',
} as const;

export function Alert({
  tone = 'info',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { tone?: keyof typeof tones }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('rounded-md border px-3 py-2 text-sm', tones[tone], className)}
      {...props}
    />
  );
}

import { cn } from '@cecaw/ui';
import type { HTMLAttributes } from 'react';

export const BADGE_TONES = {
  neutral: 'bg-cecaw-gray-100 text-cecaw-gray-700 border-cecaw-gray-300',
  info: 'bg-cecaw-blue-50 text-cecaw-blue-900 border-cecaw-blue-700/30',
  success: 'bg-green-50 text-status-success border-status-success/30',
  warning: 'bg-cecaw-yellow-50 text-status-warning border-status-warning/40',
  danger: 'bg-red-50 text-status-danger border-status-danger/30',
} as const;
export type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

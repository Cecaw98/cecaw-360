import { cn } from '@cecaw/ui';
import type { InputHTMLAttributes } from 'react';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'border-cecaw-gray-300 placeholder:text-cecaw-gray-500 focus:border-cecaw-blue-700 h-10 w-full rounded-md border bg-white px-3 text-sm outline-none aria-[invalid=true]:border-status-danger',
        className,
      )}
      {...props}
    />
  );
}

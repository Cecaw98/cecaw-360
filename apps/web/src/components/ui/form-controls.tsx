import { cn } from '@cecaw/ui';
import type { SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const field =
  'border-cecaw-gray-300 focus:border-cecaw-blue-700 w-full rounded-md border bg-white px-3 text-sm outline-none aria-[invalid=true]:border-status-danger';

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, 'h-10', className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, 'min-h-20 py-2', className)} {...props} />;
}

export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-status-danger text-xs">
      {message}
    </p>
  );
}

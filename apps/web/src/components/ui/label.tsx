'use client';

import * as LabelPrimitive from '@radix-ui/react-label';
import { cn } from '@cecaw/ui';
import type { ComponentProps } from 'react';

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      className={cn('text-cecaw-gray-900 text-sm font-medium', className)}
      {...props}
    />
  );
}

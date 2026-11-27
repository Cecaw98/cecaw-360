import { Slot } from '@radix-ui/react-slot';
import { cn } from '@cecaw/ui';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60',
  {
    variants: {
      variant: {
        primary: 'bg-cecaw-blue-900 text-white hover:bg-cecaw-blue-700',
        secondary:
          'border border-cecaw-gray-300 bg-white text-cecaw-blue-900 hover:bg-cecaw-gray-100',
        ghost: 'text-cecaw-blue-900 hover:bg-cecaw-blue-50',
      },
      size: { md: 'h-10 px-4', lg: 'h-11 px-5 text-base', sm: 'h-8 px-3' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

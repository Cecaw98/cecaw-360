'use client';
import { ContextualHelp } from '@cecaw/ui';
import { usePathname, useRouter } from 'next/navigation';
import { useSession } from '@/features/auth/use-session';
export function WebContextualHelp() {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { data: session } = useSession();
  return (
    <ContextualHelp
      key={pathname}
      pathname={pathname}
      platform="web"
      permissions={session?.user.permissions ?? []}
      authenticated={!!session}
      onNavigate={(href) => router.push(href)}
    />
  );
}

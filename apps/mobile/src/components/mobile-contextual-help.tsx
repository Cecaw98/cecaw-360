import { ContextualHelp } from '@cecaw/ui';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSession } from '@/features/auth/use-session';
export function MobileContextualHelp() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: session } = useSession();
  return (
    <ContextualHelp
      key={pathname}
      pathname={pathname}
      platform="mobile"
      permissions={session?.user.permissions ?? []}
      authenticated={!!session}
      onNavigate={(href) => navigate(href)}
    />
  );
}

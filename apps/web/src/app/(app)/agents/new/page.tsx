'use client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CreateUserForm } from '@/features/admin/create-user-form';
import { useSession } from '@/features/auth/use-session';
import { can } from '@/lib/permissions';
import { Alert } from '@/components/ui/alert';
import { PageHeader } from '@/components/ui/states';
export default function NewAgentPage() {
  const { data } = useSession();
  const router = useRouter();
  if (!can(data?.user.permissions ?? [], 'user', 'manage'))
    return <Alert tone="danger">Votre profil ne permet pas de créer un agent.</Alert>;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link href="/agents" className="text-sm underline">
        ← Agents
      </Link>
      <PageHeader
        title="Nouvel agent"
        description="Créer un compte terrain, son agence de rattachement et ses agences autorisées."
      />
      <CreateUserForm initialRoles={['AGENT_TERRAIN']} onClose={() => router.push('/agents')} />
    </div>
  );
}

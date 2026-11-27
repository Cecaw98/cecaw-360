import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError, PRODUCT_NAME, loginRequestSchema } from '@cecaw/shared';
import { DemoBanner, LogoSlot } from '@cecaw/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';
import type { z } from 'zod';
import { deviceId, useOnline } from '@/services/device';
import { api } from '@/services/api';
import { SESSION_KEY, useAppMode, useSession } from './use-session';

const formSchema = loginRequestSchema.pick({ identifier: true, password: true });
type FormValues = z.infer<typeof formSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const session = useSession();
  const appMode = useAppMode();
  const online = useOnline();
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { identifier: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  if (session.data) return <Navigate to="/today" replace />;

  const onSubmit = form.handleSubmit(async ({ identifier, password }) => {
    setServerError(null);
    try {
      const s = await api.login(identifier, password, deviceId());
      queryClient.setQueryData(SESSION_KEY, s);
      navigate('/today', { replace: true });
    } catch (error) {
      setServerError(
        error instanceof ApiClientError ? error.message : 'Connexion impossible pour le moment.',
      );
    }
  });

  const field =
    'h-12 w-full rounded-md border border-cecaw-gray-300 bg-white px-3 outline-none focus:border-cecaw-blue-700 aria-[invalid=true]:border-status-danger';

  return (
    <div className="flex min-h-dvh flex-col">
      <DemoBanner mode={appMode.data ?? null} />
      <main className="flex flex-1 flex-col justify-center px-5 py-8">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <LogoSlot className="h-14 w-28" />
          <h1 className="text-cecaw-blue-900 text-2xl font-bold">{PRODUCT_NAME}</h1>
          <p className="text-cecaw-gray-700 text-sm">Espace agent terrain</p>
        </div>
        {!online && (
          <p
            role="status"
            className="border-status-warning/40 bg-cecaw-yellow-50 text-status-warning mb-4 rounded-md border px-3 py-2 text-sm"
          >
            Vous êtes hors connexion. La première connexion nécessite le réseau.
          </p>
        )}
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Matricule ou adresse e-mail
            <input
              className={field}
              autoComplete="username"
              autoCapitalize="characters"
              aria-invalid={!!errors.identifier}
              {...form.register('identifier')}
            />
            {errors.identifier && (
              <span className="text-status-danger text-xs">{errors.identifier.message}</span>
            )}
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Mot de passe
            <input
              className={field}
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              {...form.register('password')}
            />
            {errors.password && (
              <span className="text-status-danger text-xs">{errors.password.message}</span>
            )}
          </label>
          {serverError && (
            <p
              role="alert"
              className="border-status-danger/40 text-status-danger rounded-md border bg-red-50 px-3 py-2 text-sm"
            >
              {serverError}
            </p>
          )}
          <button
            type="submit"
            disabled={isSubmitting || !online}
            className="bg-cecaw-blue-900 h-12 rounded-md font-semibold text-white disabled:opacity-60"
          >
            {isSubmitting ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
      </main>
    </div>
  );
}

'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ApiClientError, MODULE_NAME, PRODUCT_NAME, loginRequestSchema } from '@cecaw/shared';
import { DemoBanner, LogoSlot } from '@cecaw/ui';
import { useQueryClient } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SESSION_KEY, useAppMode } from '@/features/auth/use-session';
import { api } from '@/lib/api';

const formSchema = loginRequestSchema.pick({ identifier: true, password: true });
type FormValues = z.infer<typeof formSchema>;

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const appMode = useAppMode();
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { identifier: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ identifier, password }) => {
    setServerError(null);
    try {
      const session = await api.login(identifier, password);
      queryClient.setQueryData(SESSION_KEY, session);
      router.replace('/dashboard');
    } catch (error) {
      setServerError(
        error instanceof ApiClientError ? error.message : 'Connexion impossible pour le moment.',
      );
    }
  });

  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner mode={appMode.data ?? null} />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 flex flex-col items-center gap-3 text-center">
            <LogoSlot className="h-14 w-28" />
            <div>
              <h1 className="text-cecaw-blue-900 text-2xl font-bold">{PRODUCT_NAME}</h1>
              <p className="text-cecaw-gray-700 text-sm">{MODULE_NAME}</p>
            </div>
          </div>
          <Card>
            <CardContent className="py-6">
              <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="identifier">Matricule ou adresse e-mail</Label>
                  <Input
                    id="identifier"
                    autoComplete="username"
                    autoFocus
                    aria-invalid={!!errors.identifier}
                    aria-describedby={errors.identifier ? 'identifier-error' : undefined}
                    {...form.register('identifier')}
                  />
                  {errors.identifier && (
                    <p id="identifier-error" className="text-status-danger text-xs">
                      {errors.identifier.message}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="password">Mot de passe</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    {...form.register('password')}
                  />
                  {errors.password && (
                    <p id="password-error" className="text-status-danger text-xs">
                      {errors.password.message}
                    </p>
                  )}
                </div>
                {serverError && <Alert tone="danger">{serverError}</Alert>}
                <Button type="submit" size="lg" disabled={isSubmitting}>
                  <LogIn className="size-4" aria-hidden />
                  {isSubmitting ? 'Connexion…' : 'Se connecter'}
                </Button>
              </form>
            </CardContent>
          </Card>
          <p className="text-cecaw-gray-500 mt-4 text-center text-xs">
            Application interne de CECAW FINANCE S.A. — accès nominatif réservé au personnel
            habilité.
          </p>
        </div>
      </main>
    </div>
  );
}

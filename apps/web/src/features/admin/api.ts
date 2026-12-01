'use client';

import type {
  AdminUser,
  AuditEventView,
  AuditIntegrity,
  Paginated,
  UserCreateInput,
  UserCreated,
  UserRolesUpdateInput,
  UserScopeUpdateInput,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toQuery } from '@/features/missions/api';
import { api } from '@/lib/api';

export interface AgencyOption {
  id: string;
  code: string;
  name: string;
}

/** Agences du périmètre de l'utilisateur connecté. */
export function useAgencies() {
  return useQuery({
    queryKey: ['agencies'],
    queryFn: async () => (await api.request<{ items: AgencyOption[] }>('/agencies')).items,
    staleTime: 5 * 60_000,
  });
}

export function useAdminUsers(q: Record<string, string | number | undefined>) {
  return useQuery({
    queryKey: ['admin-users', q],
    queryFn: () => api.request<Paginated<AdminUser>>(`/admin/users${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function useAdminUser(id: string) {
  return useQuery({
    queryKey: ['admin-user', id],
    queryFn: () => api.request<AdminUser>(`/admin/users/${id}`),
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UserCreateInput) =>
      api.request<UserCreated>('/admin/users', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });
}

type UserChange =
  | { kind: 'roles'; body: UserRolesUpdateInput }
  | { kind: 'scope'; body: UserScopeUpdateInput }
  | { kind: 'deactivate' | 'reactivate'; body: { reason: string } };

export function useChangeUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: UserChange) =>
      change.kind === 'roles' || change.kind === 'scope'
        ? api.request<AdminUser>(`/admin/users/${id}/${change.kind}`, {
            method: 'PUT',
            body: change.body,
          })
        : api.request<AdminUser>(`/admin/users/${id}/${change.kind}`, {
            method: 'POST',
            body: change.body,
          }),
    onSuccess: (user) => {
      qc.setQueryData(['admin-user', id], user);
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}

export function useAuditEvents(q: Record<string, string | number | undefined>) {
  return useQuery({
    queryKey: ['audit-events', q],
    queryFn: () => api.request<Paginated<AuditEventView>>(`/audit/events${toQuery(q)}`),
    placeholderData: (p) => p,
  });
}

export function useAuditActions() {
  return useQuery({
    queryKey: ['audit-actions'],
    queryFn: async () => (await api.request<{ items: string[] }>('/audit/actions')).items,
  });
}

export function useAuditIntegrity() {
  return useMutation({
    mutationFn: () => api.request<AuditIntegrity>('/audit/integrity'),
  });
}

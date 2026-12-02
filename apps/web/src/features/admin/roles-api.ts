'use client';
import type { RoleMatrix, RolePermissionsUpdate, RoleCode } from '@cecaw/shared';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
export function useRoles() {
  return useQuery({
    queryKey: ['admin-roles'],
    queryFn: () =>
      api.request<{
        items: {
          code: RoleCode;
          name: string;
          userCount: number;
          permissionCount: number;
          editable: boolean;
        }[];
      }>('/admin/roles'),
  });
}
export function useRole(code: string) {
  return useQuery({
    queryKey: ['admin-role', code],
    queryFn: () => api.request<RoleMatrix>(`/admin/roles/${code}`),
  });
}
export function useSaveRole(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RolePermissionsUpdate) =>
      api.request<RoleMatrix>(`/admin/roles/${code}/permissions`, { method: 'PUT', body }),
    onSuccess: (data) => {
      qc.setQueryData(['admin-role', code], data);
      void qc.invalidateQueries({ queryKey: ['admin-roles'] });
    },
  });
}

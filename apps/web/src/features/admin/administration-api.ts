'use client';
import type { ProjectBoardStats } from '@cecaw/shared';
import type {
  Paginated,
  ProjectTask,
  ProjectTaskCreate,
  ProjectTaskUpdate,
  ThresholdUpdate,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toQuery } from '@/features/missions/api';
export type { ThresholdSettingView as Setting } from '@cecaw/shared';
import type { ThresholdSettingView as Setting } from '@cecaw/shared';
export function useSettings(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-settings'],
    enabled,
    queryFn: () => api.request<{ items: Setting[] }>('/admin/settings'),
  });
}
export function useSaveSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...body }: ThresholdUpdate & { code: string }) =>
      api.request(`/admin/settings/${code}`, { method: 'PUT', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin-settings'] });
      await qc.invalidateQueries({ queryKey: ['business-defaults'] });
      await Promise.all(
        [
          'kpis',
          'dashboard',
          'coverage',
          'alerts',
          'missions',
          'calendar',
          'debtors',
          'promises',
        ].map((key) => qc.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
}
export function useProjectTasks(
  status: string,
  page: number,
  enabled: boolean,
  filters: Record<string, string> = {},
) {
  return useQuery({
    queryKey: ['project-tasks', status, page, filters],
    enabled,
    queryFn: () =>
      api.request<Paginated<ProjectTask>>(
        `/admin/project/tasks${toQuery({ ...filters, status, page, pageSize: 20 })}`,
      ),
  });
}
export function useCreateProjectTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProjectTaskCreate) =>
      api.request<ProjectTask>('/admin/project/tasks', { method: 'POST', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['project-tasks'] });
      await qc.invalidateQueries({ queryKey: ['project-stats'] });
    },
  });
}
export function useUpdateProjectTask(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProjectTaskUpdate) =>
      api.request<ProjectTask>(`/admin/project/tasks/${id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['project-tasks'] });
      await qc.invalidateQueries({ queryKey: ['project-stats'] });
    },
  });
}

export function useProjectStats(filters: Record<string, string>, enabled: boolean) {
  return useQuery({
    queryKey: ['project-stats', filters],
    enabled,
    queryFn: () => api.request<ProjectBoardStats>(`/admin/project/stats${toQuery(filters)}`),
  });
}

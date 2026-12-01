'use client';

import type {
  ImportBatchView,
  ImportPreview,
  ImportRejectView,
  ImportRequest,
  Paginated,
} from '@cecaw/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useImports(page: number) {
  return useQuery({
    queryKey: ['imports', page],
    queryFn: () => api.request<Paginated<ImportBatchView>>(`/imports?page=${page}&pageSize=20`),
    placeholderData: (p) => p,
  });
}

export function useImport(id: string) {
  return useQuery({
    queryKey: ['import', id],
    queryFn: () => api.request<ImportBatchView>(`/imports/${id}`),
  });
}

export function useImportRejects(id: string, page: number) {
  return useQuery({
    queryKey: ['import-rejects', id, page],
    queryFn: () =>
      api.request<Paginated<ImportRejectView>>(`/imports/${id}/rejects?page=${page}&pageSize=50`),
    placeholderData: (p) => p,
  });
}

/** Aperçu : aucune écriture côté serveur. */
export function usePreviewImport() {
  return useMutation({
    mutationFn: (body: ImportRequest) =>
      api.request<ImportPreview>('/imports/preview', { method: 'POST', body }),
  });
}

export function useExecuteImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ImportRequest) =>
      api.request<ImportBatchView>('/imports/execute', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['imports'] }),
  });
}

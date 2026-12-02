'use client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
export function useBusinessDefaults() {
  return useQuery({
    queryKey: ['business-defaults'],
    queryFn: () =>
      api.request<{ analysisPeriodDays: number; fieldPositionLookbackDays: number }>(
        '/settings/business-defaults',
      ),
    staleTime: 60000,
  });
}
export function useAnalysisStart(today: string) {
  const defaults = useBusinessDefaults();
  const [choice, setChoice] = useState<string | null>(null);
  const days = defaults.data?.analysisPeriodDays ?? 30;
  const fallback = new Date(Date.parse(today + 'T00:00:00Z') + (1 - days) * 86400000)
    .toISOString()
    .slice(0, 10);
  return [choice ?? fallback, setChoice] as const;
}

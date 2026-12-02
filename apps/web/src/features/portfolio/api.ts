'use client';
import { useQuery } from '@tanstack/react-query';
import type { Paginated, PortfolioLoanSummary, PortfolioLoan, PortfolioStats } from '@cecaw/shared';
import { api } from '@/lib/api';
import { toQuery } from '@/features/missions/api';
export function usePortfolio(filters: Record<string, string | number>, enabled: boolean) {
  return useQuery({
    queryKey: ['portfolio', filters],
    enabled,
    queryFn: () =>
      api.request<Paginated<PortfolioLoanSummary>>(`/portfolio/loans${toQuery(filters)}`),
  });
}
export function usePortfolioStats(filters: Record<string, string | number>, enabled: boolean) {
  return useQuery({
    queryKey: ['portfolio-stats', filters],
    enabled,
    queryFn: () => api.request<PortfolioStats>(`/portfolio/stats${toQuery(filters)}`),
  });
}
export function usePortfolioLoan(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['portfolio-loan', id],
    enabled,
    queryFn: () => api.request<PortfolioLoan>(`/portfolio/loans/${id}`),
  });
}

'use client';

import {
  SEARCH_MIN_LENGTH,
  type SearchCategory,
  type SearchHit,
  type SearchResult,
} from '@cecaw/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const SEARCH_CATEGORY_LABELS: Record<SearchCategory, string> = {
  missions: 'Missions',
  clients: 'Clients',
  prospects: 'Prospects',
  locations: 'Lieux',
  actions: 'Actions',
};

/** Recherche transversale ; les droits sont appliqués par l'API (D-028). */
export function useSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ['search', term],
    queryFn: () => api.request<SearchResult>(`/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= SEARCH_MIN_LENGTH,
  });
}

/** Page de destination d'un résultat. */
export function hitHref(category: SearchCategory, hit: SearchHit): string | null {
  switch (category) {
    case 'missions':
      return `/missions/${hit.id}`;
    case 'clients':
      return `/clients/${hit.id}`;
    case 'actions':
      return `/actions/${hit.id}`;
    case 'prospects':
      return `/prospects?q=${encodeURIComponent(hit.reference ?? hit.label)}`;
    case 'locations':
      if (!hit.owner) return null;
      return hit.owner.type === 'CLIENT'
        ? `/clients/${hit.owner.id}`
        : `/prospects?q=${encodeURIComponent(hit.owner.label)}`;
  }
}

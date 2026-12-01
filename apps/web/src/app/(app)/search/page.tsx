'use client';

import { SEARCH_MIN_LENGTH } from '@cecaw/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui/states';
import { SEARCH_CATEGORY_LABELS, hitHref, useSearch } from '@/features/search/api';

function SearchResults({ q }: { q: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(q);
  const result = useSearch(q);
  const tooShort = q.trim().length < SEARCH_MIN_LENGTH;

  function submit(event: FormEvent) {
    event.preventDefault();
    router.replace(`/search?q=${encodeURIComponent(draft.trim())}`);
  }

  const categories = result.data?.categories ?? [];
  const found = categories.reduce((n, c) => n + c.total, 0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        title="Recherche"
        description="Missions, personnes, lieux et actions de votre périmètre uniquement."
      />
      <form role="search" onSubmit={submit} className="flex gap-2">
        <Input
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Texte recherché"
          placeholder="Référence, nom, adresse…"
          maxLength={100}
        />
        <Button type="submit">Rechercher</Button>
      </form>

      {tooShort ? (
        <EmptyState>Saisissez au moins {SEARCH_MIN_LENGTH} caractères.</EmptyState>
      ) : result.isPending ? (
        <Loading label="Recherche en cours…" />
      ) : result.isError ? (
        <ErrorState error={result.error} />
      ) : found === 0 ? (
        <EmptyState>Aucun résultat dans votre périmètre pour « {q} ».</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {categories
            .filter((c) => c.total > 0)
            .map((c) => (
              <Card key={c.category} aria-label={SEARCH_CATEGORY_LABELS[c.category]}>
                <CardHeader className="flex items-baseline justify-between">
                  <CardTitle>{SEARCH_CATEGORY_LABELS[c.category]}</CardTitle>
                  <span className="text-cecaw-gray-700 text-xs">
                    {c.total > c.items.length
                      ? `${c.items.length} premiers sur ${c.total}`
                      : `${c.total} résultat${c.total > 1 ? 's' : ''}`}
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  <ul className="divide-cecaw-gray-100 divide-y">
                    {c.items.map((hit) => {
                      const href = hitHref(c.category, hit);
                      const body = (
                        <>
                          <div className="text-sm font-semibold">{hit.label}</div>
                          <div className="text-cecaw-gray-700 text-xs">
                            {hit.detail} · {hit.agency}
                          </div>
                        </>
                      );
                      return (
                        <li key={hit.id}>
                          {href ? (
                            <Link href={href} className="hover:bg-cecaw-gray-100 block px-5 py-2">
                              {body}
                            </Link>
                          ) : (
                            <div className="px-5 py-2">{body}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            ))}
        </div>
      )}
    </div>
  );
}

/** Une nouvelle recherche lancée depuis l'en-tête réinitialise le champ (clé = texte). */
function SearchFromUrl() {
  const q = useSearchParams().get('q') ?? '';
  return <SearchResults key={q} q={q} />;
}

export default function SearchPage() {
  return (
    <Suspense fallback={<Loading />}>
      <SearchFromUrl />
    </Suspense>
  );
}

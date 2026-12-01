'use client';

import { SEARCH_MIN_LENGTH } from '@cecaw/shared';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Input } from '@/components/ui/input';

/** Barre de recherche de l'en-tête : ouvre la page de résultats. */
export function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const term = q.trim();
    if (term.length < SEARCH_MIN_LENGTH) return;
    router.push(`/search?q=${encodeURIComponent(term)}`);
  }

  return (
    <form role="search" onSubmit={submit} className="relative w-full max-w-sm">
      <Search
        className="text-cecaw-gray-500 pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        aria-hidden
      />
      <Input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Rechercher une mission, une personne, un lieu…"
        aria-label="Recherche transversale"
        className="h-9 pl-9"
        maxLength={100}
      />
    </form>
  );
}

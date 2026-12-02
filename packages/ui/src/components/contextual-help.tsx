'use client';
import { useEffect, useId, useRef, useState, type MouseEvent, type SVGProps } from 'react';
import {
  cleanHelpPath,
  resolveHelpArticle,
  visibleHelpArticles,
  searchHelpArticles,
  relatedHelpArticles,
  type HelpPlatform,
} from '@cecaw/shared';
function HelpIcon({
  kind,
  ...props
}: SVGProps<SVGSVGElement> & { kind: 'help' | 'search' | 'close' | 'arrow' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {kind === 'help' ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4M12 16h.01" />
        </>
      ) : kind === 'search' ? (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 4 4" />
        </>
      ) : kind === 'close' ? (
        <path d="m6 6 12 12M6 18 18 6" />
      ) : (
        <path d="M5 12h14m-6-6 6 6-6 6" />
      )}
    </svg>
  );
}
export interface ContextualHelpProps {
  pathname: string;
  platform: HelpPlatform;
  permissions: readonly string[];
  authenticated: boolean;
  onNavigate: (href: string) => void;
}
/** Aide locale partagée : modale native, focus clavier et liens autorisés. */
export function ContextualHelp({
  pathname,
  platform,
  permissions,
  authenticated,
  onNavigate,
}: ContextualHelpProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const articleRef = useRef<HTMLHeadingElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = resolveHelpArticle(pathname, platform, permissions, authenticated);
  const available = visibleHelpArticles(platform, permissions, authenticated);
  const article = available.find((a) => a.id === selectedId) ?? current;
  const results = searchHelpArticles(query, platform, permissions, authenticated);
  const searching = !!query.trim();
  const related = relatedHelpArticles(article, platform, permissions, authenticated).filter(
    (a) => a.href[platform] !== cleanHelpPath(pathname),
  );
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (dialog.open) dialog.close();
    };
  }, [open]);
  const close = () => setOpen(false);
  const navigate = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    close();
    onNavigate(href);
  };
  const choose = (articleId: string | null) => {
    setSelectedId(articleId);
    setQuery('');
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    requestAnimationFrame(() => articleRef.current?.focus({ preventScroll: true }));
  };
  const linkClass =
    'inline-flex min-h-11 items-center justify-between gap-2 rounded-lg border border-cecaw-gray-300 bg-white px-3 py-2 text-sm font-medium text-cecaw-blue-900 hover:border-amber-300 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow';
  return (
    <>
      <button
        type="button"
        aria-label="Aide de cette page"
        title="Aide de cette page"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(true)}
        className={`fixed right-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-full border border-amber-200 bg-cecaw-blue-900 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_18px_rgba(16,35,86,0.22)] hover:bg-cecaw-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow focus-visible:ring-offset-2 ${platform === 'mobile' ? 'bottom-[calc(5rem+env(safe-area-inset-bottom))]' : 'bottom-5'}`}
      >
        <HelpIcon kind="help" className="h-5 w-5" />
        <span>Aide</span>
      </button>
      <dialog
        ref={dialogRef}
        id={id}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-summary`}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const items = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              'button, a[href], input, select, textarea, [tabindex]',
            ),
          ].filter(
            (item) =>
              item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length > 0,
          );
          const active = document.activeElement;
          const outside = !items.some((item) => item === active);
          const target = event.shiftKey ? items.at(-1) : items[0];
          if (
            target &&
            (outside || (event.shiftKey ? active === items[0] : active === items.at(-1)))
          ) {
            event.preventDefault();
            target.focus();
          }
        }}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={close}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            close();
        }}
        className="m-auto overflow-hidden rounded-2xl border border-cecaw-gray-300 bg-white p-0 text-cecaw-blue-900 shadow-2xl backdrop:bg-slate-950/45"
        style={{
          width: 'min(36rem, calc(100vw - 1.5rem))',
          maxWidth: 'none',
          height: 'min(48rem, calc(100dvh - 1.5rem))',
          maxHeight: 'calc(100dvh - 1.5rem)',
        }}
      >
        <div className="flex h-full min-h-0 flex-col">
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-cecaw-gray-300 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <h2
                id={`${id}-title`}
                ref={titleRef}
                tabIndex={-1}
                className="text-lg font-bold outline-none"
              >
                Aide
              </h2>
              <p id={`${id}-summary`} className="mt-1 text-xs leading-relaxed text-cecaw-gray-700">
                {article.summary}
              </p>
            </div>
            <button
              type="button"
              aria-label="Fermer l’aide"
              onClick={close}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-cecaw-gray-700 hover:bg-cecaw-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow"
            >
              <HelpIcon kind="close" className="h-5 w-5" />
            </button>
          </header>
          <div className="shrink-0 border-b border-cecaw-gray-300 px-4 py-3 sm:px-5">
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50/30 px-3 focus-within:ring-2 focus-within:ring-cecaw-yellow">
              <HelpIcon kind="search" className="h-4 w-4 shrink-0 text-cecaw-gray-700" />
              <span className="sr-only">Rechercher dans l’aide</span>
              <input
                type="search"
                maxLength={150}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (scrollRef.current) scrollRef.current.scrollTop = 0;
                }}
                placeholder="Rechercher une page ou une action…"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm text-cecaw-blue-900 outline-none placeholder:text-cecaw-gray-700"
              />
            </label>
          </div>
          <div
            ref={scrollRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
          >
            {searching ? (
              <section aria-label="Résultats de l’aide">
                <h3 className="text-base font-bold">Résultats dans l’aide</h3>
                <p role="status" className="mt-1 text-xs text-cecaw-gray-700">
                  {results.length} guide(s) accessible(s)
                </p>
                {results.length ? (
                  <ul className="mt-3 flex flex-col gap-2">
                    {results.slice(0, 20).map((result) => (
                      <li key={result.id}>
                        <button
                          type="button"
                          className="w-full rounded-xl border border-cecaw-gray-300 p-3 text-left hover:border-amber-300 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow"
                          onClick={() => choose(result.id)}
                        >
                          <span className="block text-sm font-semibold">{result.title}</span>
                          <span className="mt-1 block text-xs leading-relaxed text-cecaw-gray-700">
                            {result.summary}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 rounded-lg bg-cecaw-gray-100 p-3 text-sm">
                    Aucun résultat. Essayez un nom de page ou une action, par exemple mission,
                    prospect ou crédit.
                  </p>
                )}
                {results.length > 20 && (
                  <p className="mt-3 text-xs text-cecaw-gray-700">
                    Affinez votre recherche pour voir les autres guides.
                  </p>
                )}
                <button
                  type="button"
                  className="mt-4 min-h-11 text-sm font-semibold underline"
                  onClick={() => choose(null)}
                >
                  Revenir à l’aide de cette page
                </button>
              </section>
            ) : (
              <article>
                {article.id !== current.id && (
                  <button
                    type="button"
                    className="mb-3 min-h-11 text-sm font-medium underline"
                    onClick={() => choose(null)}
                  >
                    ← Aide de la page affichée
                  </button>
                )}
                <h3 ref={articleRef} tabIndex={-1} className="text-lg font-bold outline-none">
                  {article.title}
                </h3>
                {article.id !== 'general' && (
                  <section
                    className="mt-4 rounded-xl border border-blue-100 bg-blue-50/70 p-3"
                    aria-label="Comment accéder à cette page"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wide">
                      Comment y accéder
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-cecaw-gray-700">
                      {article.access}
                    </p>
                    {article.href[platform] &&
                      cleanHelpPath(pathname) !== article.href[platform] && (
                        <a
                          href={article.href[platform]}
                          onClick={(event) => navigate(event, article.href[platform]!)}
                          className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-3 text-xs font-semibold shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cecaw-yellow"
                        >
                          Aller à la page
                          <HelpIcon kind="arrow" className="h-4 w-4" />
                        </a>
                      )}
                  </section>
                )}
                <section className="mt-5" aria-label="Orientations">
                  <h4 className="text-sm font-bold">Comment procéder ?</h4>
                  <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-cecaw-gray-900">
                    {article.steps.map((step, index) => (
                      <li key={index} className="pl-1">
                        {step}
                      </li>
                    ))}
                  </ol>
                </section>
                <section
                  className="mt-5 rounded-xl bg-cecaw-gray-100 p-3"
                  aria-label="Points à retenir"
                >
                  <h4 className="text-sm font-bold">À retenir</h4>
                  <ul className="mt-2 list-disc space-y-2 pl-4 text-sm leading-relaxed text-cecaw-gray-900">
                    {article.notes.map((note, index) => (
                      <li key={index}>{note}</li>
                    ))}
                  </ul>
                </section>
                {!!related.length && (
                  <nav
                    className="mt-6 border-t border-cecaw-gray-300 pt-4"
                    aria-label="Pages liées"
                  >
                    <h4 className="text-sm font-bold">Pages liées</h4>
                    <p className="mt-1 text-xs text-cecaw-gray-700">
                      Poursuivre dans une page associée à ces orientations.
                    </p>
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                      {related.map((target) => (
                        <li className="flex" key={target.id}>
                          <a
                            className={`${linkClass} w-full`}
                            href={target.href[platform]}
                            onClick={(event) => navigate(event, target.href[platform]!)}
                          >
                            <span>{target.title}</span>
                            <HelpIcon kind="arrow" className="h-4 w-4 shrink-0" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </nav>
                )}
              </article>
            )}
          </div>
          <footer className="shrink-0 border-t border-cecaw-gray-300 bg-cecaw-gray-100 px-4 py-3 text-[11px] text-cecaw-gray-700 sm:px-5">
            Les pages proposées tiennent compte de vos habilitations. Cette aide reste consultable
            sans envoyer votre recherche.
          </footer>
        </div>
      </dialog>
    </>
  );
}

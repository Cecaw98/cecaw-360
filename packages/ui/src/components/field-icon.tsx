import type { SVGProps } from 'react';
export function FieldIcon({
  kind,
  ...props
}: SVGProps<SVGSVGElement> & {
  kind: 'clients' | 'prospect' | 'missions' | 'locations' | 'report' | 'sync' | 'actions';
}) {
  const paths = {
    clients: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" />
      </>
    ),
    prospect: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M19 8v8m-4-4h8" />
      </>
    ),
    missions: (
      <>
        <rect x="5" y="4" width="14" height="18" rx="2" />
        <path d="M9 2h6v4H9zM9 11h6m-6 5h6" />
      </>
    ),
    locations: (
      <>
        <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="3" />
      </>
    ),
    report: (
      <>
        <path d="M14 2H5v20h14V7zM14 2v6h5M8 12h8m-8 4h8" />
      </>
    ),
    sync: (
      <>
        <path d="M21 7h-6V1m6 6a9 9 0 0 0-16-3M3 17h6v6m-6-6a9 9 0 0 0 16 3" />
      </>
    ),
    actions: (
      <>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="m7 12 3 3 7-7" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[kind]}
    </svg>
  );
}

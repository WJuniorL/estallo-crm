import type { ReactNode } from "react";

/** Os ícones do modelo: traço de 1,65 numa grade de 24. */
const ICONES = {
  overview: <path d="M3 3v18h18M7 16v-5M12 16V7M17 16v-8" />,
  bot: (
    <>
      <rect x="4" y="7" width="16" height="13" rx="3" />
      <path d="M12 3v4M2 12v4m20-4v4M8 12h.01M16 12h.01M9 16h6" />
    </>
  ),
  chat: <path d="M20 11a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 14-4Z" />,
  chevron: <path d="m7 10 5 5 5-5" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 11h18M7 15h2m6 0h2m-10 3h2" />
    </>
  ),
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  funnel: <path d="M3 4h18l-7 9v6l-4 2v-8Z" />,
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m17-6a4 4 0 0 1 3 4v2M16 3a4 4 0 0 1 0 8" />
      <circle cx="9" cy="7" r="4" />
    </>
  ),
  source: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3M16 8l3-3" />
    </>
  ),
  x: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12 4 4L19 6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6m0-10h.01" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  uptrend: <path d="m3 17 6-6 4 4 8-10M15 5h6v6" />,
  downtrend: <path d="m3 7 6 6 4-4 8 10M15 19h6v-6" />,
  coins: (
    <>
      <ellipse cx="9" cy="6" rx="6" ry="3" />
      <path d="M3 6v4c0 1.7 2.7 3 6 3 1 0 2-.1 3-.4M3 10v4c0 1.7 2.7 3 6 3m0 0v3" />
      <ellipse cx="16" cy="14" rx="5" ry="3" />
      <path d="M11 14v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  ticket: (
    <>
      <path d="M3 8V4h18v4a4 4 0 0 0 0 8v4H3v-4a4 4 0 0 0 0-8Z" />
      <path d="M15 5v2m0 4v2m0 4v2" />
    </>
  ),
  inbox: (
    <>
      <path d="M4 4h16l2 10v6H2v-6Z" />
      <path d="M2 14h6l2 3h4l2-3h6" />
    </>
  ),
  columns: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18m6-18v18M5 7h2m4 0h2m4 0h2M5 10h2m4 0h2" />
    </>
  ),
  link: (
    <path
      d="m10 13 4-4M8 16l-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"
      transform="translate(2 1) scale(.85)"
    />
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  history: <path d="M3 5v5h5M3.5 9a9 9 0 1 1 .7 8M12 7v5l3 2" />,
  phone: <path d="m5 3 4 1 1 5-3 2a15 15 0 0 0 6 6l2-3 5 1 1 4c-2 4-8 2-13-3S1 5 5 3Z" />,
} satisfies Record<string, ReactNode>;

export type NomeDoIcone = keyof typeof ICONES;

export function Icone({ nome, className = "" }: { nome: NomeDoIcone; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {ICONES[nome]}
    </svg>
  );
}

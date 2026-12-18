// Line icons of the approved import draft (same strokes as the panel menu).
// Decorative: every one is aria-hidden; the text next to it says what it is.

const PATHS = {
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 17.5h2" />
      <path d="M12 7v5m-2-2 2 2 2-2" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M4.5 19.5 6 15.6A7.5 7.5 0 1 1 8.6 18Z" />
      <path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M12 12v6m-3-3 3-3 3 3" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.01" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  spark: (
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  ),
  quote: <path d="M7 7h4v4H8a1 1 0 0 0-1 1v3M14 7h4v4h-3a1 1 0 0 0-1 1v3" />,
  call: (
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
  ),
  apple: (
    <>
      <path d="M15.5 3.5c-1 .1-2.2.7-2.9 1.6-.6.7-1.1 1.8-.9 2.8 1.1.1 2.2-.6 2.9-1.4.6-.8 1-1.9.9-3Z" />
      <path d="M16.7 12.6c0-2 1.6-2.9 1.7-3a3.7 3.7 0 0 0-2.9-1.6c-1.2-.1-2.4.7-3 .7s-1.6-.7-2.6-.7A3.9 3.9 0 0 0 6.6 10c-1.4 2.4-.4 6 1 8 .7 1 1.4 2 2.5 2s1.4-.7 2.6-.7 1.5.7 2.6.7 1.8-1 2.4-2a8 8 0 0 0 1.1-2.3 3.4 3.4 0 0 1-2.1-3.1Z" />
    </>
  ),
  android: (
    <>
      <rect x="5" y="9" width="14" height="10" rx="2" />
      <path d="M8 9a4 4 0 0 1 8 0M9 6 8 4.5M15 6l1-1.5M10 12.5v.01M14 12.5v.01" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  chevronUp: <path d="m6 15 6-6 6 6" />,
  arrowDown: <path d="M12 4v16m-5-5 5 5 5-5" />,
};

export function Icon({
  name,
  size = 20,
  stroke = 1.9,
  className,
}: {
  name: keyof typeof PATHS;
  size?: number;
  stroke?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}

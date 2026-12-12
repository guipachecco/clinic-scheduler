import Image from "next/image";
import Link from "next/link";

import { cn } from "@/lib/utils";

import { QUOTE_URL } from "./quote-link";

// Shared pieces of the landing page (2027 look: light paper, Zemana purple,
// the yellow highlighter). The sections use the brand colours directly (not
// theme tokens), so they look the same in the light and dark themes.

// Big condensed headline type (Bricolage Grotesque, narrow width).
export const displayClass =
  "font-heading font-extrabold leading-[0.95] tracking-[-0.02em] [font-stretch:80%]";

// The yellow highlighter behind a word of a headline.
export function Highlight({ children }: { children: React.ReactNode }) {
  return <span className="text-[#2a0081]">{children}</span>;
}

// A small plain label above a headline. No pill and no dot: the pill-with-dot
// above every heading read as a template. Pass bg + padding for a badge.
export function Sticker({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md text-sm font-bold tracking-[0.06em] text-[#2a0081] uppercase",
        className,
      )}
    >
      {children}
    </span>
  );
}

// A 3D icon floating slowly (still under reduced motion). Decorative only.
export function Float3D({
  name,
  size,
  className,
  delay = 0,
  keep = false,
}: {
  name: string;
  size: number;
  className?: string;
  delay?: number;
  keep?: boolean;
}) {
  // prévia: 3D só em volta do celular do topo (igual ao site no ar)
  if (!keep) return null;
  return (
    <Image
      src={`/landing/3d/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      style={{ animationDelay: `${delay}s` }}
      className={cn(
        "landing-float pointer-events-none drop-shadow-[0_1px_3px_rgba(16,16,24,0.08)] select-none",
        className,
      )}
    />
  );
}

const buttonTone = {
  purple:
    "bg-[#2a0081] text-white shadow-[0_1px_3px_rgba(16,16,24,0.08)] focus-visible:ring-[#2a0081]/40",
  yellow:
    "bg-[#f5c700] text-[#2a0081] shadow-[0_1px_3px_rgba(16,16,24,0.08)] focus-visible:ring-white/60",
} as const;

const buttonClass =
  "inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full px-7 font-heading text-lg font-bold transition-transform duration-200 outline-none hover:-translate-y-0.5 focus-visible:ring-4";

// Primary call to action: starts the self-signup (R$ 5 first month by Pix).
export function QuoteButton({
  tone = "yellow",
  className,
}: {
  tone?: keyof typeof buttonTone;
  className?: string;
}) {
  return (
    <Link
      href="/comecar"
      className={cn(buttonClass, buttonTone[tone], className)}
    >
      Começar por R$ 5
    </Link>
  );
}

// Secondary: opens the owner's WhatsApp in a new tab.
export function TalkButton({
  tone = "purple",
  className,
}: {
  tone?: keyof typeof buttonTone;
  className?: string;
}) {
  return (
    <a
      href={QUOTE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(buttonClass, buttonTone[tone], className)}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
      </svg>
      Falar com a gente
    </a>
  );
}

// A small four-point sparkle.
export function Sparkle({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10Z" />
    </svg>
  );
}

// The soft colour blobs behind a hero (pink, lilac and yellow, blurred).
export function Mesh({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "landing-mesh pointer-events-none absolute hidden rounded-full opacity-80 blur-[40px]",
        className,
      )}
      style={{
        background:
          "radial-gradient(circle at 30% 30%, #efecff, transparent 55%), radial-gradient(circle at 70% 60%, #efecff, transparent 55%), radial-gradient(circle at 40% 80%, #f5f5f7, transparent 50%)",
      }}
    />
  );
}

// The irregular, torn top edge of a coloured block (the cookie notice). It
// sits just above the block, painted with the colour `className` sets.
export function TornEdge({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 1200 28"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute bottom-[calc(100%-1px)] left-0 h-5 w-full sm:h-7",
        className,
      )}
    >
      <path
        fill="currentColor"
        d="M0 28V12l38 6 44-13 41 11 37-8 52 12 36-14 47 10 40-12 42 13 39-9 48 11 41-13 45 12 38-7 50 10 36-12 44 13 40-9 46 11 43-14 39 12 47-8 42 10 38-12 46 13 40-9 47 8V28Z"
      />
    </svg>
  );
}

import Image from "next/image";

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
  return (
    <span className="rounded-[0.22em] bg-[#f5c700] box-decoration-clone px-[0.1em] text-[#2a0081]">
      {children}
    </span>
  );
}

// A small rounded label above a headline, with a purple dot.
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
        "inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-[#1d1530] shadow-[0_6px_22px_-10px_rgba(29,21,48,0.35)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full bg-[#2a0081]"
      />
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
}: {
  name: string;
  size: number;
  className?: string;
  delay?: number;
}) {
  return (
    <Image
      src={`/landing/3d/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      style={{ animationDelay: `${delay}s` }}
      className={cn(
        "landing-float pointer-events-none drop-shadow-[0_18px_22px_rgba(42,0,129,0.22)] select-none",
        className,
      )}
    />
  );
}

const buttonTone = {
  purple:
    "bg-[#2a0081] text-white shadow-[0_14px_30px_-12px_#2a0081] focus-visible:ring-[#2a0081]/40",
  yellow:
    "bg-[#f5c700] text-[#2a0081] shadow-[0_14px_30px_-12px_rgba(0,0,0,0.5)] focus-visible:ring-white/60",
} as const;

// "Quero um orçamento": opens the owner's WhatsApp in a new tab.
export function QuoteButton({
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
      className={cn(
        "inline-flex min-h-14 items-center justify-center gap-2.5 rounded-full px-7 font-heading text-lg font-bold transition-transform duration-200 outline-none hover:-translate-y-0.5 focus-visible:ring-4",
        buttonTone[tone],
        className,
      )}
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
      Quero um orçamento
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
        "landing-mesh pointer-events-none absolute rounded-full opacity-80 blur-[40px]",
        className,
      )}
      style={{
        background:
          "radial-gradient(circle at 30% 30%, #ffd3f0, transparent 55%), radial-gradient(circle at 70% 60%, #c9b8ff, transparent 55%), radial-gradient(circle at 40% 80%, #ffe58a, transparent 50%)",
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

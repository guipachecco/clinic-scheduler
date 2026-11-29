"use client";

import "@fontsource-variable/bricolage-grotesque/wdth.css";
import "./cookie-notice.css";

import { useAnimate, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

import { displayClass } from "../ui";

import {
  COOKIE_NOTICE_ACCEPTED,
  COOKIE_NOTICE_COOKIE,
  COOKIE_NOTICE_MAX_AGE,
} from "./cookie";

const linkClass =
  "font-bold text-[#2a0081] underline underline-offset-2 outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-[#2a0081]";

// Where the crumbs fly when the cookie is bitten: [x, y] in px.
const CRUMBS = [
  [-26, 40],
  [-8, 58],
  [10, 46],
  [24, 62],
  [-18, 70],
  [4, 78],
];

// Chocolate chips: [x, y, radius] on the 100×100 cookie.
const CHIPS = [
  [32, 34, 6],
  [58, 28, 5],
  [70, 52, 6.5],
  [40, 60, 7],
  [26, 50, 4],
  [56, 72, 5],
  [74, 32, 4],
];

// The cookie, drawn in SVG. Its bites are holes in a mask that start at
// scale 0; "Entendi" grows them one after the other.
function Cookie() {
  return (
    <svg viewBox="0 0 100 100" className="size-full overflow-visible">
      <defs>
        <radialGradient id="cn-dough" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#f3c27a" />
          <stop offset="0.6" stopColor="#dc9a4a" />
          <stop offset="1" stopColor="#b8732e" />
        </radialGradient>
        <mask id="cn-bites" maskUnits="userSpaceOnUse">
          <rect x="-20" y="-20" width="140" height="140" fill="#fff" />
          <circle className="cn-bite cn-bite-1" cx="88" cy="22" r="17" />
          <circle className="cn-bite cn-bite-1" cx="72" cy="10" r="11" />
          <circle className="cn-bite cn-bite-2" cx="96" cy="46" r="14" />
        </mask>
      </defs>
      <g mask="url(#cn-bites)">
        <circle cx="50" cy="50" r="44" fill="url(#cn-dough)" />
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke="#9a5d22"
          strokeOpacity="0.35"
          strokeWidth="2"
        />
        {CHIPS.map(([x, y, r]) => (
          <ellipse
            key={`${x}-${y}`}
            cx={x}
            cy={y}
            rx={r}
            ry={r * 0.8}
            fill="#4a2a12"
            transform={`rotate(${x} ${x} ${y})`}
          />
        ))}
        <ellipse
          cx="36"
          cy="26"
          rx="14"
          ry="6"
          fill="#fff"
          opacity="0.28"
          transform="rotate(-25 36 26)"
        />
      </g>
    </svg>
  );
}

// A white card floating at the bottom of the screen with a cookie that
// wobbles. "Entendi" saves the choice in a cookie, then the cookie is bitten
// twice, crumbs fall and the card drops away.
export function CookieNoticeBar() {
  // The server leaves the card out once the cookie exists, but going back
  // can restore a page rendered before "Entendi" from the router cache: in
  // the browser, check the cookie again (no hydration mismatch: a server
  // render only happens without the cookie).
  const [hidden, setHidden] = useState(
    () =>
      typeof document !== "undefined" &&
      document.cookie
        .split("; ")
        .includes(`${COOKIE_NOTICE_COOKIE}=${COOKIE_NOTICE_ACCEPTED}`),
  );
  const reduce = useReducedMotion();
  const [scope, animate] = useAnimate<HTMLElement>();
  // Height of the card plus its gap, kept as blank space at the end of the
  // page so its last links can scroll out from under the fixed card.
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const card = scope.current;
    if (hidden || !card) return;
    const observer = new ResizeObserver(() =>
      setHeight(card.getBoundingClientRect().height + 24),
    );
    observer.observe(card);
    return () => observer.disconnect();
  }, [hidden, scope]);

  async function accept() {
    document.cookie = `${COOKIE_NOTICE_COOKIE}=${COOKIE_NOTICE_ACCEPTED}; path=/; max-age=${COOKIE_NOTICE_MAX_AGE}; samesite=lax`;
    if (reduce || !scope.current) {
      setHidden(true);
      return;
    }
    scope.current.classList.add("cn-eating");
    await animate(
      ".cn-bite-1",
      { scale: [0, 1] },
      { duration: 0.18, ease: "easeOut" },
    );
    await Promise.all([
      animate(
        ".cn-bite-2",
        { scale: [0, 1] },
        { duration: 0.18, delay: 0.12, ease: "easeOut" },
      ),
      ...CRUMBS.map(([x, y], index) =>
        animate(
          `.cn-crumb-${index}`,
          { x: [0, x], y: [0, y], opacity: [1, 0], rotate: [0, x * 6] },
          { duration: 0.7, delay: 0.04 * index, ease: "easeIn" },
        ),
      ),
    ]);
    await animate(
      scope.current,
      { y: [0, -8, 160], opacity: [1, 1, 0] },
      { duration: 0.55, ease: [0.5, 0, 0.75, 0] },
    );
    setHidden(true);
  }

  if (hidden) return null;

  return (
    <>
      <div aria-hidden="true" className="shrink-0" style={{ height }} />
      <section
        ref={scope}
        aria-label="Aviso de cookies"
        className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 sm:right-auto sm:left-5 sm:w-[25rem]"
      >
        <div className="cn-card relative flex gap-4 rounded-[1.5rem] bg-white p-4 pr-5 text-[#1d1530] shadow-[0_24px_60px_-20px_rgba(20,3,58,0.45)] ring-1 ring-[#2a0081]/10">
          <div aria-hidden="true" className="relative size-16 shrink-0">
            <div className="cn-wobble size-full">
              <Cookie />
            </div>
            {CRUMBS.map((_, index) => (
              <span
                key={index}
                className={cn(
                  "absolute top-3 right-1 size-1.5 rounded-[2px] bg-[#b8732e] opacity-0",
                  `cn-crumb-${index}`,
                )}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] leading-snug">
              <strong
                className={cn(
                  displayClass,
                  "mb-1 block text-[1.35rem] text-[#2a0081]",
                )}
              >
                Só cookies do bem
              </strong>
              Usamos apenas o necessário: manter você conectada e lembrar o tema
              claro ou escuro. Nada de rastrear.{" "}
              <Link href="/privacidade" className={linkClass}>
                Privacidade
              </Link>
              {" · "}
              <Link href="/termos" className={linkClass}>
                Termos
              </Link>
            </p>
            <button
              type="button"
              onClick={accept}
              className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#2a0081] px-6 font-heading text-base font-bold text-white shadow-[0_10px_24px_-12px_#2a0081] transition-transform duration-150 outline-none hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[#2a0081]/40 active:scale-95"
            >
              Entendi
              <span aria-hidden="true" className="text-[#f5c700]">
                ✦
              </span>
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

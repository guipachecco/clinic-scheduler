"use client";

import Image from "next/image";
import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { Sticker } from "./ui";

type Shot = { src: string; alt: string };

export type InsideTab = {
  id: string;
  label: string;
  caption: string;
  desktop?: Shot;
  phone?: Shot;
};

// The desktop screenshots are 1280x800 and the phone ones 780x1688 (2x of a
// 390x844 screen).
const DESKTOP_SIZE = { width: 1280, height: 800 };
const PHONE_SIZE = { width: 780, height: 1688 };

// Tabbed gallery following the WAI-ARIA tabs pattern: arrows move between the
// tabs (wrapping), Home and End jump to the ends, and focus follows the
// selection. Every panel is in the server HTML, so without JavaScript the
// first tab shows.
export function InsideTabs({ tabs }: { tabs: InsideTab[] }) {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function select(index: number) {
    setActive(index);
    buttons.current[index]?.focus();
  }

  function targetFor(key: string, index: number) {
    const last = tabs.length - 1;
    if (key === "ArrowRight") return index === last ? 0 : index + 1;
    if (key === "ArrowLeft") return index === 0 ? last : index - 1;
    if (key === "Home") return 0;
    if (key === "End") return last;
    return null;
  }

  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const target = targetFor(event.key, index);
    if (target === null) return;
    event.preventDefault();
    select(target);
  }

  return (
    <div className="mt-8">
      <div
        role="tablist"
        aria-label="Telas do sistema"
        className="flex flex-wrap gap-3"
      >
        {tabs.map((tab, index) => {
          const selected = index === active;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`inside-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`inside-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "min-h-11 rounded-full px-5 font-heading text-base font-bold transition-colors duration-150 outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/40",
                selected
                  ? "bg-[#2a0081] text-white shadow-[0_10px_24px_-12px_#2a0081]"
                  : "bg-white text-[#1d1530] shadow-[0_6px_18px_-10px_rgba(29,21,48,0.35)] hover:bg-[#f7f5f8]",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`inside-panel-${tab.id}`}
          aria-labelledby={`inside-tab-${tab.id}`}
          hidden={index !== active}
          tabIndex={0}
          className="mt-10 outline-none focus-visible:ring-4 focus-visible:ring-[#2a0081]/40"
        >
          <div className="flex flex-wrap items-end justify-center gap-8 lg:gap-10">
            {tab.desktop ? (
              <div className="w-full min-w-0 overflow-hidden rounded-[20px] bg-white shadow-[0_40px_80px_-40px_rgba(20,3,58,0.55)] md:flex-1">
                <div className="flex h-7 items-center gap-1.5 bg-[#f3eff8] pl-3">
                  {[0, 1, 2].map((dot) => (
                    <i
                      key={dot}
                      aria-hidden="true"
                      className="size-2.5 rounded-full bg-[#1d1530]/20"
                    />
                  ))}
                </div>
                <Image
                  src={tab.desktop.src}
                  alt={tab.desktop.alt}
                  {...DESKTOP_SIZE}
                  sizes={
                    tab.phone
                      ? "(min-width: 1152px) 860px, (min-width: 768px) calc(100vw - 280px), 100vw"
                      : "(min-width: 1152px) 1104px, 100vw"
                  }
                  className="block h-auto w-full"
                />
              </div>
            ) : null}
            {tab.phone ? (
              <div
                className={cn(
                  "w-44 shrink-0 rotate-3 overflow-hidden rounded-[30px] border-[6px] border-[#14033a] bg-white shadow-[0_40px_70px_-30px_rgba(20,3,58,0.6)]",
                  tab.desktop ? "sm:w-52" : "sm:w-60",
                )}
              >
                <Image
                  src={tab.phone.src}
                  alt={tab.phone.alt}
                  {...PHONE_SIZE}
                  sizes="(min-width: 640px) 240px, 176px"
                  className="block h-auto w-full"
                />
              </div>
            ) : null}
          </div>
          <div className="mt-8 flex justify-center">
            <Sticker>{tab.caption}</Sticker>
          </div>
        </div>
      ))}
    </div>
  );
}

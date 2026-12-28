"use client";

import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { ThemedShot } from "./themed-shot";
import { Sticker } from "./ui";

type Shot = { name: string; alt: string };

export type InsideTab = {
  id: string;
  label: string;
  caption: string;
  desktop?: Shot;
  phone?: Shot;
};

// The desktop screenshots are 2560x1600 and the phone ones 780x1688 (both 2x).
const DESKTOP_SIZE = { width: 2560, height: 1600 };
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
                "min-h-11 rounded-full px-5 font-heading text-base font-bold transition-colors duration-150 outline-none focus-visible:ring-4 focus-visible:ring-white/60",
                selected
                  ? "bg-[#f5c700] text-[#2a0081]"
                  : "bg-white/14 text-white hover:bg-white/22",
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
          className="mt-10 outline-none focus-visible:ring-4 focus-visible:ring-white/60"
        >
          <div className="flex flex-wrap items-end justify-center gap-8 lg:gap-10">
            {tab.desktop ? (
              <div className="relative w-full min-w-0 md:flex-1">
                <div className="relative overflow-hidden rounded-[20px] bg-white shadow-[0_30px_70px_#2a008133]">
                  <div className="flex h-7 items-center gap-1.5 bg-[#f5f5f7] pl-3 dark:bg-[#2f2360]">
                    {[0, 1, 2].map((dot) => (
                      <i
                        key={dot}
                        aria-hidden="true"
                        className="size-2.5 rounded-full bg-[#16151c]/20 dark:bg-white/30"
                      />
                    ))}
                  </div>
                  <ThemedShot
                    name={tab.desktop.name}
                    alt={tab.desktop.alt}
                    {...DESKTOP_SIZE}
                    sizes={
                      tab.phone
                        ? "(min-width: 1152px) 860px, (min-width: 768px) calc(100vw - 280px), 100vw"
                        : "(min-width: 1152px) 1104px, 100vw"
                    }
                  />
                </div>
              </div>
            ) : null}
            {tab.phone ? (
              <div
                className={cn(
                  "w-44 shrink-0 rotate-0 overflow-hidden rounded-[30px] border-[6px] border-[#3a2f63] bg-white",
                  tab.desktop ? "sm:w-52" : "sm:w-60",
                )}
              >
                <ThemedShot
                  name={tab.phone.name}
                  alt={tab.phone.alt}
                  {...PHONE_SIZE}
                  sizes="(min-width: 640px) 240px, 176px"
                />
              </div>
            ) : null}
          </div>
          <div className="mt-8 flex justify-center">
            <Sticker className="text-center text-base tracking-normal text-[#f5c700] normal-case dark:text-[#f5c700]">
              {tab.caption}
            </Sticker>
          </div>
        </div>
      ))}
    </div>
  );
}

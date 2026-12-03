"use client";

import { useSyncExternalStore } from "react";

// Chrome/Edge event (not in TypeScript's DOM types).
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> };

// Chrome fires the event once per document, often on the login page, before
// the panel mounts: it is kept here across client navigations.
let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function save(event: InstallPromptEvent | null) {
  saved = event;
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    save(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => save(null));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInstallPrompt() {
  return useSyncExternalStore(
    subscribe,
    () => saved,
    () => null,
  );
}

export async function showInstallPrompt() {
  const event = saved;
  // The event can be used only once.
  save(null);
  await event?.prompt();
}

// In the root layout only to load this module on every page.
export function InstallPromptListener() {
  return null;
}

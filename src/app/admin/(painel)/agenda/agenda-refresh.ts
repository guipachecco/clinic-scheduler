"use client";

import { createContext, useContext } from "react";

type AgendaContext = {
  // Reloads the calendar's events after a status change.
  refresh: () => void;
  // Opens an appointment in the side panel; absent outside the agenda.
  open?: (id: string) => void;
};

// Lets the requests above the calendar talk to it. The calendar provides it;
// outside it, this does nothing.
export const AgendaContext = createContext<AgendaContext>({
  refresh: () => {},
});

export function useAgenda() {
  return useContext(AgendaContext);
}

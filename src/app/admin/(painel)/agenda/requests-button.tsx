"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { AgendaContext, useAgenda } from "./agenda-refresh";
import { RequestedList, type RequestedListItem } from "./requested-list";

// "2 pedidos" above the calendar, only while something waits for an answer.
// It stays after the last one until closed, so its message is still read.
export function RequestsButton({ items }: { items: RequestedListItem[] }) {
  const agenda = useAgenda();
  const [open, setOpen] = useState(false);
  if (items.length === 0 && !open) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          className="border border-status-requested-border bg-status-requested px-4 font-bold text-status-requested-foreground hover:bg-status-requested/80"
        >
          {items.length} {items.length === 1 ? "pedido" : "pedidos"}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        role="dialog"
        aria-labelledby="agenda-requested"
        className="grid max-h-[min(32rem,var(--radix-popover-content-available-height))] w-[min(22rem,calc(100vw-2rem))] gap-3.5 overflow-y-auto rounded-2xl p-4"
      >
        <h2
          id="agenda-requested"
          className="text-[17px] leading-tight font-bold"
        >
          Aguardando confirmação
        </h2>
        <AgendaContext
          value={{
            refresh: agenda.refresh,
            open: (id) => {
              setOpen(false);
              agenda.open?.(id);
            },
          }}
        >
          <RequestedList items={items} />
        </AgendaContext>
      </PopoverContent>
    </Popover>
  );
}

import { cn } from "@/lib/utils";
import {
  TICKET_STATUS_LABEL,
  type TicketStatus,
} from "@/modules/support/tickets";

// A ticket's state, the same in the clinic's "Chamados" and root's "Suporte".
export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
        status === "open" && "bg-highlight text-highlight-foreground",
        status === "doing" && "bg-primary text-primary-foreground",
        status === "done" && "bg-[#ddf5e8] text-[#13774a]",
      )}
    >
      {TICKET_STATUS_LABEL[status]}
    </span>
  );
}

import { Skeleton } from "@/components/ui/skeleton";

// Shown inside the panel layout while any panel page loads, instead of a
// blank area: a title, a row of cards and the main block.
export default function PanelLoading() {
  return (
    <div role="status" aria-label="Carregando" className="grid gap-5">
      <div className="grid gap-2">
        <Skeleton className="h-9 w-48 bg-muted" />
        <Skeleton className="h-4 w-64 bg-muted" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <Skeleton key={card} className="h-24 rounded-2xl bg-muted" />
        ))}
      </div>
      <Skeleton className="h-[420px] rounded-2xl bg-muted" />
    </div>
  );
}

import { DateTime } from "luxon";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { cn } from "@/lib/utils";
import { requireRoot } from "@/modules/auth/session";
import { listAnnouncements } from "@/modules/platform/announcements";

import {
  AnnouncementForm,
  DeleteAnnouncementButton,
} from "./announcement-forms";

export const metadata: Metadata = { title: "Avisos para as clínicas" };

const ZONE = "America/Sao_Paulo";
const br = (day: string) =>
  `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

// Root only: write a notice that shows at the top of every clinic's panel
// (a new feature, a maintenance window) and take old ones down.
export default async function AnnouncementsPage() {
  await requireRoot();
  const today = DateTime.now().setZone(ZONE).toISODate()!;
  const rows = await listAnnouncements();

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Avisos"
        eyebrow="Aparecem no topo do painel de todas as clínicas"
      />
      <SectionCard id="novo-aviso" title="Novo aviso" icon="megaphone">
        <AnnouncementForm />
      </SectionCard>
      <SectionCard id="avisos-publicados" title="Publicados" icon="list">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum aviso ainda.</p>
        ) : (
          <ul className="grid gap-2">
            {rows.map((row) => {
              const showing = !row.endsOn || row.endsOn >= today;
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-start gap-3 rounded-xl border p-3"
                >
                  <span
                    className={cn(
                      "mt-0.5 inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                      row.tone === "warning"
                        ? "bg-highlight text-highlight-foreground"
                        : "bg-primary text-primary-foreground",
                    )}
                  >
                    {row.tone === "warning" ? "Atenção" : "Novidade"}
                  </span>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <p className="font-semibold break-words">{row.title}</p>
                    <p className="text-sm break-words text-muted-foreground">
                      {row.body}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {showing
                        ? row.endsOn
                          ? `No ar até ${br(row.endsOn)}`
                          : "No ar, sem data para sair"
                        : `Saiu do ar em ${br(row.endsOn!)}`}
                    </p>
                  </div>
                  <DeleteAnnouncementButton id={row.id} />
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

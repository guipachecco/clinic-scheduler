import { DateTime } from "luxon";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { requireRoot } from "@/modules/auth/session";
import { listRootActions } from "@/modules/platform/root-audit";

export const metadata: Metadata = { title: "Registro do root" };

const ZONE = "America/Sao_Paulo";

// What each logged action means, in plain words. Unknown ones show as is.
const ACTION_LABEL: Record<string, string> = {
  "clinic.created": "Cadastrou uma clínica",
  "clinic.updated": "Alterou uma clínica",
  "clinic.opened": "Entrou no painel de uma clínica",
  "admin.password_reset": "Trocou a senha de uma conta",
  "admin.two_factor_reset": "Zerou a verificação em duas etapas",
  "ledger.added": "Lançou no Financeiro",
  "ledger.paid": "Marcou um lançamento como pago",
  "ledger.unpaid": "Desfez um pagamento",
  "ledger.deleted": "Excluiu um lançamento",
  "announcement.added": "Publicou um aviso",
  "announcement.deleted": "Tirou um aviso",
  "ticket.answered": "Respondeu um chamado",
};

function detail(changes: Record<string, unknown> | null): string | null {
  if (!changes) return null;
  const name = changes.clinicName ?? changes.title ?? changes.description;
  return typeof name === "string" ? name : null;
}

// Root only: the last 200 things done with a root account, newest first. If
// someone else ever uses the account, it shows here.
export default async function RootLogPage() {
  await requireRoot();
  const rows = await listRootActions(200);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Registro"
        eyebrow="O que foi feito com contas de root, do mais novo ao mais antigo"
      />
      {rows.length === 0 ? (
        <p className="rounded-[1.5rem] border bg-card p-5 text-sm text-muted-foreground">
          Nada registrado ainda.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[1.5rem] border bg-card p-2">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-semibold">Quando</th>
                <th className="px-3 py-2 font-semibold">Quem</th>
                <th className="px-3 py-2 font-semibold">O quê</th>
                <th className="px-3 py-2 font-semibold">Clínica / item</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                    {DateTime.fromJSDate(row.createdAt)
                      .setZone(ZONE)
                      .toFormat("dd/MM/yyyy HH:mm")}
                  </td>
                  <td className="px-3 py-2.5">{row.actorName}</td>
                  <td className="px-3 py-2.5 font-semibold">
                    {ACTION_LABEL[row.action] ?? row.action}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {row.clinicName ?? detail(row.changes) ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

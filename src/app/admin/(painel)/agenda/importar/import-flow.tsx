"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import type { ReviewRow as Row } from "@/modules/agenda-import/review";
import type { ImportResult } from "@/modules/agenda-import/run";
import { checkLink } from "@/modules/agenda-import/link";

import {
  readFileAction,
  readLinkAction,
  recheckAction,
  type ReadResult,
} from "./actions";
import { BringStep, type ReadFailure } from "./bring-step";
import { DoneStep, type CalendarGrid } from "./done-step";
import { ReadingStep } from "./reading-step";
import { ReviewStep, type ReviewData } from "./review-step";

type Stage =
  | { step: "bring" }
  | { step: "review"; data: ReviewData }
  | {
      step: "done";
      data: ReviewData;
      result: Extract<ImportResult, { ok: true }>;
      rows: Row[];
      undoUntil: Date;
    };

const READ_ERROR = "Não foi possível ler sua agenda. Tente novamente.";

// The import screens in one place: Trazer → Lendo (while the read action
// runs) → Conferir → Pronto. Nothing is saved before "Importar".
export function ImportFlow({ grid }: { grid: CalendarGrid }) {
  const [stage, setStage] = useState<Stage>({ step: "bring" });
  const [failure, setFailure] = useState<ReadFailure | null>(null);
  const [reading, setReading] = useState<{
    from: string;
    count: number | null;
  }>({
    from: "",
    count: null,
  });
  const [fromICloud, setFromICloud] = useState(false);
  const [pending, startTransition] = useTransition();

  function read(
    source: "link" | "file",
    run: () => Promise<ReadResult>,
    info: { from: string; count: number | null },
  ) {
    setFailure(null);
    setReading(info);
    startTransition(async () => {
      const result = await run().catch((): ReadResult => ({
        ok: false,
        formError: READ_ERROR,
      }));
      startTransition(() => {
        if (result.ok) {
          setStage({ step: "review", data: result });
          window.scrollTo(0, 0);
        } else if ("reason" in result) {
          setFailure({ reason: result.reason, source });
        } else setFailure(result);
      });
    });
  }

  if (stage.step === "review") {
    return (
      <ReviewStep
        // A retry of failed rows starts a fresh review.
        key={stage.data.rows.map((r) => r.uid).join()}
        data={stage.data}
        onDone={(result, rows, undoUntil) => {
          setStage({ step: "done", data: stage.data, result, rows, undoUntil });
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (stage.step === "done") {
    const { data } = stage;
    return (
      <DoneStep
        result={stage.result}
        rows={stage.rows}
        undoUntil={stage.undoUntil}
        grid={grid}
        fromICloud={fromICloud}
        onRetry={(failed) =>
          startTransition(async () => {
            const result = await recheckAction(
              failed.map((r) => ({ ...r, checked: true })),
              data.professionalId,
            ).catch(() => null);
            startTransition(() => {
              if (!result?.ok) {
                toast.error(
                  result?.formError ??
                    "Não foi possível conferir esses horários. Tente novamente.",
                );
              } else {
                setStage({
                  step: "review",
                  data: {
                    ...data,
                    rows: result.rows,
                    total: result.rows.length,
                    truncated: false,
                  },
                });
              }
            });
          })
        }
      />
    );
  }

  return (
    <>
      {pending ? (
        <ReadingStep from={reading.from} count={reading.count} />
      ) : null}
      {/* Kept mounted while reading, so a failed read keeps what she typed. */}
      <div hidden={pending}>
        <BringStep
          busy={pending}
          failure={failure}
          onEdit={() => setFailure(null)}
          onReadLink={(link) => {
            const checked = checkLink(link);
            const source = checked.ok ? checked.source : "other";
            setFromICloud(source === "icloud");
            read("link", () => readLinkAction(link), {
              from:
                source === "icloud"
                  ? "Agenda baixada do iCloud"
                  : source === "google"
                    ? "Agenda baixada do Google"
                    : "Agenda baixada",
              count: null,
            });
          }}
          onReadFile={async (file) => {
            setFromICloud(false);
            // Counted here for the reading screen; the server reads it again.
            const count =
              (await file.text()).match(/BEGIN:VEVENT/gi)?.length ?? 0;
            const form = new FormData();
            form.set("file", file);
            read("file", () => readFileAction(form), {
              from: "Arquivo recebido",
              count,
            });
          }}
        />
      </div>
    </>
  );
}

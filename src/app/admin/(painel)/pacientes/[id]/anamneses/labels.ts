import type { AnamnesisStatus } from "@/modules/anamnesis/anamnesis";

export const STATUS_LABELS: Record<AnamnesisStatus, string> = {
  in_progress: "Em andamento",
  awaiting_patient: "Aguardando paciente",
  to_review: "Para revisar",
  completed: "Concluída",
};

import { getPatientAlerts } from "@/modules/anamnesis/anamnesis";
import { availableTemplates } from "@/modules/anamnesis/template";
import { requireAdmin } from "@/modules/auth/session";

import { formatDate } from "../format";

// What the patient answered that matters before the session. Renders nothing
// when there is nothing.
export async function HealthAlerts({ patientId }: { patientId: string }) {
  const { clinicId, clinic, user, isRoot } = await requireAdmin();
  if (availableTemplates(clinic).length === 0) return null;
  const alerts = await getPatientAlerts(clinicId, patientId, {
    userId: user.id,
    isRoot,
  });
  if (alerts.length === 0) return null;
  return (
    <div
      role="status"
      className="grid gap-2 rounded-2xl bg-highlight p-4 text-sm text-highlight-foreground"
    >
      <p className="font-bold">Paciente informou</p>
      <ul className="grid list-disc gap-1 pl-5">
        {alerts.map((alert) => (
          <li key={alert.text} className="break-words">
            {alert.text} ({formatDate(alert.takenOn)})
          </li>
        ))}
      </ul>
    </div>
  );
}

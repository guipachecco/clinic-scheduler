import type { Answers } from "./fields";
import type { AnamnesisTemplate } from "./template";

// What she answered that the professional must see before the session, as
// "question: answer", in the template's order. It repeats her answer and
// concludes nothing.
export function alertsOf(
  template: AnamnesisTemplate,
  answers: Answers,
): string[] {
  const alerts: string[] = [];
  for (const section of template.sections) {
    for (const question of section.questions) {
      if (question.type !== "single" && question.type !== "multi") continue;
      const value = answers[question.id];
      if (Array.isArray(value) !== (question.type === "multi")) continue;
      for (const option of question.options) {
        const chosen = Array.isArray(value)
          ? value.includes(option.value)
          : value === option.value;
        if (option.alert && chosen) {
          alerts.push(`${question.label}: ${option.label}`);
        }
      }
    }
  }
  return alerts;
}

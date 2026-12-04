"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LONG_MAX, TEXT_MAX } from "@/modules/anamnesis/fields";
import type { Question } from "@/modules/anamnesis/template";

// A question of an anamnesis, in the panel's form and in the patient's page.

// An option drawn as a pill. The real checkbox or radio covers the pill,
// transparent, so it keeps its label, keyboard and screen reader behavior.
function OptionPill({
  id,
  type,
  name,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  type: "checkbox" | "radio";
  name?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full border bg-muted/40 px-4 text-sm leading-snug break-words has-checked:border-highlight has-checked:bg-highlight has-checked:font-semibold has-checked:text-highlight-foreground has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
    >
      <input
        id={id}
        type={type}
        name={name}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-full opacity-0 disabled:cursor-default"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function QuestionField({
  question,
  value,
  onChange,
  readOnly = false,
}: {
  question: Question;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
  readOnly?: boolean;
}) {
  const fieldId = `q-${question.id}`;
  const helpId = question.help ? `${fieldId}-help` : undefined;
  const help = question.help ? (
    <p id={helpId} className="text-sm text-muted-foreground">
      {question.help}
    </p>
  ) : null;

  if (question.type === "multi" || question.type === "single") {
    const selected =
      question.type === "multi"
        ? Array.isArray(value)
          ? value
          : []
        : typeof value === "string" && value
          ? [value]
          : [];
    return (
      <fieldset className="grid min-w-0 gap-2" aria-describedby={helpId}>
        <legend className="mb-2 text-sm leading-snug font-medium break-words">
          {question.label}
        </legend>
        {help}
        <div className="flex flex-wrap gap-2">
          {question.options.map((option) => (
            <OptionPill
              key={option.value}
              id={`${fieldId}-${option.value}`}
              type={question.type === "multi" ? "checkbox" : "radio"}
              name={question.type === "single" ? fieldId : undefined}
              label={option.label}
              disabled={readOnly}
              checked={selected.includes(option.value)}
              onChange={(checked) =>
                question.type === "multi"
                  ? onChange(
                      checked
                        ? [...selected, option.value]
                        : selected.filter((v) => v !== option.value),
                    )
                  : onChange(option.value)
              }
            />
          ))}
          {question.type === "single" && selected.length > 0 && !readOnly ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-muted-foreground"
              onClick={() => onChange("")}
            >
              Limpar
            </Button>
          ) : null}
        </div>
      </fieldset>
    );
  }

  const text = typeof value === "string" ? value : "";
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={fieldId} className="leading-snug break-words">
        {question.label}
      </Label>
      {help}
      {question.type === "long" ? (
        <Textarea
          id={fieldId}
          value={text}
          readOnly={readOnly}
          maxLength={LONG_MAX}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={fieldId}
          value={text}
          readOnly={readOnly}
          maxLength={TEXT_MAX}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

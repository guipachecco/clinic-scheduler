"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type TemplateChoice = { id: string; title: string };

// With one template it acts at once; with more, it asks which.
export function TemplateButton({
  label,
  templates,
  disabled,
  onChoose,
}: {
  label: string;
  templates: TemplateChoice[];
  disabled: boolean;
  onChoose: (templateId: string) => void;
}) {
  if (templates.length === 1) {
    return (
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => onChoose(templates[0]!.id)}
      >
        {label}
      </Button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {templates.map((template) => (
          <DropdownMenuItem
            key={template.id}
            className="min-h-11"
            onSelect={() => onChoose(template.id)}
          >
            {template.title}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

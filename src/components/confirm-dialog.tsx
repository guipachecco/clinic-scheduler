"use client";

import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Replacements for window.confirm and window.prompt drawn in the panel's own
// style. Each call mounts one dialog and resolves when it closes, so a call
// site changes from `window.confirm(text)` to `await askConfirm({ ... })`.

type Common = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // A red confirm button, for deleting or undoing money.
  destructive?: boolean;
};

function mount<T>(render: (done: (value: T) => void) => ReactNode): Promise<T> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return new Promise<T>((resolve) => {
    let settled = false;
    const done = (value: T) => {
      if (settled) return;
      settled = true;
      resolve(value);
      // After the close event finishes, so Radix can return focus first.
      setTimeout(() => {
        root.unmount();
        host.remove();
      }, 0);
    };
    root.render(render(done));
  });
}

function Shell({
  options,
  onClose,
  children,
  onConfirm,
  confirmDisabled = false,
}: {
  options: Common;
  onClose: () => void;
  children?: ReactNode;
  onConfirm: () => void;
  confirmDisabled?: boolean;
}) {
  return (
    <AlertDialog
      defaultOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent className="bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-heading text-xl font-extrabold">
            {options.title}
          </AlertDialogTitle>
          {options.description ? (
            <AlertDialogDescription>
              {options.description}
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>
            {options.cancelLabel ?? "Voltar"}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={options.destructive ? "destructive" : "default"}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {options.confirmLabel ?? "Confirmar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// true when confirmed; false when cancelled, closed or Esc.
export function askConfirm(options: Common): Promise<boolean> {
  return mount<boolean>((done) => (
    <Shell
      options={options}
      onClose={() => done(false)}
      onConfirm={() => done(true)}
    />
  ));
}

function TextDialog({
  options,
  done,
}: {
  options: Common & { label: string };
  done: (value: string | null) => void;
}) {
  const [text, setText] = useState("");
  const value = text.trim();
  return (
    <Shell
      options={options}
      onClose={() => done(null)}
      onConfirm={() => done(value)}
      confirmDisabled={value === ""}
    >
      <div className="grid gap-2">
        <Label htmlFor="confirm-dialog-text">{options.label}</Label>
        <Input
          id="confirm-dialog-text"
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && value) done(value);
          }}
        />
      </div>
    </Shell>
  );
}

// The typed text (never empty) when confirmed; null when cancelled.
export function askText(
  options: Common & { label: string },
): Promise<string | null> {
  return mount<string | null>((done) => (
    <TextDialog options={options} done={done} />
  ));
}

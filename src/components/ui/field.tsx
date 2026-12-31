"use client";

import { type ComponentProps, useId, useState } from "react";
import { text } from "@/lib/i18n";
import { Icon } from "./icon";

type FieldProps = Omit<ComponentProps<"input">, "id"> & { label: string; hint?: string; error?: string };

/** A labelled input. The error replaces the hint, and screen readers hear whichever is shown. */
export function Field({ label, hint, error, type, className = "", ...input }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const note = error ?? hint;
  return (
    <div>
      <div className={`flex min-h-16 items-center rounded-input border bg-surface pl-[18px] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-chart-1 ${error ? "border-out" : "border-line"} ${isPassword ? "pr-1.5" : "pr-[18px]"}`}>
        <div className="min-w-0 flex-1 py-2">
          <label htmlFor={id} className="block text-sm text-muted">{label}</label>
          <input {...input} id={id} type={isPassword && shown ? "text" : type} aria-invalid={error ? true : undefined}
            aria-describedby={note ? `${id}-note` : undefined} className={`w-full bg-transparent text-base font-medium text-text outline-none ${className}`} />
        </div>
        {isPassword && (
          <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? text.hidePassword : text.showPassword} aria-pressed={shown}
            className="grid size-11 place-items-center rounded-full text-soft">
            <Icon name={shown ? "eyeOff" : "eye"} />
          </button>
        )}
      </div>
      {note && <p id={`${id}-note`} className={`mt-1.5 px-1 text-sm ${error ? "text-out" : "text-muted"}`}>{note}</p>}
    </div>
  );
}

/** The outcome of a form, announced as soon as it appears. */
export function FormMessage({ message, good = false }: { message?: string; good?: boolean }) {
  if (!message) return null;
  return (
    <p role={good ? "status" : "alert"} className={`rounded-input px-[18px] py-3 text-sm font-medium text-ink ${good ? "bg-in" : "bg-out"}`}>
      {message}
    </p>
  );
}

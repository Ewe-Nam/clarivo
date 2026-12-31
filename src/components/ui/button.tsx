"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { text } from "@/lib/i18n";

const BASE = "inline-flex w-full items-center justify-center gap-2 rounded-full px-6 text-center font-bold transition-opacity active:opacity-80 disabled:opacity-60";
const LOOK = {
  primary: `${BASE} min-h-14 bg-text text-ink`,
  lemon: `${BASE} min-h-14 bg-lemon text-ink`,
  danger: `${BASE} min-h-14 bg-out text-ink`,
  plain: `${BASE} min-h-11 font-semibold text-text`,
} as const;
type Look = { look?: keyof typeof LOOK };

export const ButtonLink = ({ look = "primary", className = "", ...props }: ComponentProps<typeof Link> & Look) => (
  <Link {...props} className={`${LOOK[look]} ${className}`} />
);

/** Submits the form it sits in, and cannot be pressed twice while the form is being sent. */
export function SubmitButton({ look = "primary", children, className = "", ...props }: ComponentProps<"button"> & Look) {
  const { pending } = useFormStatus();
  return (
    <button {...props} type="submit" disabled={pending} className={`${LOOK[look]} ${className}`}>
      {pending ? text.working : children}
    </button>
  );
}

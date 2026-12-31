"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { text } from "@/lib/i18n";
import { finishSecondStep, startSecondStep, stopSecondStep } from "../actions";
import { CodeField } from "./forms";

const t = text.security;
const CARD = "rounded-card bg-surface p-[18px]";

export const SecondStep = ({ on }: { on: boolean }) => (on ? <TurnOff /> : <TurnOn />);

function TurnOn() {
  const [setup, start] = useActionState(startSecondStep, null);
  const [state, finish] = useActionState(finishSecondStep, null);
  if (!setup?.ok) {
    return (
      <form action={start} className="grid gap-4">
        <div className={`${CARD} grid gap-2`}><p>{t.offLead}</p><p className="text-sm text-muted">{t.need}</p></div>
        <FormMessage message={setup?.message} />
        <SubmitButton>{t.start}</SubmitButton>
      </form>
    );
  }
  const { factorId, qr, key } = setup.data;
  return (
    <form action={finish} noValidate className="grid gap-4">
      <div className={`${CARD} grid justify-items-center gap-3 text-center`}>
        <h2 className="font-semibold">{t.scan}</h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small inline picture; there is nothing to optimise */}
        <img src={qr} alt={t.qrAlt} width={208} height={208} className="size-52 rounded-xl bg-text p-2" />
        <p className="text-sm text-soft">{t.or}</p>
        <code className="rounded-xl bg-canvas px-3 py-2 font-sans text-base font-semibold break-all select-all">{key}</code>
        <p className="text-sm text-soft">{t.keep}</p>
      </div>
      <FormMessage message={state && !state.ok ? state.message : undefined} />
      <input type="hidden" name="factorId" value={factorId} />
      <CodeField error={state && !state.ok ? state.fields?.code : undefined} />
      <SubmitButton>{t.finish}</SubmitButton>
    </form>
  );
}

function TurnOff() {
  const [state, stop] = useActionState(stopSecondStep, null);
  return (
    <form action={stop} noValidate className="grid gap-4">
      <div role="status" className={`${CARD} grid gap-1`}><h2 className="font-semibold text-in">{t.onTitle}</h2><p className="text-soft">{t.onLead}</p></div>
      <p className="text-sm text-soft">{t.offCode}</p>
      <FormMessage message={state && !state.ok ? state.message : undefined} />
      <CodeField error={state && !state.ok ? state.fields?.code : undefined} />
      <SubmitButton look="danger">{t.stop}</SubmitButton>
    </form>
  );
}

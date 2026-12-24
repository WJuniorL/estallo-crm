"use client";
import { BotaoOcupado } from "@/components/ui/botao-ocupado";
import { useActionState } from "react";
import { acceptInviteAction, type AcceptInviteResult } from "@/app/actions/team/acceptInvite";

export function AcceptInviteForm({ token, label, failureLabel, pendingLabel, planLimitLabel }: { token: string; label: string; failureLabel: string; pendingLabel: string; planLimitLabel: string }) {
  const [result, submit, pending] = useActionState<AcceptInviteResult | null, FormData>(
    async () => acceptInviteAction(token), null,
  );
  return <form action={submit} className="mt-4 space-y-3">
    {result && !result.ok && <p role="alert">{result.error === "limite_do_plano" ? planLimitLabel : failureLabel}</p>}
    <BotaoOcupado type="submit" disabled={pending} carregando={pending}
      className="rounded-md bg-primary dark:bg-accent-700 px-4 py-2 text-sm font-medium text-primary-foreground">
      {pending ? pendingLabel : label}
    </BotaoOcupado>
  </form>;
}

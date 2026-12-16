/**
 * GET /api/v1/automations/retornos (qualquer membro) — os retornos que a IA
 * agendou ("te chamo dia 30") e ainda não aconteceram: `cron_jobs` com
 * kind='at' + job_kind='followup_turn', pendentes. É a metade "retornos" do
 * Histórico de Automações; cancelar usa `promises/[id]/cancel`.
 * A organização vem do JWT (RLS filtra além do `.eq`).
 */
import { randomUUID } from "node:crypto";

import { ok, fail } from "@/lib/api/wrappers";
import { requireRole } from "@/lib/auth/require-role";
import { rotuloDoContato } from "@/lib/contacts/rotulo-do-contato";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

interface Contato {
  id: string;
  name: string | null;
  display_name: string | null;
  phone_number: string | null;
}

export async function GET(): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("viewer", { requestId, resource: "automation_retornos" });
  if (!authz.ok) return authz.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cron_jobs")
    .select("id, contact_id, next_run_at, payload, contacts:contact_id(id, name, display_name, phone_number)")
    .eq("organization_id", authz.org.orgId)
    .eq("kind", "at")
    .eq("job_kind", "followup_turn")
    .eq("enabled", true)
    .is("cancelled_at", null)
    .not("next_run_at", "is", null)
    .order("next_run_at", { ascending: true })
    .limit(100);
  if (error) return fail("internal_error", error.message, 500, { requestId });

  const retornos = (data ?? []).map((j) => {
    const c = Array.isArray(j.contacts) ? (j.contacts[0] as Contato | undefined) : (j.contacts as Contato | null);
    const payload = (j.payload ?? {}) as { reason?: string };
    return {
      id: j.id as string,
      contact_id: j.contact_id as string,
      contact_name: c ? rotuloDoContato(c) : "—",
      next_run_at: j.next_run_at as string,
      reason: payload.reason ?? null,
    };
  });
  return ok(retornos);
}

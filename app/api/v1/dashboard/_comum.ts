/**
 * O que as rotas do `/app/dashboard` têm em comum: papel, filtros, período e o
 * nome das pessoas. A conta é das funções `fn_dashboard_*` (migration 0746).
 *
 * Read-only ⇒ sem audit. A organização vem da sessão, nunca do query.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { orgTemAutomatico } from "@/lib/ai/agents/org-tem-automatico";
import { fail } from "@/lib/api/wrappers";
import { isServiceRoleConfigured } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import type { Role } from "@/lib/auth/types";
import { traduzir } from "@/lib/i18n/dicionario";
import { contarDias, janelasDoPeriodo, PERIODO_MAXIMO_DIAS } from "@/lib/metrics/dashboard";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClientDeRelatorio } from "@/lib/supabase/server";

const dia = z.iso.date();

export const filtrosSchema = z.object({
  de: dia,
  ate: dia,
  funil: z.string().uuid().optional(),
  /** `sem` = sem responsável. */
  responsavel: z.union([z.literal("sem"), z.string().uuid()]).optional(),
  /** Vazio é a origem não informada; ausente é todas. */
  origem: z.string().max(200).optional(),
  moeda: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  agente: z.string().uuid().optional(),
  canal: z.enum(["whatsapp", "instagram", "facebook"]).optional(),
  chave: z.string().max(300).optional(),
  busca: z.string().trim().min(1).max(100).optional(),
  limite: z.coerce.number().int().min(1).max(5000).default(500),
});

export async function abrirDashboard<S extends z.ZodObject<z.ZodRawShape>>(
  req: NextRequest,
  papel: Role,
  schema: S,
) {
  const requestId = randomUUID();
  const authz = await requireRole(papel, { requestId, resource: "metrics" });
  if (!authz.ok) return { ok: false as const, response: authz.response };
  const t = (texto: string) => traduzir(texto, authz.user.idioma);
  const recusa = (mensagem: string, details?: Record<string, unknown>) => ({
    ok: false as const,
    response: fail("validation_failed", mensagem, 422, { requestId, details }),
  });

  const lido = filtrosSchema
    .extend(schema.shape)
    .safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!lido.success) return recusa(t("Filtros inválidos."), lido.error.flatten().fieldErrors);
  const filtros = lido.data as z.infer<typeof filtrosSchema> & z.infer<S>;

  const supabase = await createClientDeRelatorio();
  const orgId = authz.org.orgId;
  const { data: fuso, error } = await supabase.rpc("fn_dashboard_fuso", { p_org: orgId });
  if (error) {
    return {
      ok: false as const,
      response: fail("internal_error", error.message, 500, { requestId }),
    };
  }

  const agora = new Date();
  const dias = contarDias(filtros.de, filtros.ate);
  const j = janelasDoPeriodo(filtros.de, filtros.ate, fuso, agora);
  if (dias < 1 || dias > PERIODO_MAXIMO_DIAS || j.from >= j.to || j.from > agora) {
    return recusa(t("Informe um intervalo válido de até 366 dias, sem datas futuras."));
  }

  return {
    ok: true as const,
    requestId,
    user: authz.user,
    supabase,
    orgId,
    filtros,
    agora: agora.toISOString(),
    periodo: { p_org: orgId, p_from: j.from.toISOString(), p_to: j.to.toISOString() },
    anterior: { p_prev_from: j.prevFrom.toISOString(), p_prev_to: j.prevTo.toISOString() },
    dono: {
      p_owner: filtros.responsavel === "sem" ? undefined : filtros.responsavel,
      p_sem_dono: filtros.responsavel === "sem",
    },
    erro: (mensagem: string) => fail("internal_error", mensagem, 500, { requestId }),
    /** Sem agente no ar, quem escreve já está na fila. Na dúvida, assume que há agente. */
    semAutomatico: async () => (await orgTemAutomatico(supabase, orgId)) === false,
  };
}

/** Nome das pessoas citadas. Sem service role (dev) degrada para `null`. */
export async function nomesDe(
  ids: readonly (string | null)[],
): Promise<Record<string, string | null>> {
  const unicos = [...new Set(ids.filter((id): id is string => id !== null))];
  if (!isServiceRoleConfigured() || unicos.length === 0) return {};
  const admin = createAdminClient();
  return Object.fromEntries(
    await Promise.all(
      unicos.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const u = data?.user;
        return [
          id,
          (u?.user_metadata?.full_name as string | undefined) ?? u?.email ?? null,
        ] as const;
      }),
    ),
  );
}

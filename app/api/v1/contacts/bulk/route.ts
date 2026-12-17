import { requireSupportWrite } from "@/lib/impersonate/support";
/**
 * POST /api/v1/contacts/bulk — ações em massa da tela de Contatos.
 *
 * O alvo é a lista de ids marcada ou o filtro atual (`lib/contacts/em-massa`).
 * Cada contato passa pelo MESMO handler do gesto individual: apagar é o
 * `deleteContactHandler` (com o 409 de vínculos e a auditoria dele), e tag é o
 * `patchContactHandler` (que emite o evento de tag que dispara automações).
 * `contar` só mede o alvo, para a tela dizer quantos antes de confirmar.
 */
import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";

import { ApiError } from "@/lib/api/types";
import { fail, ok } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth/require-role";
import { alvoSchema, contatosDoFiltro, TETO_EM_MASSA } from "@/lib/contacts/em-massa";
import { normalizarTags } from "@/lib/contacts/tag-normalizada";
import { createClient } from "@/lib/supabase/server";

import { deleteContactHandler, patchContactHandler } from "../_handler";

export const dynamic = "force-dynamic";

const corpoSchema = z
  .object({
    acao: z.enum(["contar", "apagar", "adicionar_tags", "remover_tags"]),
    alvo: alvoSchema,
    tags: z.array(z.string().min(1).max(60)).min(1).max(10).optional(),
  })
  .strict()
  .refine((c) => c.acao === "contar" || c.acao === "apagar" || (c.tags?.length ?? 0) > 0, {
    message: "Escolha pelo menos uma tag.",
    path: ["tags"],
  });

export async function POST(req: NextRequest): Promise<Response> {
  const requestId = randomUUID();
  const authz = await requireRole("agent", { requestId, resource: "contacts" });
  if (!authz.ok) return authz.response;

  let corpo: z.infer<typeof corpoSchema>;
  try {
    corpo = corpoSchema.parse(await req.json());
  } catch (err) {
    const detalhe = err instanceof z.ZodError ? err.issues[0]?.message : undefined;
    return fail("validation_error", detalhe ?? "Pedido inválido.", 422, { requestId });
  }
  if (corpo.acao === "apagar") {
    const recusa = await requireRole("agent", { requestId, resource: "contacts", acao: "excluir" });
    if (!recusa.ok) return recusa.response;
  }
  if (corpo.acao !== "contar") {
    const supportDenied = await requireSupportWrite();
    if (supportDenied) return supportDenied;
  }

  const supabase = await createClient();
  const ctx = {
    organization_id: authz.org.orgId,
    actor: { type: "user" as const, id: authz.user.id },
    requestId,
    idioma: authz.user.idioma,
  };

  // O alvo: ids marcados (o handler de cada um confere a organização) ou o filtro.
  let ids: string[];
  let truncado = false;
  if ("ids" in corpo.alvo) {
    ids = [...new Set(corpo.alvo.ids)];
  } else {
    const r = await contatosDoFiltro(supabase, ctx, corpo.alvo.filtro);
    ids = r.contatos.map((c) => c.id);
    truncado = r.truncado;
  }

  if (corpo.acao === "contar") return ok({ total: ids.length, truncado, teto: TETO_EM_MASSA }, { requestId });

  const resultado = { alvo: ids.length, feitos: 0, sem_mudanca: 0, bloqueados: 0, falhas: 0, truncado };

  if (corpo.acao === "apagar") {
    for (const id of ids) {
      try {
        await deleteContactHandler(supabase, ctx, id);
        resultado.feitos++;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) resultado.bloqueados++;
        else resultado.falhas++;
      }
    }
  } else {
    const tags = normalizarTags(corpo.tags ?? []);
    const atuais = new Map<string, string[]>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase
        .from("contacts")
        .select("id, tags")
        .eq("organization_id", ctx.organization_id)
        .in("id", ids.slice(i, i + 200));
      if (error) return fail("internal_error", error.message, 500, { requestId });
      for (const c of (data ?? []) as Array<{ id: string; tags: string[] | null }>) atuais.set(c.id, c.tags ?? []);
    }
    resultado.falhas += ids.length - atuais.size;
    for (const [id, antes] of atuais) {
      const novas =
        corpo.acao === "adicionar_tags"
          ? normalizarTags([...antes, ...tags])
          : antes.filter((t) => !tags.includes(t));
      if (novas.length === antes.length && novas.every((t, i) => t === antes[i])) {
        resultado.sem_mudanca++;
        continue;
      }
      try {
        await patchContactHandler(supabase, ctx, id, { tags: novas });
        resultado.feitos++;
      } catch {
        resultado.falhas++;
      }
    }
  }

  await audit({
    action: "contact.bulk_action",
    actorUserId: authz.user.id,
    organizationId: ctx.organization_id,
    resourceType: "contact",
    metadata: {
      acao: corpo.acao,
      por: "ids" in corpo.alvo ? "selecao" : "filtro",
      ...(corpo.tags ? { tags: corpo.tags } : {}),
      ...resultado,
    },
    requestId,
  });

  return ok(resultado, { requestId });
}

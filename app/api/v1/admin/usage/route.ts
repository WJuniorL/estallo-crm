import { type NextRequest } from "next/server";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/requirePlatformAdmin";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, fail } from "@/lib/api/wrappers";
import { audit } from "@/lib/audit";
import { numeroDoAmbiente } from "@/lib/otis/knobs";
import { CAMBIO_PADRAO, otisDaOrganizacao, type LinhaDoUso, type OtisDaOrganizacao } from "@/lib/otis/margem";
import { randomUUID } from "node:crypto";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const querySchema = z.object({
  range: z.enum(["7d", "30d", "90d"]).default("30d"),
  tenant_id: z.string().uuid().optional(),
});

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UsageTenantRow {
  organization_id: string;
  tenant_name: string;
  tenant_slug: string;
  messages_count: number;
  ai_invocations_count: number;
  ai_tokens_total: number;
  ai_cost_cents: number;
  conversations_count: number;
  /**
   * Nome do agente publicado nesta organização — o de maior prioridade, quando
   * há mais de um. `null` significa nenhum agente publicado, e é o sinal que o
   * operador procura na carteira: cliente cujo agente não está no ar.
   */
  agent_name: string | null;
  /** Otis Coins, custo e margem no período. `null` = a leitura falhou (não medido). */
  otis: OtisDaOrganizacao | null;
}

export interface DailyPoint {
  date: string;
  count: number;
}

export interface DailyCostPoint {
  date: string;
  cents: number;
}

export interface DailyTokensPoint {
  date: string;
  tokens: number;
}

export interface UsageSeries {
  messages: DailyPoint[];
  ai_cost: DailyCostPoint[];
  ai_tokens: DailyTokensPoint[];
}

export interface UsageData {
  range: "7d" | "30d" | "90d";
  tenants: UsageTenantRow[];
  series: UsageSeries;
  /** Premissa de câmbio (`OTIS_CAMBIO_USD_BRL`) usada na margem. */
  cambio_usd_brl: number;
}

/** Um recorte de `fn_admin_uso`. */
interface Soma {
  mensagens: number;
  conversas: number;
  invocacoes: number;
  tokens: number;
  custo_cents: number;
}

// ---------------------------------------------------------------------------
// GET /api/v1/admin/usage
// ---------------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const requestId = randomUUID();

  let adminCtx: Awaited<ReturnType<typeof requirePlatformAdmin>>;
  try {
    adminCtx = await requirePlatformAdmin();
  } catch {
    return fail("forbidden", "Platform admin required", 403, { requestId });
  }

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) {
    return fail("validation_error", "Invalid query params", 400, {
      requestId,
      details: parsed.error.flatten(),
    });
  }

  const { range, tenant_id } = parsed.data;
  const rangeMap: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };
  const days = rangeMap[range] ?? 30;

  const admin = createAdminClient();

  // -------------------------------------------------------------------------
  // Per-tenant aggregates
  // -------------------------------------------------------------------------

  // Fetch organizations first (need name/slug)
  let orgsQuery = admin.from("organizations").select("id, display_name, slug");
  if (tenant_id) {
    orgsQuery = orgsQuery.eq("id", tenant_id);
  }
  const { data: orgs, error: orgsError } = await orgsQuery;
  if (orgsError) {
    return fail("db_error", "Failed to fetch organizations", 500, { requestId });
  }

  const orgMap = new Map(
    (orgs ?? []).map((o: { id: string; display_name: string; slug: string }) => [
      o.id,
      { display_name: o.display_name, slug: o.slug },
    ]),
  );

  const orgIds = (orgs ?? []).map((o: { id: string }) => o.id);

  // Compute start date
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startIso = startDate.toISOString();

  // Mensagens, conversas e consumo de IA, somados no banco (`fn_admin_uso`,
  // migration 0736): lendo linha a linha o PostgREST cortava em 1000 e o painel
  // mostrava menos do que houve. A conta deixa de fora a conversa com o Otis e a
  // mensagem de contato pessoal (spec 21, caminho 10). O consumo sai de
  // `llm_calls`, a tabela única (migration 0130).
  const { data: usoBruto, error: usoErr } = await admin.rpc("fn_admin_uso", {
    p_desde: startIso,
    p_org: tenant_id,
  });
  if (usoErr) {
    return fail("db_error", "Failed to fetch usage", 500, { requestId });
  }
  const uso = (usoBruto ?? { organizacoes: {}, dias: {} }) as unknown as {
    organizacoes: Record<string, Soma | undefined>;
    dias: Record<string, Soma | undefined>;
  };

  // ---- agente publicado por organização ----
  //
  // Uma linha por organização basta para a carteira: o agente de MAIOR
  // prioridade entre os publicados. A lista completa vive na aba Agente do
  // cliente — aqui a pergunta é só "este cliente está atendendo?".
  const agentNamePorOrg: Record<string, string> = {};
  if (orgIds.length > 0) {
    const { data: agentRows, error: agentErr } = await admin
      .from("ai_agents")
      .select("organization_id, name, priority")
      .in("organization_id", orgIds)
      .is("archived_at", null)
      .not("published_version_id", "is", null)
      .order("priority", { ascending: false });
    if (!agentErr && agentRows) {
      for (const row of agentRows) {
        const oid = row.organization_id as string;
        if (!agentNamePorOrg[oid]) agentNamePorOrg[oid] = row.name as string;
      }
    }
  }

  // Otis Coins, recargas, mensalidade e custo agregados no banco.
  const cambio = numeroDoAmbiente("OTIS_CAMBIO_USD_BRL", CAMBIO_PADRAO) || CAMBIO_PADRAO;
  const { data: otisRows, error: otisErr } = await admin.rpc("fn_admin_otis_uso", {
    p_desde: startIso,
    p_incluir_mensalidade: true,
  });
  const otisPorOrg = new Map(
    ((otisRows ?? []) as Array<LinhaDoUso & { organization_id: string }>).map((r) => [r.organization_id, r]),
  );

  // Build tenant rows
  const tenants: UsageTenantRow[] = (orgs ?? [])
    .map((org: { id: string }) => {
      const meta = orgMap.get(org.id) ?? { display_name: org.id, slug: "" };
      return {
        organization_id: org.id,
        tenant_name: meta.display_name,
        tenant_slug: meta.slug,
        messages_count: uso.organizacoes[org.id]?.mensagens ?? 0,
        ai_invocations_count: uso.organizacoes[org.id]?.invocacoes ?? 0,
        ai_tokens_total: uso.organizacoes[org.id]?.tokens ?? 0,
        ai_cost_cents: uso.organizacoes[org.id]?.custo_cents ?? 0,
        conversations_count: uso.organizacoes[org.id]?.conversas ?? 0,
        agent_name: agentNamePorOrg[org.id] ?? null,
        otis: otisErr ? null : otisDaOrganizacao(otisPorOrg.get(org.id), cambio),
      };
    })
    .sort(
      (a: UsageTenantRow, b: UsageTenantRow) =>
        b.ai_cost_cents - a.ai_cost_cents || b.messages_count - a.messages_count,
    );

  // -------------------------------------------------------------------------
  // Daily series
  // -------------------------------------------------------------------------

  // Build date labels for last N days
  const dateLabels: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dateLabels.push(d.toISOString().slice(0, 10));
  }

  const series: UsageSeries = {
    messages: dateLabels.map((date) => ({ date, count: uso.dias[date]?.mensagens ?? 0 })),
    ai_cost: dateLabels.map((date) => ({ date, cents: uso.dias[date]?.custo_cents ?? 0 })),
    ai_tokens: dateLabels.map((date) => ({ date, tokens: uso.dias[date]?.tokens ?? 0 })),
  };

  // -------------------------------------------------------------------------
  // Audit
  // -------------------------------------------------------------------------

  void audit({
    action: "platform_admin.usage_viewed",
    actorUserId: adminCtx.user.id,
    actingAsPlatformAdmin: true,
    metadata: { range, tenant_id: tenant_id ?? null },
    requestId,
  });

  return ok<UsageData>({ range, tenants, series, cambio_usd_brl: cambio }, { requestId });
}

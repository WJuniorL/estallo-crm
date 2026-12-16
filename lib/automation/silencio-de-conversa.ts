/**
 * A varredura do gatilho `conversation.silent_for`: transforma "o cliente parou
 * de responder" em acontecimento. Roda dentro do cron `automation-worker`
 * (1×/min), porque o gatilho é em MINUTOS.
 *
 * Quem é silencioso sai da MESMA leitura que o Follow-up usava (gate de IA,
 * bloqueio, conversa encerrada, fronteira de atendimento). Dispara UMA vez por
 * episódio: a âncora é a última mensagem do cliente, e a trava mora no
 * `event_log`, como nos gatilhos de dias.
 *
 * Fica de fora, sem consumir o episódio: conversa com pessoa da equipe no
 * comando, retorno já agendado, compromisso que protege a agenda, pausa de
 * reentrada e — só para regra que espera — contato ocupado em outra automação.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { protecaoAgendaSupabase } from "@/lib/agenda/protecao-followup";
import {
  GATILHO_CONVERSA_PARADA,
  chaveDeDisparoTemporal,
  configDaConversaParada,
  type ConfigDaConversaParada,
} from "@/lib/automation/gatilhos-de-tempo";
import { temEspera, type ActionDef } from "@/lib/automation/run-executor";
import { emPausaDeReentrada } from "@/lib/followup/pausa-de-reentrada";
import { createSupabaseSilenceSweepDb } from "@/lib/followup/silence-sweep";
import { logger } from "@/lib/logger";

const LOTE = 100;

interface Regra {
  id: string;
  organization_id: string;
  trigger_config: unknown;
  actions: ActionDef[] | null;
}

export interface ResumoDasConversasParadas {
  regras: number;
  emitidos: number;
  falhas: number;
}

export async function varrerConversasParadas(
  admin: SupabaseClient,
  agora: Date = new Date(),
): Promise<ResumoDasConversasParadas> {
  const resumo: ResumoDasConversasParadas = { regras: 0, emitidos: 0, falhas: 0 };
  const { data, error } = await admin
    .from("automation_rules")
    .select("id, organization_id, trigger_config, actions")
    .eq("trigger_event", GATILHO_CONVERSA_PARADA)
    .eq("is_active", true);
  if (error) {
    logger.error("[automation.conversa-parada] consulta de regras falhou", { error: error.message });
    resumo.falhas++;
    return resumo;
  }

  const db = createSupabaseSilenceSweepDb(admin);
  for (const regra of (data ?? []) as Regra[]) {
    resumo.regras++;
    const config = configDaConversaParada(regra.trigger_config);
    if (!config) continue;
    try {
      resumo.emitidos += await varrerRegra(admin, db, regra, config, agora);
    } catch (err) {
      // Uma regra com defeito não pode calar as das outras organizações.
      resumo.falhas++;
      logger.warn("[automation.conversa-parada] regra pulada", {
        organization_id: regra.organization_id,
        rule_id: regra.id,
        error: (err instanceof Error ? err.message : String(err)).slice(0, 160),
      });
    }
  }
  return resumo;
}

async function varrerRegra(
  admin: SupabaseClient,
  db: ReturnType<typeof createSupabaseSilenceSweepDb>,
  regra: Regra,
  config: ConfigDaConversaParada,
  agora: Date,
): Promise<number> {
  const org = regra.organization_id;
  const haMinutos = (m: number) => new Date(agora.getTime() - m * 60_000).toISOString();
  const silenciosos = await db.loadSilentContactIds(
    org,
    haMinutos(config.minutos),
    config.segmentos,
    config.maximo_minutos ? haMinutos(config.maximo_minutos) : undefined,
  );
  if (!silenciosos.length) return 0;

  const comPessoa = await db.loadContatosComPessoaNoComando(org, silenciosos);
  const comRetorno = await db.loadContatosComRetornoVivo(org);
  const candidatos = silenciosos.filter((id) => !comPessoa.has(id) && !comRetorno.has(id));
  const espera = temEspera(regra.actions ?? []);

  let emitidos = 0;
  for (let i = 0; i < candidatos.length; i += LOTE) {
    const lote = candidatos.slice(i, i + LOTE);
    const [anteriores, ocupados, negocios] = await Promise.all([
      admin
        .from("event_log")
        .select("entity_id, payload, created_at")
        .eq("organization_id", org)
        .eq("event_type", GATILHO_CONVERSA_PARADA)
        .eq("payload->>rule_id", regra.id)
        .in("entity_id", lote),
      espera
        ? admin
            .from("automation_rule_runs")
            .select("contact_id")
            .eq("organization_id", org)
            .eq("holds_contact", true)
            .in("contact_id", lote)
        : Promise.resolve({ data: [], error: null }),
      admin
        .from("crm_leads")
        .select("id, contact_id")
        .eq("organization_id", org)
        .eq("status", "open")
        .in("contact_id", lote)
        .order("updated_at", { ascending: false }),
    ]);
    const erro = anteriores.error ?? ocupados.error ?? negocios.error;
    if (erro) throw new Error(erro.message);

    const jaEmitidos = new Set<string>();
    const ultimoDisparo = new Map<string, number>();
    for (const e of (anteriores.data ?? []) as Array<{ entity_id: string; payload: { ancora?: string } | null; created_at: string }>) {
      jaEmitidos.add(chaveDeDisparoTemporal(regra.id, e.entity_id, e.payload?.ancora ?? ""));
      ultimoDisparo.set(e.entity_id, Math.max(Date.parse(e.created_at), ultimoDisparo.get(e.entity_id) ?? 0));
    }
    const emOutra = new Set((ocupados.data ?? []).map((r) => (r as { contact_id: string }).contact_id));
    const negocioDe = new Map<string, string>();
    for (const l of (negocios.data ?? []) as Array<{ id: string; contact_id: string }>) {
      if (!negocioDe.has(l.contact_id)) negocioDe.set(l.contact_id, l.id);
    }

    const prontos = lote.flatMap((contactId) => {
      const origem = db.origemDe(org, contactId);
      if (!origem || emOutra.has(contactId)) return [];
      const ancora = new Date(origem.ultimaMensagemEm).toISOString();
      if (jaEmitidos.has(chaveDeDisparoTemporal(regra.id, contactId, ancora))) return [];
      const disparo = ultimoDisparo.get(contactId);
      const fatos = disparo ? { encerradaEm: disparo, ultimaMensagemEm: origem.ultimaMensagemEm } : undefined;
      if (emPausaDeReentrada(fatos, config.pausa_minutos, agora, config.pausa_base)) return [];
      return [{ contactId, ancora, conversationId: origem.conversationId }];
    });
    if (!prontos.length) continue;

    const protecoes = await protecaoAgendaSupabase(admin, org, prontos.map((p) => p.contactId), agora);
    for (const p of prontos) {
      const protecao = protecoes.get(p.contactId);
      if (protecao?.motivo === "leitura_indisponivel") throw new Error("agenda_read_failed");
      if (protecao?.adiar) continue;
      const { error } = await admin.rpc("emit_event" as never, {
        p_event_type: GATILHO_CONVERSA_PARADA,
        p_entity_kind: "contact",
        p_entity_id: p.contactId,
        p_payload: {
          rule_id: regra.id,
          ancora: p.ancora,
          contact_id: p.contactId,
          conversation_id: p.conversationId,
          lead_id: negocioDe.get(p.contactId) ?? null,
          minutos: config.minutos,
        },
        p_metadata: { actor_kind: "system", source: "cron/automation-worker" },
        p_organization_id: org,
      } as never);
      if (error) throw new Error(error.message);
      emitidos++;
    }
  }
  return emitidos;
}

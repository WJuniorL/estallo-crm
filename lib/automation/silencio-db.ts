/**
 * Leitura de "quem está em silêncio" para as regras `conversation.silent_for`.
 * Veio de `lib/followup/silence-sweep.ts` (motor antigo, removido): só ficou
 * o que a varredura de `silencio-de-conversa.ts` usa.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { decidirElegibilidade, montarEstadoDeElegibilidade, ttlDaAutorizacaoMs } from "@/lib/ai/elegibilidade/gate";
import { parseServiceBoundary, assertCurrentServiceBoundary, type ServiceBoundary } from "@/lib/atendimento/fronteira";
import { contatosComRetornoVivo } from "@/lib/retornos/retorno-segura-o-fluxo";
import { CONVERSATION_TERMINAL_STATUSES } from "@/lib/schemas";

type ContactEmbed =
  | {
      tags: string[] | null;
      is_blocked: boolean | null;
      ai_authorized_at: string | null;
      phone_number: string | null;
      force_human: boolean | null;
    }
  | null;

export function createSupabaseSilenceSweepDb(admin: SupabaseClient) {
  const origins = new Map<string, ServiceBoundary>();
  const ultimaMensagem = new Map<string, number>();
  const pessoaNoComando = new Set<string>();
  return {
    origemDe(orgId: string, contactId: string): { conversationId: string; ultimaMensagemEm: number } | null {
      const chave = `${orgId}:${contactId}`;
      const boundary = origins.get(chave);
      const at = ultimaMensagem.get(chave);
      return boundary && at !== undefined ? { conversationId: boundary.conversation_id, ultimaMensagemEm: at } : null;
    },

    async loadSilentContactIds(orgId: string, cutoffIso: string, segments: string[], desdeIso?: string): Promise<string[]> {
      // last_inbound_at é POR CONVERSA; o enrollment é POR CONTATO — reduz
      // client-side pro MAIS RECENTE `last_inbound_at` entre as conversas do
      // contato (um contato com 2+ channel_sessions não pode ser marcado
      // silencioso por causa da conversa mais antiga se a mais nova respondeu).
      //
      // `.not("status", "in", ...)` exclui conversas CLOSED/ARCHIVED — um humano
      // que encerrou a conversa não deveria ver um follow-up automático chegar
      // depois. Sem isto, o sweep contava `last_inbound_at` de QUALQUER
      // conversa, inclusive uma que um humano já fechou de propósito — medido
      // ao desenhar o primeiro fluxo de silêncio real (num tenant de produção): o gatilho
      // só faz sentido enquanto "o fluxo da conversa ainda está ativo".
      const { data, error } = await admin
        .from("conversations")
        .select(
          "id, service_revision, current_demanda_id, demandas!conversations_current_demanda_id_fkey(revision,fechada_em), status, assignee_kind, bot_silenced_until, messages!messages_conversation_id_fkey(organization_id,contact_id,conversation_id,service_revision,demanda_id,demanda_revision,sent_at), contact_id, last_inbound_at, contacts:contact_id(tags, is_blocked, ai_authorized_at, phone_number, force_human), sessao:channel_session_id(metadata), organizations:organization_id(status)",
        )
        .eq("organization_id", orgId).eq("demandas.organization_id", orgId)
        .eq("contacts.organization_id", orgId).eq("sessao.organization_id", orgId)
        .eq("messages.organization_id", orgId).eq("messages.direction", "inbound")
        .not("messages.service_revision", "is", null)
        .order("sent_at", { referencedTable: "messages", ascending: false })
        .limit(1, { referencedTable: "messages" })
        .not("last_inbound_at", "is", null)
        .not("status", "in", `(${CONVERSATION_TERMINAL_STATUSES.join(",")})`);
      if (error) throw new Error(error.message);

      type Row = {
        id: string; service_revision: number; current_demanda_id: string | null; demandas: { revision: number; fechada_em: string | null } | null;
        status: string; messages: Array<ServiceBoundary & { sent_at: string }>;
        assignee_kind?: string | null; bot_silenced_until?: string | null;
        contact_id: string;
        last_inbound_at: string;
        contacts: ContactEmbed;
        sessao: { metadata: Record<string, unknown> | null } | null;
        organizations: { status: string | null } | null;
      };
      const cutoff = new Date(cutoffIso).getTime();
      const desde = desdeIso ? new Date(desdeIso).getTime() : null;
      const agora = new Date();
      const ttlMs = ttlDaAutorizacaoMs(process.env);
      const latest = new Map<
        string,
        {
          boundary: ServiceBoundary;
          at: number;
          tags: string[];
          blocked: boolean;
          permitidoPeloGate: boolean;
          pessoaNoComando: boolean;
        }
      >();
      for (const row of (data ?? []) as unknown as Row[]) {
        const source = row.messages?.[0];
        const boundary = parseServiceBoundary(source);
        if (!source || !boundary) continue;
        try {
          assertCurrentServiceBoundary(boundary, { organization_id: orgId, contact_id: row.contact_id,
            conversation_id: row.id, service_revision: row.service_revision, demanda_id: row.current_demanda_id,
            demanda_revision: row.demandas?.revision ?? null, status: row.status, demanda_fechada_em: row.demandas?.fechada_em ?? null });
        } catch { continue; }
        const at = new Date(source.sent_at).getTime();
        const prev = latest.get(row.contact_id);
        if (!prev || at > prev.at) {
          const metadata = row.sessao?.metadata ?? {};
          const acesso = decidirElegibilidade(
            montarEstadoDeElegibilidade({
              orgStatus: row.organizations?.status ?? null,
              canalDesativado: metadata.disabled,
              aiGate: metadata.ai_gate,
              aiGateMode: metadata.ai_gate_mode,
              aiTestPhoneNumbers: metadata.ai_test_phone_numbers,
              contactPhoneNumber: row.contacts?.phone_number ?? null,
              forceHuman: false,
              assigneeKind: null,
              botSilencedUntil: null,
              aiAuthorizedAt: row.contacts?.ai_authorized_at ?? null,
              agora,
              ttlMs,
            }),
          );
          latest.set(row.contact_id, {
            boundary, at,
            tags: row.contacts?.tags ?? [],
            blocked: row.contacts?.is_blocked ?? false,
            permitidoPeloGate: acesso.permite,
            // Os três vetos que valem sempre no atendimento (`decidirElegibilidade`),
            // lidos à parte: quem decide se barram o fluxo é a política de handoff dele.
            pessoaNoComando:
              row.assignee_kind === "user" ||
              row.contacts?.force_human === true ||
              (row.bot_silenced_until != null && Date.parse(row.bot_silenced_until) > agora.getTime()),
          });
        }
      }

      const silentIds: string[] = [];
      for (const [contactId, v] of latest) {
        if (v.blocked) continue;
        // A mesma regra do atendimento de entrada vale antes de criar o
        // enrollment: no pré-go-live só testadores avançam; no allowlist comum
        // continua valendo a autorização temporária da origem.
        if (!v.permitidoPeloGate) continue;
        if (v.at > cutoff) continue; // conversou depois do corte — não é silêncio
        if (desde !== null && v.at < desde) continue; // silêncio antigo demais para este fluxo
        if (segments.length > 0 && !segments.some((s) => v.tags.includes(s))) continue;
        silentIds.push(contactId);
        origins.set(`${orgId}:${contactId}`, v.boundary);
        ultimaMensagem.set(`${orgId}:${contactId}`, v.at);
        if (v.pessoaNoComando) pessoaNoComando.add(`${orgId}:${contactId}`);
        else pessoaNoComando.delete(`${orgId}:${contactId}`);
      }
      return silentIds;
    },


    async loadContatosComPessoaNoComando(orgId: string, contactIds: string[]): Promise<Set<string>> {
      return new Set(contactIds.filter((id) => pessoaNoComando.has(`${orgId}:${id}`)));
    },

    loadContatosComRetornoVivo(orgId: string): Promise<Set<string>> {
      return contatosComRetornoVivo(admin, orgId);
    },
  };
}

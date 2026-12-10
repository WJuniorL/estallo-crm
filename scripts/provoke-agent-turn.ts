/**
 * Provoca UM turno real do agente de IA pelo caminho de produção, para que a
 * cadeia `before_send` grave linhas em `before_send_traces`.
 *
 * Por que existe: a tabela exige `job_id` de `job_queue` — envio manual pelo
 * inbox NÃO gera trace. O baseline de gates do plano de canais
 * (`docs/superpowers/plans/2026-07-27-canais-seam-fases-0-2.md`, Task 0 Step 5)
 * seria um CSV só com header sem isto, e um CSV vazio passa em qualquer `diff`.
 *
 * O que faz: POST no webhook per-tenant do WAHA (mesma rota que o WAHA de
 * verdade chama) com um inbound de texto. A ingestão cria contato/conversa/
 * mensagem e emite `ai_agent.dispatch_requested`; o worker (`pnpm worker`)
 * drena o evento, enfileira `inbound_turn` e roda o turno.
 *
 * Uso (app já servida; worker rodando em paralelo):
 *   pnpm exec tsx --env-file=.env.local scripts/provoke-agent-turn.ts \
 *     [--text "..."] [--session <waha_session_name>] [--app-url http://localhost:3002]
 *
 * Exige a chave de IA da instalação no `.env.local` (a mesma do app e do worker).
 */

import { createClient } from "@supabase/supabase-js";

import { chaveDaPlataforma, motorDaPlataforma, VARIAVEL_DA_CHAVE } from "@/lib/ai/modelo-da-plataforma";
import { carregarEnvLocal } from "../scripts/lib/env-de-teste";

const env = carregarEnvLocal();

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const APP_URL = arg("app-url", env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3002");
const SESSION_NAME = arg("session", "e2e-radar-session");
const TEXT = arg("text", "Oi! Vi o anuncio de voces. Quanto custa e como funciona a entrega?");
const FROM = arg("from", "5531988887777");

async function main(): Promise<void> {
  const { data: session, error } = await admin
    .from("channel_sessions")
    .select("id, organization_id, waha_session_name, webhook_path_token")
    .eq("waha_session_name", SESSION_NAME)
    .maybeSingle();
  if (error || !session) throw new Error(`channel_session '${SESSION_NAME}' não encontrada: ${error?.message}`);

  const s = session as {
    id: string;
    organization_id: string;
    waha_session_name: string;
    webhook_path_token: string;
  };

  // O turno usa o motor e a chave da instalação (env do app e do worker).
  if (!chaveDaPlataforma(env)) {
    throw new Error(`${VARIAVEL_DA_CHAVE[motorDaPlataforma(env).provider]} ausente no .env.local — sem ela não há turno real`);
  }

  const externalId = `false_${FROM}@c.us_BASELINE${Date.now()}`;
  const body = {
    event: "message",
    session: s.waha_session_name,
    payload: {
      id: externalId,
      from: `${FROM}@c.us`,
      to: "5531999990000@c.us",
      fromMe: false,
      body: TEXT,
      type: "chat",
      hasMedia: false,
      timestamp: Math.floor(Date.now() / 1000),
      _data: { notifyName: "Lead Baseline Canais" },
    },
  };

  const url = `${APP_URL}/api/v1/webhooks/waha/${s.webhook_path_token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`[provoke] POST ${url} → ${res.status} ${text.slice(0, 200)}`);
  if (!res.ok) process.exit(1);

  // Prova que a ingestão andou: a mensagem existe e o evento de dispatch nasceu.
  for (let i = 0; i < 20; i++) {
    const { data: ev } = await admin
      .from("event_log")
      .select("id, event_type, status")
      .eq("organization_id", s.organization_id)
      .eq("event_type", "ai_agent.dispatch_requested")
      .order("created_at", { ascending: false })
      .limit(1);
    if (ev && ev.length > 0) {
      console.log(`[provoke] dispatch_requested emitido: ${JSON.stringify(ev[0])}`);
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("ai_agent.dispatch_requested não apareceu no event_log em 10s");
}

main().catch((err) => {
  console.error("[provoke] falhou:", err);
  process.exit(1);
});

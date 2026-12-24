/**
 * AVISOS POR E-MAIL — o canal «Email» de Configurações › Notificações.
 *
 * Só as de `CATEGORIAS_DE_EMAIL` vão por e-mail, e é escolha de produto: mensagem
 * nova, negócio ganho/perdido e ligação lotariam a caixa de entrada (e a cota do
 * provedor). A escolha de cada pessoa mora em `user_organizations.avisos_por_email`
 * (migration 0724); todas nascem ligadas (0729).
 *
 * Nenhum e-mail leva dado do cliente além do título do negócio que a própria
 * pessoa recebeu: menção e passagem dizem só o que aconteceu, e o botão abre o
 * contexto com a permissão de quem clica. Envio é melhor esforço — falha vira
 * log, nunca retentativa, porque repetir mandaria o e-mail duas vezes a quem já
 * recebeu.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { EventHandler, HandlerResult } from "@/lib/event-log/dispatcher";
import { marcaDaSaida } from "@/lib/branding/saida";
import { sendEmail } from "@/lib/email/roteador";
import { buildEmailDaCobranca, type DestaqueDoEmail } from "@/lib/email/templates/cobranca";
import { logoDoProduto } from "@/lib/email/templates/logo-do-produto";
import { env } from "@/lib/env";
import { traduzir } from "@/lib/i18n/dicionario";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

import { gestoresDaOrg } from "./gestores-da-org";
import { idiomaDaOrganizacao, pushDoAvisoDaCentral, textoDoAvisoDeCoins } from "./push-dos-avisos";

import { CATEGORIAS_DE_EMAIL, type CategoriaDeEmail } from "./prefs";

export { CATEGORIAS_DE_EMAIL };

export const EMAIL_AVISOS_KEY = "email-avisos.v1";

const base = () => (env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
const fim = (status: HandlerResult["status"], detail: string): HandlerResult => ({
  consumer_key: EMAIL_AVISOS_KEY,
  status,
  detail,
});

/** Membros ativos da organização que ligaram o e-mail desta categoria. */
async function quemQuer(
  admin: SupabaseClient,
  orgId: string,
  categoria: CategoriaDeEmail,
  soUsuario?: string,
): Promise<string[]> {
  let q = admin
    .from("user_organizations")
    .select("user_id")
    .eq("organization_id", orgId)
    .is("revoked_at", null)
    .contains("avisos_por_email", [categoria]);
  if (soUsuario) q = q.eq("user_id", soUsuario);
  const { data, error } = await q;
  if (error) throw new Error(`membros ilegíveis (${error.code ?? "sem_codigo"})`);
  return ((data ?? []) as Array<{ user_id: string }>).map((l) => l.user_id);
}

type Conteudo = { titulo: string; corpo: string; botao: string; href: string; destaque?: DestaqueDoEmail };

async function enviar(admin: SupabaseClient, orgId: string, userIds: string[], c: Conteudo): Promise<number> {
  const idioma = await idiomaDaOrganizacao(admin, orgId);
  const t = (s: string) => traduzir(s, idioma);
  const marca = await marcaDaSaida(orgId);
  const email = buildEmailDaCobranca({
    titulo: t(c.titulo),
    corpo: t(c.corpo),
    marca,
    logo: logoDoProduto(),
    destaque: c.destaque,
    idioma,
    botao: { rotulo: t(c.botao), href: `${base()}${c.href}` },
    rodape: t("Para parar de receber, desligue o e-mail em Configurações › Notificações."),
  });
  let enviados = 0;
  for (const id of userIds) {
    const to = (await admin.auth.admin.getUserById(id)).data.user?.email;
    if (!to) continue;
    const r = await sendEmail({ ...email, to, fromName: marca.nome, tags: [{ name: "tipo", value: "aviso" }] });
    if (r.ok) enviados += 1;
    else logger.warn("aviso.email_nao_saiu", { organization_id: orgId, erro: r.error ?? "desconhecido", via: r.via ?? null });
  }
  return enviados;
}

export const emailDosAvisosHandler: EventHandler = {
  key: EMAIL_AVISOS_KEY,
  naOrgParada: "pula",
  events: ["user.mentioned", "lead.assigned", "central.aviso_criado"],
  async handle(row): Promise<HandlerResult> {
    const admin = createAdminClient();
    const org = row.organization_id;
    const p = row.payload;
    try {
      if (row.event_type === "user.mentioned") {
        const to = typeof p.to_user_id === "string" ? p.to_user_id : null;
        const conversa = typeof p.conversation_id === "string" ? p.conversation_id : null;
        if (!to || !conversa) return fim("skipped", "sem_destinatario");
        const ids = await quemQuer(admin, org, "mention", to);
        if (ids.length === 0) return fim("skipped", "desligado");
        const n = await enviar(admin, org, ids, {
          titulo: "Você foi mencionado",
          corpo: "Alguém da equipe mencionou você numa conversa.",
          botao: "Abrir conversa",
          href: `/app/inbox?id=${conversa}`,
        });
        return fim("ok", `sent:${n}`);
      }

      if (row.event_type === "lead.assigned") {
        const to = typeof p.to_user_id === "string" ? p.to_user_id : null;
        const leadId = typeof p.lead_id === "string" ? p.lead_id : null;
        if (!to || !leadId) return fim("skipped", "sem_destinatario");
        const ids = await quemQuer(admin, org, "lead_assigned", to);
        if (ids.length === 0) return fim("skipped", "desligado");
        const { data } = await admin
          .from("crm_leads")
          .select("title, pipeline_id")
          .eq("organization_id", org)
          .eq("id", leadId)
          .maybeSingle();
        const lead = data as { title?: string | null; pipeline_id?: string | null } | null;
        const n = await enviar(admin, org, ids, {
          titulo: "Lead atribuído a você",
          corpo: lead?.title?.trim() || "Lead",
          destaque: "objeto",
          botao: "Abrir lead",
          href: lead?.pipeline_id ? `/app/pipelines/${lead.pipeline_id}` : "/app/kanban",
        });
        return fim("ok", `sent:${n}`);
      }

      // central.aviso_criado: só a passagem para uma pessoa e o saldo de Otis Coins vão por e-mail.
      const itemId = typeof p.item_id === "string" ? p.item_id : row.entity_id;
      if (!itemId) return fim("skipped", "sem_alvo");
      const { data: item } = await admin
        .from("agent_inbox_items")
        .select("kind")
        .eq("organization_id", org)
        .eq("id", itemId)
        .maybeSingle();
      const kind = (item as { kind?: string } | null)?.kind ?? "";
      const saldo = textoDoAvisoDeCoins(kind);
      if (saldo) {
        const gestores = await gestoresDaOrg(admin, org);
        const ids = (await quemQuer(admin, org, "otis_coins")).filter((id) => gestores.includes(id));
        if (ids.length === 0) return fim("skipped", "desligado");
        const n = await enviar(admin, org, ids, { ...saldo, botao: "Abrir uso de IA", href: "/app/ai/usage" });
        return fim("ok", `sent:${n}`);
      }
      if (kind !== "handoff") return fim("skipped", "fora_do_email");
      const ids = await quemQuer(admin, org, "handoff");
      if (ids.length === 0) return fim("skipped", "desligado");
      // Mesmo texto e destino do push (já sem dado do cliente).
      const push = await pushDoAvisoDaCentral(admin, org, itemId);
      if (!push) return fim("skipped", "fora_do_email");
      const n = await enviar(admin, org, ids, {
        titulo: "A IA passou uma conversa para a equipe",
        corpo: "Abra a conversa para responder o cliente.",
        botao: "Abrir conversa",
        href: push.href ?? "/app/ai/inbox",
      });
      return fim("ok", `sent:${n}`);
    } catch (e) {
      logger.warn("aviso.email_falhou", { organization_id: org, erro: e instanceof Error ? e.message : "desconhecido" });
      return fim("skipped", "erro_de_leitura");
    }
  },
};

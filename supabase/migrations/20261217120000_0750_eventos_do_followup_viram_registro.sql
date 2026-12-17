-- manifest: **Três tipos de evento viram registro: `ai.handoff_triggered`, `ai.handoff_resolved` e `appointment.outcome_confirmed`.** Só o motor de Follow-up os consumia; sem consumidor, ficariam `pending` para sempre. As linhas pendentes são baixadas.

create or replace function public.fn_event_log_e_registro(p_event_type text)
returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select p_event_type = any (array[
    -- IA e agente
    -- (saíram do motor de Follow-up, o único que os consumia: viram registro, e a decisão de
    -- parar ao assumir a conversa é tomada pelo motor de Regras antes de cada passo)
    'ai.handoff_resolved',
    'ai.handoff_triggered',
    'appointment.outcome_confirmed',
    'ai.responded',
    'ai_agent.created',
    'ai_agent.published',
    'ai_agent.run_completed',
    'ai_agent.run_failed',
    'ai_agent.run_started',
    -- agente (harness) — o motor registra quando não há negócio para pendurar
    'agent.activity_unrouted',
    -- canal e conversa
    'channel_session.status_changed',
    'conversation.claimed',
    'conversation.transferred',
    'whatsapp.chat_id_not_recognized',
    'whatsapp.conversation_mark_failed',
    -- contato, lead, organização e plataforma ('lead.reopened' saiu na 0534: ele ganhou consumidor)
    'contact.anonymized',
    'contact.created',
    'contact.deleted',
    'contact.updated',
    'crm.activity_write_failed',
    'incident.resolved',
    'lead.bulk_assigned',
    'lead.bulk_deleted',
    'lead.bulk_tagged',
    'lead.risk_backlog_seeded',
    'lead.updated',
    'org.updated',
    'tenant.onboarded',
    'tenant.reactivated',
    'tenant.suspended',
    'user.profile_updated',
    -- mensagem ('message.failed' saiu aqui na 0417: ele ganhou consumidor)
    'message.outbound',
    'message.sending',
    'message.sent',
    -- LGPD
    'lgpd.export_delivered',
    'lgpd.export_generated',
    'lgpd.redact_applied',
    'lgpd.redact_failed'
  ]::text[]);
$$;

update public.event_log
   set status = 'done'
 where status = 'pending'
   and event_type in ('ai.handoff_resolved', 'ai.handoff_triggered', 'appointment.outcome_confirmed');

# Automações do CRM — o motor único

Estado: **em produção desde 17/12/2026** (unificação concluída em 18/12/2026). Este documento descreve o que roda hoje. Quando ele e outro documento discordarem sobre automação, **vale este** (precedência registrada em [`docs/index.md`](../index.md)).

## A regra de ouro: existe um motor só

O CRM tem **um** motor de automação: as **Regras** (`lib/automation/`, tabela `automation_rules`). Elas sabem esperar, esperar a resposta do cliente, pausar, retomar e agir "só se" uma condição valer.

O motor antigo de **Follow-up** (fluxograma com tabelas `followup_*`, código em `lib/followup/`, tela em `/app/ai/followups`) foi **absorvido e removido por inteiro**. Não existe mais:

- código `lib/followup/`, `hooks/followup/`, rotas `app/api/v1/ai/followup*`;
- as 9 tabelas `followup_enrollment_events`, `followup_enrollments`, `followup_execution_attempt_jobs`, `followup_execution_attempts`, `followup_execution_effects`, `followup_execution_steps`, `followup_flow_pointers`, `followup_flow_versions` e `appointment_recovery_receipts` (migration 0752);
- os crons `followup-flow-worker` e `followup-sem-agente`;
- a ferramenta de agente `crm_enroll_followup_flow` (virou `crm_start_automation`);
- o fluxograma, o contrato de execução `execution_contract`, o catálogo de nós (`node-catalog`) e os nós `wait`/`condition`/`skill` etc. **como grafo**.

**Quem precisar "de um follow-up" cria uma regra.** Nunca recrie tabela `followup_*` nem um segundo motor: a cerca `tests/unit/motor-de-followup-nao-volta.test.ts` reprova o retorno. Documentos antigos (handoffs, planos, PRDs, auditorias) que falam do motor de Follow-up descrevem história, não o presente.

O nome "follow-up" **ainda existe** em três lugares, e nenhum é o motor antigo:

1. **Retornos agendados pela IA** ("te chamo dia 30"): tabela `cron_jobs` (`job_kind = 'followup_turn'`), código em `lib/retornos/`, ferramentas de agente `crm_schedule_followup`, `crm_cancel_followup`, `crm_list_followups`. Aparecem em **Automações › Retornos agendados**.
2. **Templates** de regra com "follow-up" no nome (receitas prontas de regra).
3. Campos **dormentes** no schema da versão do agente (`followup.flow_pointer_ids`, `followup.send_window`): nada os lê para disparar fluxo. Não construa em cima deles.

## O que é uma regra

Uma linha de `automation_rules`: **QUANDO** (gatilho) → **SE** (condições) → **ENTÃO** (lista de ações, em linha reta, no máximo 20). Não há blocos aninhados nem grafo: cada ação pode ter a sua própria condição ("Só se").

| Campo | O que é |
|---|---|
| `trigger_event` | um dos gatilhos abaixo (fonte única: `ENTIDADE_ESPERADA_POR_GATILHO` em `lib/schemas/webhooks.ts`) |
| `trigger_config` | o que o gatilho precisa além do nome (gatilhos de tempo e de data) |
| `conditions` + `condition_logic` | até 10 condições, unidas por `and` ou `or` |
| `actions` | de 1 a 20 ações; cada uma aceita `only_if` (condições próprias) e `on_error` (`stop` ou `continue`, padrão `continue`) |
| `settings` | política da regra: `cancelar_ao_responder`, `cancelar_com_humano` (ver abaixo) |
| `is_active` | ligada/desligada |
| `converted_from_flow_id` | só nas regras que nasceram da conversão dos fluxos antigos (17/12/2026) |

Operadores de condição: `eq`, `neq`, `contains`, `gte`, `lte`, `exists`, `not_exists`.

### Gatilhos (22)

`lead.created`, `lead.stage_changed`, `lead.won`, `lead.lost`, `lead.reopened`, `lead.assigned`, `lead.tag_added`, `lead.date_field_due` (data do funil), `lead.silent_for` (silêncio em **dias**), `lead.stage_stale` (etapa parada), `message.received`, `message.failed`, `contact.tag_added`, `contact.birthday`, `form.submitted`, `appointment.created`, `appointment.confirmed`, `appointment.rescheduled`, `appointment.cancelled`, `appointment.completed`, `appointment.no_show`, `conversation.silent_for` (cliente sem responder, em **minutos**) e `automation.manual` (só roda quando um agente de IA ou outra regra a inicia).

- `conversation.silent_for`: `trigger_config = { minutos (mín. 5), maximo_minutos?, pausa_minutos?, pausa_base?, segmentos? }`. Âncora = **última mensagem do cliente**; dispara **uma vez por episódio**. Quem varre é o cron `automation-worker` (`lib/automation/silencio-de-conversa.ts`). Fica de fora, sem consumir o episódio: conversa com pessoa da equipe no comando, retorno já agendado, compromisso que protege a agenda, pausa de reentrada e — para regra que espera — contato ocupado em outra regra. **`maximo_minutos` é a janela de segurança**: sem ele, ligar a regra dispara para toda conversa parada há dias.
- `form.submitted`: um envio aceito de formulário (`lib/forms/receber.ts`), com ou sem lead. `trigger_config.form_id` recorta por formulário; vazio vale para qualquer um. A entidade é o contato, o evento leva só ids, e só o servidor o emite. Formulário com funil também gera `lead.created`.
- `lead.silent_for` e `lead.stage_stale` (dias) nascem da varredura `cron/lead-time-triggers`; `lead.date_field_due`, de `lead-date-field-due`.
- Gatilhos de lead que regravam status/dono (`lead.won/lost/reopened/assigned`) **recusam** as ações `assign_owner` e `create_or_move_lead` (veto de laço: `acoesQueFechamLaco`).

### Ações (13)

| Ação | O que faz |
|---|---|
| `wait` | espera `minutes` (1 a 525600) **ou** até `until_time` (`HH:MM`, fuso da organização) |
| `wait_for_reply` | espera a resposta do cliente até `timeout_minutes`; `save_to` guarda o texto no estado da execução |
| `finish` | encerra a execução com desfecho `converted`, `exhausted` ou `custom` |
| `send_whatsapp_message` | `template` (um texto) **ou** `items` (vários envios, com anexo) |
| `send_ai_message` | um agente publicado escreve UMA mensagem, seguindo a `instruction` |
| `create_or_move_lead` | cria ou move o negócio para uma etapa de um funil |
| `add_tag` | etiqueta no card ou no contato (`destino`) |
| `assign_owner` | define o responsável |
| `create_task` | tarefa interna (nunca fala com o cliente) |
| `apply_task_plan` | aplica um plano de tarefas ao negócio (idempotente) |
| `call_webhook` | chama uma URL externa (anti-SSRF; `secret` guardado cifrado) |
| `start_automation` | inicia outra regra de início manual para o contato (teto de encadeamento `MAX_ENCADEAMENTO = 3`) |
| `ai_decide` | a IA escolhe UMA entre 2 e 6 opções fechadas; exige `custo_de_token: true` declarado |

Toda regra roda no executor durável; só `wait` e `wait_for_reply` fazem o run **parar** (`finish` o encerra). Os efeitos usam os executores de `lib/automation/actions/`, com as guardas de envio (bloqueio, consentimento, elegibilidade de IA, janela de disparo, ritmo, organização operante, proteção de agenda).

## Execução durável

O run existe **antes** de qualquer efeito (`automation_rule_runs`) e o cursor é gravado a cada ação. Contrato (`lib/automation/run-executor.ts`, cada item com teste em `run-executor.test.ts`):

- **Snapshot das ações**: o run usa a cópia do momento do disparo (`actions_snapshot`). Editar a regra **não** altera quem está no meio.
- **Passo reservado antes do efeito** (`automation_run_steps`, único por `(run, posição)`): se o processo cair durante um envio, o passo vira falha "interrompido" e **não é refeito** — envio em dobro é pior que não-envio.
- **Uma execução viva por contato** para regra que espera (`holds_contact`): o bloqueio aparece no Histórico, com o motivo.
- **Status do run**: `running`, `waiting`, `waiting_reply`, `paused`, `cancelled`, `success`, `partial`, `failed`, `adiado`.
- **Quem retoma**: o cron `automation-worker` (1×/min; `fn_claim_due_automation_runs` com `SKIP LOCKED`, rodízio por organização, só organização `active`), a resposta do cliente (`acordarEsperasPorResposta`) ou a janela de envio que reabriu.
- **Política da regra**, copiada para a execução no disparo (`state.politica`): `cancelar_ao_responder` encerra quando o cliente responde; `cancelar_com_humano` encerra quando alguém da equipe assume a conversa.
- Reatividade: a guarda do contato (`guarda-do-contato.ts`) recusa envio a contato bloqueado (opt-out); evento de **contato pessoal** não casa com regra nenhuma (spec 21, `engine.ts`); com `cancelar_com_humano`, assumir a conversa encerra a execução antes do próximo passo (`run-driver.ts`).
- O cron audita **só quando a rodada fez algo**; rodada vazia não é mutação.

Tabelas (todas com `organization_id`, RLS por `fn_user_org_ids()`; `authenticated` **não** tem INSERT/UPDATE em `automation_rule_runs` desde a 0743 — a escrita é do servidor, que filtra a organização do papel resolvido):

- `automation_rules` — a regra;
- `automation_rule_runs` — a execução (status, `cursor`, `state`, `next_eval_at`, `claimed_until`, `actions_snapshot`, `holds_contact`, vínculos com contato, lead e conversa);
- `automation_run_steps` — uma linha por passo, com entrada, saída e erro.

## API (`/api/v1/`)

Papel mínimo `manager` em tudo, exceto onde indicado. Mutações exigem `requireSupportWrite()` e geram `api_audit_log`.

| Rota | Para quê |
|---|---|
| `GET/POST /automation-rules` | listar e criar regras (corpo validado por `createAutomationRuleSchema`) |
| `PATCH/DELETE /automation-rules/[id]` | editar e excluir |
| `GET /automation-rules/[id]/runs` · `GET /automation-rules/runs` | histórico de execuções (por regra e geral) |
| `POST /automation-rules/runs/[runId]/control` | `pause`, `resume`, `cancel`, `skip_wait`, `postpone` (só execução viva da própria organização) |
| `POST /automation-rules/runs/[runId]/resend` | reexecuta **só** as ações `call_webhook` da regra, contra o evento original (`409 event_gone` se o evento foi apagado); grava um run novo |
| `POST /automation-rules/test` | **testar** a regra com um contato/lead real: mostra o que cada passo faria, sem enviar nem gravar |
| `GET/PATCH /automation-rules/retention` | política de retenção do histórico |
| `POST /automation-rules/media` | upload de anexo das mensagens |
| `GET /automations/retornos` (`viewer`) · `POST /automations/retornos/[id]/cancel` | retornos agendados pela IA |
| `GET/POST /cron/automation-worker` | relógio (Bearer `INTERNAL_CRON_SECRET`; agendado a cada minuto em `docker/scheduler/entrypoint.sh`) |

## Telas

- **`/app/automations`** (menu IA › "Automações", papel `manager`): três abas — **Minhas automações** (liga/desliga, duplicar, excluir), **Templates** (receitas prontas, entre elas as de clínica) e **Histórico de execuções** (filtros, detalhe passo a passo, pausar/retomar/adiar/pular/cancelar). Inclui **Retornos agendados**.
- **`/app/automations/new`** e **`/app/automations/[id]`**: o editor (blocos QUANDO / SE / ENTÃO, "Só se" por ação, testar regra).
- **`/app/ai/followups`** e subcaminhos: **redirecionam (308)** para `/app/automations` (`next.config.ts`). É a única menção ao caminho antigo que deve existir.
- **`/app/webhooks`** ficou só com **Receber dados** (fontes de formulário/lead). A aba de regras saiu de lá.
- **`/app/ai/atendimento`**: **Fluxos de atendimento** (roteiros), módulo à parte — ver abaixo.
- O interruptor "IA decide" mora em `/app/settings/automacoes`.

## O que NÃO é automação (e não deve ser confundido)

- **Roteiros de atendimento** (`/app/ai/atendimento`): perguntas e habilidades que a IA conduz na conversa. Tabelas próprias (`service_scripts`, `service_script_versions`, `service_script_runs`, `service_script_events`, migration 0745), código em `lib/roteiros/`. O roteiro é uma **lista de passos**, não um grafo, e **não** é uma regra.
- **Retornos agendados** (`lib/retornos/`): o agente combina "te chamo daqui a pouco" e isso vira um `cron_jobs`. Um retorno vivo **segura** a regra de silêncio do mesmo contato.
- **Campanhas** e **Agenda** (confirmação de presença) são módulos próprios; a varredura de confirmação roda no mesmo cron do minuto (`rotinas-do-minuto`), mas não é regra.

## Quem mais enxerga o motor

- **Otis** (`lib/otis/ferramentas.ts`): `opcoes_de_automacao` (os IDs reais de funis, etapas, canais, agentes, equipe e formulários), `ler_automacao`, `propor_criar_automacao` e `propor_editar_automacao`. Toda proposta passa por **confirmação** e a automação nasce **desligada**. Nunca inclui segredo de webhook.
- **Agentes de IA**: `crm_start_automation` inicia uma regra `automation.manual` para o contato (`lib/automation/iniciar-automacao.ts`; recusas: `automacao_nao_encontrada`, `automacao_desligada`, `contato_nao_encontrado`, `ja_em_andamento`, `encadeamento_demais`).
- **Planos**: o limite de automações do plano **conta `automation_rules`** (migration 0749, `fn_trava_automacoes_do_plano`). Empresa acima do teto mantém o que tem e só não cria novas.
- **Retenção do histórico**: `automation_rule_runs` entra na retenção da organização — dados detalhados somem no prazo curto, a execução inteira no longo (migration 0744, `lib/automation/retencao-do-historico.ts`).
- **LGPD**: anonimizar o contato cancela as execuções vivas dele (motivo `lgpd_anonimizado`); exportação e redação cobrem `automation_rule_runs`.
- **Eventos**: `ai.handoff_triggered`, `ai.handoff_resolved` e `appointment.outcome_confirmed` viraram **registro** (sem consumidor de automação; migration 0750). Gatilhos de regra usam os eventos listados acima.

## Como mudar este módulo

1. Gatilho ou ação novos: acrescente **uma vez** em `lib/schemas/webhooks.ts` (`ENTIDADE_ESPERADA_POR_GATILHO` ou `acoesFixas`), registre o executor em `lib/automation/actions/register-all.ts` e a rotulagem em `app/app/webhooks/_components/labels.ts`. O teste `lib/automation/gatilhos-em-uma-fonte.test.ts` reprova lista duplicada.
2. Ação que escreve no lead ou grava mensagem: respeite o veto de laço e as guardas de envio. Nunca chame o WAHA direto.
3. Mudança de schema: migration versionada + apêndice **idempotente** no `baseline.sql`, com função nova **antes** do bloco "VARREDURA anon". Prove com `pnpm test:db`.
4. Antes de mexer num run em andamento, lembre: o snapshot das ações protege quem já está no meio; edição só vale para disparos novos.
5. Texto de UI nas três línguas (`lib/i18n/`); tela nova com porta em `lib/navigation/catalogo.ts`.

## Histórico (por que está assim)

- **15/12/2026 — decisões do dono do produto**: (1) caminhos em linha reta, com "Só se" por ação, sem blocos aninhados; (2) fluxos de atendimento mantidos, com tabelas e editor próprios; (3) retornos agendados mantidos, visíveis e canceláveis em Automações; (4) na virada, converter os fluxos em regras e **cancelar** as execuções em andamento.
- **Migrations**: 0743 (execução durável), 0744 (retenção), 0745 (roteiros), 0747 (Otis edita regra), 0748 (`crm_start_automation`), 0749 (limite do plano), 0750 (eventos viram registro), 0752 (remove as tabelas do Follow-up). Os 8 fluxos existentes foram convertidos em 17/12/2026 por um script de conversão que **já não está no repositório** (saiu com o motor); as regras resultantes guardam o fluxo de origem em `converted_from_flow_id`.
- **Backup**: as 9 tabelas removidas foram copiadas para o esquema fechado `arquivo_followup` da produção, com **prazo de exclusão em 17/01/2027** (contém dado pessoal).
- **Mudança de comportamento aceita**: mudar um compromisso já não cancela uma automação de falta em andamento.
- O conteúdo anterior deste arquivo (contrato de execução do fluxograma, `execution_contract`, diário transacional dos nós, migrations 0698/0704) descrevia o motor removido; está no histórico do git.

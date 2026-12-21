# NPS pós-atendimento

> Destino: **núcleo, opcional e desligado por padrão.** Se nenhuma organização ligar, a operação comum continua inteira (o cron não devolve linha e o gatilho do banco só age quando há pesquisa aguardando resposta).

**Tela:** Análise › NPS (`/app/analise/nps`), gerente ou acima. **Migration:** 0760.

## O que faz

Quando uma conversa é **encerrada** (`closed`, ou o `resolved` legado), o cliente recebe uma pergunta de 0 a 10. A resposta é gravada sem reabrir a conversa. Nota baixa pede o motivo e abre um aviso na Central.

## Regras que não se negociam

- **Uma pesquisa por atendimento:** `unique (organization_id, conversation_id, service_revision)`. O atendimento é o par (conversa, revisão), a mesma identidade de `lib/atendimento/fronteira.ts`.
- **A resposta nunca reabre a conversa.** `trg_nps_captura_resposta` (BEFORE INSERT em `messages`) marca a mensagem (`metadata.nps` e `service_revision`), e então:
  - `fn_service_inbound` sai cedo (só age com `service_revision is null`);
  - `fn_emit_message_event` não emite `message.received`;
  - `fn_mark_conversation_message` não soma não lidas nem reinicia a espera da Fila;
  - `aplicarEfeitosPosEntrada` (TypeScript, nos três canais) volta cedo, depois do STOP.
- **O envio não reabre.** O cron e o handler usam o `conversation_id` da pesquisa e nunca `ensureConversation`. Vigiado por `lib/nps/nps.test.ts`.
- **Carimbo antes do envio.** Perguntar duas vezes é pior que não perguntar: falhou, não refaz neste atendimento.
- **Só a resposta consome o intervalo por cliente.** Quem ignora a pesquisa é perguntado de novo no próximo fechamento.
- **Quem nunca recebe:** contato bloqueado, anonimizado, mesclado, pessoal, sem telefone ou que recusou marketing; grupo; conversa do Otis; canal fora do ar; canal que só aceita modelo fora da janela de 24h.

## Como a nota é reconhecida

`fn_nps_interpretar_resposta` (SQL) e `interpretarResposta` (`lib/nps/interpretar.ts`) leem a MESMA tabela de casos, `lib/nps/casos-de-resposta.json`. A mensagem vale como nota quando **não tem "?"** e tem **exatamente um número**, inteiro de 0 a 10, sem zero à esquerda. O texto depois do número vira o motivo.

**Falso positivo aceito:** "quero o iphone 8" vale como nota 8, e só enquanto há pesquisa pendente. Se a medição mostrar falsos positivos, o recuo é exigir o número no começo da frase, sem migration (a regra é uma função pura).

## Ciclo de uma pesquisa

`enviando → aguardando_nota → (aguardando_motivo →) respondida`, mais `expirada` (`prazo`, `outra_mensagem`, `revisao_mudou`, `janela_fechada`) e `falhou`. Qualquer mensagem que não seja a nota (ou o motivo) expira a pesquisa e **segue o fluxo normal**: a conversa reabre e a equipe ou a IA responde.

## Configuração

`nps_configuracoes`, uma linha por organização, editada na tela (`GET/PUT /api/v1/nps/config`): público, atraso, prazo, intervalo, textos, "pedir motivo abaixo de N", agradecimento e mensagem de encerramento (só quando expira por prazo, uma vez).

## LGPD

O `motivo` é texto do cliente: `trg_redigir_nps_ao_anonimizar` o substitui por "(anonimizado)" quando o contato é anonimizado; a nota fica. O aviso da Central carrega só a nota, nunca o motivo.

**Dívida declarada:** a retenção automática do motivo (expurgo por idade) não existe na v1.

## Prova

Pela tela, em banco fresco: `tests/e2e/nps-pos-atendimento.spec.ts` (jornada J45 em `docs/testing/user-journey-map.md`, evidência em `evidence/nps/`). No banco: `tests/invariants/nps-pos-atendimento.test.ts`.

## Fora da v1

Modelo aprovado para canais Meta fora da janela de 24h, teto de tentativas sem resposta, card de NPS no Dashboard e consulta pelo Otis.

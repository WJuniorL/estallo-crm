---
impacto: exige_acao
secao: alterado
titulo: As Automações passam a fazer o que o Follow-up fazia
---
A automação ganhou o gatilho "cliente ficou um tempo sem responder" (em minutos), mensagens em sequência com anexos, retomada escrita pela IA a partir da conversa, a condição por produto, as opções de parar quando o cliente responde ou quando a equipe assume, e o início manual: o agente de IA, ou outra automação, começa a automação para o contato. O Otis passa a consultar funis, etapas, canais, agentes e equipe, e a propor também a alteração de uma automação, que só vale depois de confirmada e volta desligada. No limite do plano, o que conta agora são as automações.

## Requer atenção

Depois de atualizar, rode a conversão dos fluxos de follow-up (`scripts/converter-followups.ts`; sem `--aplicar` ele só simula). Cada fluxo vira uma automação; o que não tem equivalente nasce desligado, com o motivo num aviso na Central. **As execuções de follow-up em andamento são canceladas**, e esses contatos não recebem as mensagens que faltavam. O gatilho de silêncio passa a disparar uma vez por período sem resposta.

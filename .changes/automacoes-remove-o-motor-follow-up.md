---
impacto: exige_acao
secao: alterado
titulo: A tela e o motor de Follow-up saíram; tudo o que ele fazia agora está em Automações
---

O Follow-up era um segundo motor de automação, com tela própria. Os fluxos que existiam já tinham sido convertidos em regras de Automações; agora o motor, a tela (`/app/ai/followups`), as rotas `ai/followup-flows` e `ai/followups`, os dois crons (`followup-flow-worker` e `followup-sem-agente`) e a seleção de fluxos no formulário do agente foram removidos. Quem abre o endereço antigo cai direto em Automações. Os retornos que o agente marca ("te chamo dia 30") continuam, e seguem visíveis e canceláveis na própria página de Automações.

## Requer atenção

Integrações que chamavam as rotas `/api/v1/ai/followup-flows` ou `/api/v1/ai/followups` deixam de funcionar e devem passar a usar `/api/v1/automation-rules`. A confirmação de presença da agenda e o encerramento de roteiros por prazo, que moravam no cron removido, passaram a rodar no cron `automation-worker`, a cada minuto. O formulário do agente perdeu o interruptor "Habilitar gatilhos automáticos de follow-up" e a janela de envio do follow-up, que não comandavam mais nada. As tabelas antigas continuam no banco, sem uso, como cópia de segurança; saem num passo seguinte.

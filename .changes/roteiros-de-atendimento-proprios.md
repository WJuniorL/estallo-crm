---
impacto: exige_acao
secao: alterado
titulo: Fluxos de atendimento viram "roteiros", com editor em lista e tabelas próprias; retornos da IA aparecem em Automações
---

Os fluxos de atendimento (IA › Atendimento) deixam de ser um fluxograma dentro do motor de Follow-up. Cada um vira um roteiro: uma lista de perguntas e habilidades, editada em lista (gatilhos, passos com subir/descer, "Ao concluir"), com tabelas próprias (`service_scripts`, versões, execuções e eventos). A migration 0745 copia os roteiros, as versões, as execuções em andamento e a trilha para as tabelas novas, mantendo os mesmos ids (os roteadores continuam apontando para o roteiro certo). Nada de ação manual no servidor além de aplicar a migration antes da atualização. O código dos retornos agendados pela IA saiu de `lib/followup` para `lib/retornos`, sem mudar o comportamento. Em Automações › Histórico de execuções, a equipe passa a ver os retornos que a IA marcou ("te chamo dia 30") e pode cancelá-los.

## Requer atenção

Aplique a migration 0745 (`20261216120000_0745_roteiros_de_atendimento.sql`) antes de atualizar o aplicativo: ela cria as tabelas dos roteiros e copia os que já existem. Execuções de roteiro em andamento seguem de onde pararam.

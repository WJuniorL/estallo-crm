---
impacto: nada_mudou
secao: corrigido
titulo: Quando o número volta numa instância nova, as conversas abertas seguem para ela e o vendedor para de ver erro ao responder
---

Se um número desconectava e a pessoa criava uma instância nova em vez de reconectar a antiga, as conversas abertas continuavam presas à instância velha: ao responder, o vendedor via um erro sem explicação, sendo que o número era o mesmo. Agora, quando a instância nova passa a funcionar com o número de um canal que está arquivado ou fora do ar, as conversas 1:1 daquele canal passam para ela, em lotes e depois de a tela já ter respondido — sem travar o inbox de quem tem dezenas de milhares de conversas. O histórico de mensagens não é tocado (cada mensagem continua mostrando o canal em que saiu) e grupos ficam como estão. A mudança é registrada na auditoria como `channel.conversations_moved`. Para quem já reconectou antes desta versão, há uma varredura única: `scripts/mover-conversas-para-o-numero-atual.ts`. Nenhuma mudança de banco.

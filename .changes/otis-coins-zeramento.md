---
impacto: capacidade_nova
secao: adicionado
titulo: Atendimento passa para a equipe quando os Otis Coins acabam, e volta sozinho
---

Com OTIS_COINS_ENFORCEMENT=bloquear, quando o saldo não cobre um atendimento a conversa que precisaria da IA vai para a fila humana, com uma nota interna explicando o motivo e uma faixa no topo do sistema. O cliente não recebe nada sobre créditos. Quando o saldo volta (novo ciclo, mudança de plano ou recarga), o atendimento automático é religado sozinho nas conversas que ninguém assumiu, e a equipe é avisada; mensagens antigas sem resposta não são respondidas automaticamente. Material novo da base de conhecimento fica esperando saldo e entra sozinho depois. Voltar o interruptor para avisar religa as conversas em até uma hora. No modo padrão (avisar) nada muda. Quem atualiza precisa aplicar a migration 0731.

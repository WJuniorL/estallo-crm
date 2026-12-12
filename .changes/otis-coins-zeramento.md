---
impacto: exige_acao
secao: adicionado
titulo: Atendimento passa para a equipe quando os Otis Coins acabam, e volta sozinho
---

Quando o saldo não cobre um atendimento a conversa que precisaria da IA vai para a fila humana, com uma nota interna explicando o motivo e uma faixa no topo do sistema. O cliente não recebe nada sobre créditos. Quando o saldo volta (novo ciclo, mudança de plano ou recarga), o atendimento automático é religado sozinho nas conversas que ninguém assumiu, e a equipe é avisada; mensagens antigas sem resposta não são respondidas automaticamente. Material novo da base de conhecimento fica esperando saldo e entra sozinho depois. Empresa sem saldo cadastrado é isenta e nada muda para ela. Quem atualiza precisa aplicar a migration 0731.

## Requer atenção

Sem saldo de Otis Coins a inteligência artificial para: este passa a ser o padrão do servidor. Antes de atualizar, confira o saldo das empresas que têm plano com Otis Coins. Para só registrar e deixar a IA responder, defina OTIS_COINS_ENFORCEMENT=avisar no .env (as conversas desligadas voltam em até uma hora); com off o saldo nem é consultado.

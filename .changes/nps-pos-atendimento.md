---
impacto: capacidade_nova
secao: adicionado
titulo: NPS pós-atendimento — a pesquisa de satisfação que pergunta depois que a conversa fecha, com resultado em Análise
---

Quando uma conversa é encerrada, o cliente pode receber uma pergunta de 0 a 10 sobre o atendimento. A pesquisa vem **desligada**: quem administra liga em **Análise › NPS**, escolhe se vale para o atendimento humano, só para a IA ou para todos, e ajusta o atraso depois do fechamento, o prazo para responder, o intervalo entre pesquisas do mesmo cliente e os textos (pergunta, pedido de motivo, agradecimento e mensagem de encerramento).

A resposta do cliente **não reabre a conversa nem acorda a IA**: a nota (e o motivo, quando a nota é baixa) é capturada no banco antes da reabertura. Uma nota pode vir dentro da frase ("10, porque vocês são simpáticos"); se a mensagem tem outra pergunta ou mais de um número, ela não vale como nota e segue o atendimento normal. Nota baixa abre um aviso na Central de avisos. O intervalo por cliente só conta a partir da resposta: quem ignora a pesquisa é perguntado de novo no próximo fechamento.

A tela mostra o NPS, a nota média, a taxa de resposta, o resultado por atendente e por agente de IA e as últimas respostas. Gerente ou acima. O motivo é apagado se o contato for anonimizado. Há uma migration nova (0760) e o cron `nps-pesquisas` roda a cada minuto; instalações sem NPS ligado não enviam nada.

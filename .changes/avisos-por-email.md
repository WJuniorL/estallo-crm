---
impacto: capacidade_nova
secao: adicionado
titulo: Avisos por e-mail e a categoria «Precisa de uma pessoa» em Configurações › Notificações
---

A coluna Email de Configurações › Notificações deixou de ser decorativa: cada pessoa escolhe receber por e-mail as menções, os leads atribuídos a ela e as conversas que a IA passou para a equipe. Menção e lead atribuído já vêm ligados; o resto continua só na tela e no Push, para não lotar a caixa de entrada. O envio usa o e-mail já configurado em Admin › E-mail; sem ele, a tela avisa e o interruptor fica desligado. Os e-mails não levam dado do cliente, só o título do negócio atribuído. A nova categoria «Precisa de uma pessoa» também liga o aviso na tela e na bandeja quando a IA passa uma conversa. Migration 0724 (coluna `user_organizations.avisos_por_email`, com padrão — nada a fazer no `.env`).

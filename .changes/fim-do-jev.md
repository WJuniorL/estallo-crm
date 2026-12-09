---
impacto: nada_mudou
secao: alterado
titulo: A segunda camada de decisão rápida (o Jev) saiu do produto
---

O Jev era uma camada opcional, desligada por padrão, que dava uma segunda opinião sobre clima da conversa, roteamento, follow-up, manipulação e afirmação de fato. Ela saiu inteira: o cartão em Provedores, a rota `/api/v1/ai/jev`, a conferência de fato antes do envio, o provedor `typesafe` nas credenciais e a variável `JEV_API_BASE_URL`. O que decide continua sendo o que já era: o classificador por modelo, e a regra de opt-out de `lib/opt-out/deteccao.ts` segue sendo a única que bloqueia contato. Nenhuma organização tinha o Jev ligado, nem credencial do provedor, nem observação gravada — medido antes da remoção. A tabela de observações é apagada pela migration 0726. A tela de Resultados de roteamento, a revisão humana dela e o expurgo diário continuam como estavam (a tabela `jev_router_decisions` e a função `fn_expurgar_observacoes_do_jev` mantêm o nome para não obrigar ninguém a editar o `.env`). Quem tinha um fluxo que lia `settings.jev` não perde nada: a chave é ignorada.

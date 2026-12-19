---
impacto: capacidade_nova
secao: adicionado
titulo: Contatos mostram quanto cada cliente já gastou, ganham o painel Filtros, e o funil ganha a visão Lista
---

A tabela de Contatos troca Status e Última atividade por **Valor já gasto** (soma dos negócios ganhos do contato), **Ticket médio** e **Último ganho** (hoje, ontem, N dias atrás), todas ordenáveis do maior ao menor e ao contrário. E-mail e telefone deixam de ordenar, e as colunas têm largura fixa: o que não cabe vira reticências, inclusive no nome. O botão **Filtros** reúne tags (uma ou mais), origens, dias desde a última compra ("de X até Y dias"), campos personalizados e contatos pessoais. O contato marcado como pessoal pode ser desmarcado pelo menu da linha, por gerente ou dono. O campo de tags de "Editar contato" tem a altura dos demais e lista as tags já em uso ao receber foco, e o seletor de itens por página passa a parecer um seletor. No funil, a visão Calendário dá lugar à **Lista**: os mesmos negócios em tabela, com ordenação, seleção em lote e a ficha do negócio. Os totais por contato são mantidos por gatilho no banco a partir dos negócios ganhos (migration 0755, com preenchimento do que já existe), sem ação do operador.

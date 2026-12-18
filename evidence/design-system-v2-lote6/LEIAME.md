# Evidência — Design System v2, Lote 6 (Card, Table e tabela do Dashboard)

Mudança **só visual** em `components/ui/card.tsx`, `components/ui/table.tsx` e `.data-table` do Dashboard (`dashboard.css`); ver [docs/design-system/21-card-e-tabela.md](../../docs/design-system/21-card-e-tabela.md). Nenhum número, filtro, fórmula ou permissão foi alterado. Capturas sobre build de produção (`next start`), banco local (baseline atual aplicado, dados de teste), login como `manager`, sem envios a clientes reais. "antes" = código do Lote 5; "depois" = código do Lote 6.

## Inventário de ações (o que precisa continuar igual)

| Controle                                     | Comportamento a preservar                                      | Como foi provado                                      |
| -------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| Card (título, descrição, conteúdo)           | estrutura, atributos repassados, `ref`                         | `components/ui/card-table-v2.test.tsx`                |
| Table (cabeçalho, linhas, células)           | semântica de tabela, cliques de linha, `data-state="selected"` | `card-table-v2.test.tsx` + navegador                  |
| Cabeçalhos com ordenação (Contatos)          | botões de ordenar continuam dentro do cabeçalho                | navegador (Contatos)                                  |
| Linha clicável do Dashboard (`tr.clickable`) | abre a janela de detalhe                                       | mesma marcação; só altura e peso do cabeçalho mudaram |
| Dashboard: valores, abas, período e filtros  | mesmos números                                                 | nenhuma linha de lógica alterada                      |

## Medidas (desktop, navegador)

| Tela                                | Linha antes → depois | Cabeçalho antes → depois |
| ----------------------------------- | -------------------- | ------------------------ |
| Dashboard › Visão geral             | 71px → 71px          | 44px → 44px              |
| Dashboard › Inteligência artificial | 71px → 71px          | 44px → 44px              |
| Dashboard › Atendimento             | 71px → 71px          | 44px → 44px              |
| Contatos (tabela)                   | 57px → 57px          | 40px → 46px              |
| Equipe (tabela)                     | 59px → 59px          | 40px → 44px              |
| Métricas                            | — → —                | 40px → 44px              |

Cabeçalho: 13px peso 600 (antes 13px/450 no Dashboard e 15px/500 nas tabelas do CRM). Respiro horizontal das células 12px. `overflowX = 0` em todas as telas, desktop e 390px.

## Arquivos

Nomes: `antes-` e `depois-` + tela + `-d` (desktop) ou `-m` (390px) + tema.

| Tela                                | Arquivos                                                                                                                                                                                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard › Visão geral             | `antes-dashboard-geral-d-dark.png`, `antes-dashboard-geral-d-light.png`, `antes-dashboard-geral-m-light.png`, `depois-dashboard-geral-d-dark.png`, `depois-dashboard-geral-d-light.png`, `depois-dashboard-geral-m-light.png`                                     |
| Dashboard › Inteligência artificial | `antes-dashboard-ia-d-dark.png`, `antes-dashboard-ia-d-light.png`, `antes-dashboard-ia-m-light.png`, `depois-dashboard-ia-d-dark.png`, `depois-dashboard-ia-d-light.png`, `depois-dashboard-ia-m-light.png`                                                       |
| Dashboard › Atendimento             | `antes-dashboard-atendimento-d-dark.png`, `antes-dashboard-atendimento-d-light.png`, `antes-dashboard-atendimento-m-light.png`, `depois-dashboard-atendimento-d-dark.png`, `depois-dashboard-atendimento-d-light.png`, `depois-dashboard-atendimento-m-light.png` |
| Contatos (tabela)                   | `antes-contatos-d-dark.png`, `antes-contatos-d-light.png`, `antes-contatos-m-light.png`, `depois-contatos-d-dark.png`, `depois-contatos-d-light.png`, `depois-contatos-m-light.png`                                                                               |
| Equipe (tabela)                     | `antes-equipe-d-dark.png`, `antes-equipe-d-light.png`, `antes-equipe-m-light.png`, `depois-equipe-d-dark.png`, `depois-equipe-d-light.png`, `depois-equipe-m-light.png`                                                                                           |
| Métricas                            | `antes-metricas-d-dark.png`, `antes-metricas-d-light.png`, `antes-metricas-m-light.png`, `depois-metricas-d-dark.png`, `depois-metricas-d-light.png`, `depois-metricas-m-light.png`                                                                               |
| Webhooks                            | `antes-webhooks-d-dark.png`, `antes-webhooks-d-light.png`, `antes-webhooks-m-light.png`, `depois-webhooks-d-dark.png`, `depois-webhooks-d-light.png`, `depois-webhooks-m-light.png`                                                                               |
| Campanhas                           | `antes-campanhas-d-dark.png`, `antes-campanhas-d-light.png`, `antes-campanhas-m-light.png`, `depois-campanhas-d-dark.png`, `depois-campanhas-d-light.png`, `depois-campanhas-m-light.png`                                                                         |

## Não verificado

- Telas de tabela sem dado no banco de teste (Webhooks, Campanhas, Auditoria, Propostas, Admin): cobertas só pelo componente compartilhado e pelos testes unitários.
- Aparelho físico.

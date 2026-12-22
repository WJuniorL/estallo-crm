# Card do lead sem medidor de probabilidade

Prova pela tela (build de produção, banco fresco do `baseline.sql`, admin de teste). O lead
"Pedido de Escalação E2E" recebeu um score real em `crm_lead_scores` (41 %, faixa morno, três
fatores) — o caso em que o card antigo desenhava a barra e o tooltip "Morno · 41% …". No card
atual não há barra, porcentagem nem tooltip (0 elementos `role="tooltip"` com o mouse em cima).

- `evidence/card-sem-medidor/card-light.png` — o card, tema claro.
- `evidence/card-sem-medidor/card-dark.png` — o card, tema escuro.
- `evidence/card-sem-medidor/kanban-light.png` — o funil inteiro, tema claro.
- `evidence/card-sem-medidor/kanban-dark.png` — o funil inteiro, tema escuro.

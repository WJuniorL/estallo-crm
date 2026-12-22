# Carregamento das abas

Gerado por `tests/e2e/carregamento-das-abas.spec.ts`, com o servidor atrasado de propósito
(2,5 s por pedido de página). Padrão documentado em `docs/design-system/27-carregamento.md`.

- `evidence/carregamento-das-abas/01-configuracoes-aba-imediata.png` — Configurações: a aba "CRM" fica ativa na hora, sem esperar o servidor.
- `evidence/carregamento-das-abas/02-funil-esqueleto.png` — Configuração do funil: esqueleto no lugar do texto "Carregando…".
- `evidence/carregamento-das-abas/03-funil-abrindo-campos.png` — botão "Abrindo…" desabilitado enquanto a página de Campos carrega.

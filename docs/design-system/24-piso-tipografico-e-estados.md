# 24 — Piso tipográfico e cores de estado (Lote 9)

## Piso de 12px em todo o produto

Nenhum texto do app (`app/` e `components/`, exceto o laboratório `app/design/`) usa menos de 12px. Os 121 usos de `text-[8|9|10|11px]` viraram `text-[12px]`; o contador `.contador-badge` foi para 12px com 20px de altura; os selos de 16px de altura que levavam 12px ganharam `h-5`.

Conferência pela tela: uma varredura de todos os textos visíveis em 17 telas do app (Dashboard, Contatos, Funil, Inbox, Agenda, Tarefas, Agentes, Central, Automações, Webhooks, Auditoria, Campanhas, Configurações, Equipe, Produtos, Análise, Métricas), nos dois temas, não achou fonte menor que 12px.

## Contraste das cores de estado

Medido com a fórmula WCAG sobre a superfície do tema e sobre o fundo tingido de cada estado (`--color-*-bg`).

| Estado     | Texto na superfície (claro / escuro) | Texto no fundo tingido (claro / escuro) | `*-fg` no fundo tingido (claro / escuro) |
| ---------- | ------------------------------------ | --------------------------------------- | ---------------------------------------- |
| Sucesso    | 5,64 / 7,10                          | 4,92 / 4,84                             | 5,66 / 5,64                              |
| Atenção    | 6,07 / 8,05                          | 5,32 / 6,06                             | 5,25 / 4,83                              |
| Erro       | 5,80 / 5,89                          | 4,89 / 4,75                             | 6,50 / **5,3**                           |
| Informação | 5,66 / 8,26                          | 4,88 / 6,06                             | 6,11 / 4,87                              |

Única correção: `--color-error-fg` no tema escuro passou de `#d99182` (4,14:1) para `#e3a193` (4,87:1 sobre a superfície; 5,3 sobre o fundo tingido). O valor está só no `globals.css`; a régua da marca não o espelha.

## O que não mudou

Sombras e navegação já seguem os tokens do pacote (nenhum valor diferia) e não foram alteradas.

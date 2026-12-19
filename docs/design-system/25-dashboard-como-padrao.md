# 25 — O visual do dashboard como padrão (Lote 10)

Decisão do dono do produto: o dashboard (`/app/dashboard`) é a referência visual de toda a plataforma. O dashboard tem CSS próprio (`app/app/dashboard/_components/dashboard.css`, sob `.dash3`); o resto do produto usa `components/ui`. Este lote leva os valores do dashboard para os componentes compartilhados, sem mudar nenhuma ação, prop ou rota.

## O que o dashboard define e onde passou a valer

| Peça                     | Valor do dashboard                                                           | Onde entrou                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Título de página         | Sora 32px, peso 650, espaçamento -0.045em                                    | Classe `.es-page-title` (`estallo-components.css`), aplicada nos 118 `h1` de página. Abaixo de 640px usa 24px |
| Botão                    | 40px, 15px, peso 500; primário 650                                           | `components/ui/button.tsx`. O tamanho `sm` segue em 36px (359 usos em barras e tabelas densas)                |
| Borda de controle        | `--color-border`; ao passar o mouse, borda forte                             | Token `--ui-control-border` (antes `neutral-500`); `--ui-control-border-hover`                                |
| Campo                    | Fundo `#f8fafb` (claro) / `#192b36` (escuro), raio 6px                       | `input.tsx`, `textarea.tsx`, token `--ui-field-bg`                                                            |
| Foco                     | Contorno de 2px na cor de ação, afastado 4px                                 | Botão (`--ui-focus-width`, `--ui-focus-offset`)                                                               |
| Switch                   | Trilho `--color-border`, ligado `#237fa4` no escuro                          | `.es-switch`                                                                                                  |
| Abas                     | Espaço de 32px entre abas                                                    | `tabs.tsx`                                                                                                    |
| Painel/Card              | Sombra `0 4px 16px`                                                          | `card.tsx`                                                                                                    |
| Tabela                   | Cabeçalho `#f8fafb`, célula 12px 20px, bordas 24px nas pontas, hover próprio | `table.tsx`                                                                                                   |
| Selo                     | Sem borda, pares verde/âmbar/azul/rosa/neutro                                | `badge.tsx`                                                                                                   |
| Menus, selects, popovers | Fundo, borda e sombra próprios; opção de 39px; opção ativa azul claro        | `popover`, `dropdown-menu`, `select`, `combobox`, `estallo-selects.css`                                       |
| Controle segmentado ("Valor \| Quantidade") | Trilho com borda, opção de 32px, escolhida em tinta cheia | Componente `components/ui/segmented-control.tsx`, usado em Agenda, Funil (Quadro/Lista e Mês/Semana), Tarefas, Pareamento do WhatsApp, Filtros de contatos (E/OU) e Prospecção |
| Diálogos                 | Cortina com desfoque de 3px e sombra de 64px                                 | `dialog`, `alert-dialog`, `sheet`                                                                             |

Todos os valores nascem como tokens `--ui-*` em `app/estallo-tokens.css`, com paridade entre claro e escuro.

## O que NÃO mudou

- O dashboard continua com o CSS próprio; ele já era a referência.
- Margens da página (32px/40px no dashboard, 24px no resto): `<main>` do `AppShell` é compartilhado com Inbox e Funil, que usam `-m` para sangrar a tela; mexer ali é decisão à parte.
- Checkbox e rádio mantêm a borda forte (`--ui-control-border-strong`), porque o contorno é o único sinal deles.

## Contraste

A borda de campo e de botão agora é a do dashboard (`#e2e7eb` sobre branco, cerca de 1,3:1). É o visual pedido, mas fica abaixo dos 3:1 que as diretrizes de acessibilidade recomendam para contornos de controle; o foco (2px, cor de ação) e o texto continuam acima de 4,5:1.

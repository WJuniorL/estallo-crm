# 17 — Botão, Badge e Switch

Componentes: `components/ui/button.tsx`, `components/ui/badge.tsx`, `components/ui/switch.tsx`. Aparência do Design System Estallo v2.3; API, semântica e comportamento são os do CRM e **não mudam** (props, `asChild`, `type`, `disabled`, `ref`, eventos, `data-state`, `aria-checked`).

## Button

| Variante                | Tokens                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `primary` / `default`   | `--ui-action-bg/fg/hover/active`: azul profundo com texto branco no claro; azul claro com texto escuro no escuro |
| `secondary` / `outline` | `--ui-control-border`, `--ui-control-bg` (secondary) ou transparente (outline), hover `--ui-hover-bg`            |
| `ghost`                 | texto `--ui-link`, hover `--ui-hover-bg`                                                                         |
| `destructive`           | `--ui-action-danger-*` (texto escuro sobre o vermelho claro do tema escuro)                                      |
| `link`                  | só texto, `--ui-link`                                                                                            |

- Raio `md`, peso 600. Foco por `outline` com `--ui-focus`; `secondary` e `outline` usam a borda de interação (doc 26). Pressionado troca o fundo (`--ui-action-active`/`--ui-active-bg`); **não desloca** o botão.
- Desabilitado usa `--ui-disabled-*` (sem depender de opacidade) e continua sem executar.
- Alturas: 44px abaixo de `lg` em todos os tamanhos; de `lg:` em diante, 36 (`sm`), 40 (padrão/`md`), 48 (`lg`) e 40×40 (`icon`). Antes o padrão era 36px no desktop.
- **Espera:** `carregando` (em `Button` e `AlertDialogAction`) gira o ícone e marca `aria-busy` só no botão clicado, mesmo que vários fiquem desabilitados juntos. Todo botão desabilitado por espera leva essa prop. Ver [27 — Carregamento](27-carregamento.md).

## Badge

Raio `sm`, altura mínima 24px, texto 13px (`--ui-text-secondary`), sem quebra de linha. Tons: `success`, `warning`, `error`/`destructive`, `info` com os pares `--ui-*-bg/text/border`; `default` usa `--ui-selected-*`; `neutral`, `secondary` e `outline` mantêm superfície e borda neutras.

⚠️ O contraste do texto de tom sobre `surface-elevated` no tema claro fica em 4,44–4,48:1 (success, info, danger), marginalmente abaixo de 4,5:1; sobre `surface` todos passam. Quem usar badge de tom sobre fundo elevado deve conferir.

## Switch

Classes `.es-switch` / `.es-switch-thumb` aplicadas ao `Root`/`Thumb` do Radix: trilha 40×24, bolinha 16px, cor de ação quando ligado. Abaixo de `lg` ganha uma área de toque invisível de 44×44 (`::after`) sem aumentar a linha. Desabilitado usa `--ui-disabled-*`: ligado e desligado só se distinguem pela posição da bolinha.

Vigiado por `components/ui/primitivas-v2.test.tsx` (contrato funcional) e `tests/unit/estallo-identidade.test.tsx` (contraste do botão de ação e do destrutivo nos dois temas).

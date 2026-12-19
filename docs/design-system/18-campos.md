# 18 — Input, Textarea, Label e Select

Componentes: `components/ui/input.tsx`, `components/ui/textarea.tsx`, `components/ui/label.tsx`, `components/ui/select.tsx`. Aparência do Design System Estallo v2.3; API, semântica e comportamento são os do CRM e **não mudam** (props, `ref`, `name`, `type`, `value`/`onChange`, `aria-invalid`, `disabled`, associação rótulo→campo, `onValueChange`, valor enviado pelo formulário).

## Input e Textarea

- Raio `md`, borda `--ui-control-border`, fundo `--ui-control-bg`, placeholder `--ui-placeholder`, padding horizontal 12px.
- Foco: borda e anel de 1px em `--ui-focus` (no escuro, azul claro). Hover habilitado usa a mesma cor. Inválido (`aria-invalid="true"`): borda e anel em `--ui-danger-border`, inclusive em hover e foco.
- Desabilitado usa `--ui-disabled-bg/fg/border` em vez de opacidade. `readOnly` continua como campo comum.
- **Tamanho de fonte mantém o conserto do Safari do iPhone:** 16px abaixo de `md` (campo com fonte menor que 16px dá zoom na página ao receber foco); de `md` em diante, 15px (`--ui-text-body`, igual ao que já era).
- Altura: 44px abaixo de `lg` (`min-h-11`); de `lg` em diante, 40px no `Input`; a `Textarea` mantém o mínimo de 80px e passa a poder ser redimensionada na vertical. Quem fixa a altura à mão (12 usos) continua com a medida dele.

## Label

15px (`--ui-text-body`), peso 600 (antes 500), linha 1,4 — o `.es-label` do pacote. O `leading-none` saiu. Continua `inline-block`; clicar no rótulo continua levando o foco ao campo.

## Select (Radix)

Mesmo vocabulário visual do Combobox (doc 16): gatilho como o campo (altura 44px abaixo de `lg`, 40px depois; antes 36px), painel com `surface-elevated`, borda de controle e raio `lg`. Na lista, **percorrida ≠ escolhida**: a percorrida ganha contorno `--ui-focus` e fundo de hover; a escolhida ganha `--ui-selected-*`; a desabilitada usa `--ui-disabled-fg`. A marca de seleção fica centralizada na linha. Descrição de opção e título de grupo usam 13px.

Posicionamento, portal, foco, `Esc`, colisão e animação (`ds-painel`) são os do Radix e não foram tocados.

Vigiado por `components/ui/campos-v2.test.tsx` (contrato funcional) e `tests/unit/tailwind-tokens.test.ts`.

# 19 — Diálogo, gaveta, menu, balão, dica e abas

Componentes: `components/ui/{dialog,alert-dialog,sheet,dropdown-menu,popover,tooltip,tabs}.tsx`. Aparência do Design System Estallo v2.3; **comportamento é o do Radix e não muda**: abrir/fechar, `Esc`, clique fora, retorno do foco ao gatilho, travamento de rolagem, portal, posicionamento e colisão, navegação por setas, itens desabilitados e callbacks. As classes de movimento (`ds-modal`, `ds-cortina`, `ds-gaveta`, `ds-painel`) e a centralização do diálogo (`translate-x/y-[-50%]`) ficam como estavam.

## Diálogo, alerta e gaveta

- Cortina com o token `--color-overlay` (antes `bg-black/80`): bem mais leve que antes nos dois temas.
- Superfície `surface`, borda `--ui-control-border`, raio `xl` e sombra `xl` no diálogo e no alerta; a gaveta usa `surface` e `shadow-xl`, sem mexer em largura nem em lado.
- Título de 20px (`--ui-title-md`, antes 18px); descrição de 15px (`--ui-text-body`) em `text-muted`.
- Botão **Fechar**: o alvo de 44px abaixo de `lg` e a posição do ícone foram mantidos; ganhou fundo de hover (`--ui-hover-bg`) e foco por anel `--ui-focus`. No desktop a caixa tem 28px e o ícone não se mexe.
- Não foi aplicada a estrutura em três faixas do pacote (cabeçalho, corpo e rodapé com filetes): isso exige mexer nos ~27 diálogos e fica fora do lote.

## Menu, popover e dica

- Painel de menu e popover: `surface`, borda de controle, raio `lg`, `shadow-lg`.
- Item de menu: texto de 15px; altura mínima 44px abaixo de `lg` e 40px depois (antes ~32px). Cursor de ação (`cursor-pointer`). Hover, foco por teclado e submenu aberto usam `--ui-option-hover`, que nunca pode ter o mesmo valor de `--ui-overlay-bg`; o foco por teclado ganha contorno `--ui-focus`. Desabilitado usa `--ui-disabled-fg`. Rótulo de grupo em 13px; atalho em 12px.
- Dica: `--ui-tooltip-bg/fg`, texto de 13px (antes 12px), raio `md`.

## Abas

Passam de "pílula" (fundo `muted`, aba ativa elevada) para **abas sublinhadas** (`.es-tabs`): fila com filete, aba ativa com 2px `--ui-action-bg` e texto `--ui-link` em peso 600. Altura mínima de 44px abaixo de `lg`; no desktop a altura é a natural (~41px), sem mínimo, para não vencer a altura própria das pílulas do Inbox. A fila continua rolando na horizontal sem barra vertical.

**A troca de aba é imediata**: estado local, com a URL acompanhando por `history.replaceState`. Nunca `router.push` ou `router.replace` no `onValueChange`. Aba que carrega dados leva esqueleto no corpo. Regra completa em [27 — Carregamento](27-carregamento.md).

Vigiado por `components/ui/sobreposicoes-v2.test.tsx` (contrato funcional).

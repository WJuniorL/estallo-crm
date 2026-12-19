# Card do funil (Lote 7)

Aplicação do `14-pipeline.md` do pacote v2.3 ao quadro real (`components/kanban/KanbanCard.tsx`, `StageColumn.tsx`). Nenhuma ação mudou: o nome do lead e o corpo do card abrem o painel, o menu "⋯" não abre, `Ctrl`/`Shift`+clique seleciona e o arraste continua o do `@hello-pangea/dnd`.

## Borda esquerda = cor da etapa

- O card recebe `stageColor` (a cor cadastrada na etapa, `crm_stages.color`) da coluna e desenha uma barra de **4px** (`data-stage-bar`). É a mesma origem do chip do cabeçalho da coluna: ao mover o lead, o card é renderizado na coluna nova e a barra troca junto.
- A cor passa por `normalizarCorDeEtiqueta`; etapa sem cor (ou cor malformada) usa `--color-border-strong`, nunca transparente.
- A cor da etapa não indica prazo, atraso nem responsável. O nome da etapa continua em texto (rodapé do card e cabeçalho da coluna).

## Pendência saiu da borda

Antes a borda de 2px era azul (decisão do agente aguardando) ou âmbar (negócio parado). Agora a faixa ③ do card (`NextActionSlot`, `ReactivationSlot`, "Sem resposta há…") ganha um fundo tingido: `bg-accent-soft` para decisão do agente, `bg-warning-bg` para negócio parado ou proposta de retomada. O texto e os botões da faixa já diziam o que fazer; a cor só reforça. `data-pendencia="accent|warning"` marca a faixa para testes.

## Escala e piso de 12px

A regra `.funil-compacto` (letras um degrau menores só no quadro, 17/10/2026) foi removida: o quadro usa a escala do produto (13px para metadados, 15px para corpo). Os `text-[10px]` e `text-[11px]` de `components/kanban/` subiram para 12px. Medido pela tela, nos dois temas: o menor texto visível do quadro é 12px.

Efeito colateral aceito: os cards ficam um pouco mais altos e cabem menos por tela.

Vigiado por `components/kanban/KanbanCard.test.tsx`.

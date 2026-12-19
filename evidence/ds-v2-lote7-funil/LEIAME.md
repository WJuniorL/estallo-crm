# Lote 7 — card do funil

Provas pela tela (build de produção, Supabase local, usuário gerente, funil de teste com leads em seis etapas).

- `funil-quadro-light.png` e `funil-quadro-dark.png`: quadro com a borda de 4px na cor de cada etapa; a faixa "Sem resposta há 33h" aparece tingida de âmbar.
- `painel-do-lead-light.png`: clicar no nome do lead abre o painel; a trilha de etapas usa as mesmas cores.
- `menu-do-card-light.png`: o menu "⋯" abre sem abrir o painel (Editar, Responsável, Marcar como ganho, Marcar como perdido, Mover de funil, Excluir).
- `medidas.json`: cor da barra de cada card igual à do chip da etapa (5 cores, 30 cards), largura 4px, menor fonte 12px nos dois temas, painel abre com o nome e fecha com Esc, menu não abre painel, `Ctrl`+clique seleciona sem abrir.

Não provado pela tela: a faixa azul de decisão do agente (sem proposta do agente no banco de teste; coberta por `components/kanban/KanbanCard.test.tsx`), arraste entre colunas e toque em aparelho.

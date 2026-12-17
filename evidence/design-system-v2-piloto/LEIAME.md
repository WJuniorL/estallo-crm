# Lote 1 (piloto) — Combobox no Design System v2

Provas sobre o código final (`feat/ds-v2-piloto-combobox`, base `ee008d83b0`). Capturas `depois-*` (editor de Automações) e `camadas-*` (bordas, Dialog, Sheet, teclado simulado), claro/escuro, desktop e 390px.

## Inventário de ações — evidência

| Controle | Evidência |
| --- | --- |
| Gatilho (busca tolerante, limpa condições) | e2e `automacoes-pagina` (busca "contato novu" acha o gatilho); `combobox.test` |
| Adicionar ação | tela: abrir+Enter = 0 ações; Esc preserva e devolve foco; seta+Enter = 1; duplo clique real = 1 |
| Se esta ação falhar, Condições, Etapa, Valor | `rule-editor-preserva-config-ao-salvar`, `add-tag-destino`, `apply-task-plan` (unit); e2e `automacao-diz-a-verdade` |
| Filtros Situação/Categoria/Histórico, Testar negócio | e2e `automacoes-pagina`, `automacoes-retencao` (verdes); sem chamada de escrita nos filtros |
| Salvar rascunho + recarregar | e2e `automacoes-pagina` (cria, salva, liga, reabre) |

## Aceite adicional

- Contraste (`getComputedStyle`): texto 4,83–11,71:1 no claro e 6,72–9,86:1 no escuro; borda 4,61–7,41:1 (meta 4,5 / 3).
- Dialog e Sheet reais: 1º Esc fecha só a lista e mantém o foco no campo; 2º Esc fecha a camada; escolher grava o valor.
- Bordas (topo, rodapé, laterais) a 1280 e 390px: caixa sempre dentro da janela. Busca em toque: 16px.

## Não verificado / limitações

- Sem capturas "antes" (não foi feito build da base); a contenção das outras telas se apoia no diff: só `combobox.tsx` mudou, e os CSS novos usam classes `.es-*` e tokens `--ui-*` inéditos.
- Teclado móvel físico: só simulado (altura visível reduzida a 420px).
- Dialog/Sheet foram provados em página temporária local (fora do commit); nenhuma tela real usa o select assim hoje.
- Suíte unitária inteira: não rodada local (lenta no Windows); vale o CI. Recorte local: 41 arquivos / 445 testes verdes.
- Os e2e rodam no Windows com um preload local para `npx` (as specs chamam `execFileSync("npx")`); sem alteração no repositório.

## Capturas

Editor de Automações (select de gatilho):

- ![desktop light fechado](depois-desktop-light-fechado.png)
- ![desktop light aberto](depois-desktop-light-aberto.png)
- ![desktop light busca](depois-desktop-light-busca.png)
- ![desktop light sem-resultado](depois-desktop-light-sem-resultado.png)
- ![desktop dark fechado](depois-desktop-dark-fechado.png)
- ![desktop dark aberto](depois-desktop-dark-aberto.png)
- ![desktop dark busca](depois-desktop-dark-busca.png)
- ![desktop dark sem-resultado](depois-desktop-dark-sem-resultado.png)
- ![390 light fechado](depois-390-light-fechado.png)
- ![390 light aberto](depois-390-light-aberto.png)
- ![390 light busca](depois-390-light-busca.png)
- ![390 light sem-resultado](depois-390-light-sem-resultado.png)
- ![390 dark fechado](depois-390-dark-fechado.png)
- ![390 dark aberto](depois-390-dark-aberto.png)
- ![390 dark busca](depois-390-dark-busca.png)
- ![390 dark sem-resultado](depois-390-dark-sem-resultado.png)
- ![editor após adicionar ações](depois-editor-claro.png)

Bordas, Dialog, Sheet e teclado simulado:

- ![camadas-1280-borda-base-dir](camadas-1280-borda-base-dir.png)
- ![camadas-1280-borda-base](camadas-1280-borda-base.png)
- ![camadas-1280-borda-topo-dir](camadas-1280-borda-topo-dir.png)
- ![camadas-1280-borda-topo](camadas-1280-borda-topo.png)
- ![camadas-1280-dialog-aberto](camadas-1280-dialog-aberto.png)
- ![camadas-1280-sheet-aberto](camadas-1280-sheet-aberto.png)
- ![camadas-390-borda-base-dir](camadas-390-borda-base-dir.png)
- ![camadas-390-borda-base](camadas-390-borda-base.png)
- ![camadas-390-borda-topo-dir](camadas-390-borda-topo-dir.png)
- ![camadas-390-borda-topo](camadas-390-borda-topo.png)
- ![camadas-390-dialog-aberto](camadas-390-dialog-aberto.png)
- ![camadas-390-sheet-aberto](camadas-390-sheet-aberto.png)
- ![camadas-390-teclado-simulado](camadas-390-teclado-simulado.png)

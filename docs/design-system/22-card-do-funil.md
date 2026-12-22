# Funil: cabeçalho, coluna e card (v2.4)

Aplicação do protótipo `Estallo-Funil-v14` ao quadro real. Escopo: **só o interior da página do funil** (do cabeçalho com o nome do funil até a base do quadro ou da tabela). Menu lateral e topo não fazem parte. Nenhuma ação mudou: clicar no nome ou no avatar abre o painel do lead, o menu "⋯" do card guarda todas as ações, `Ctrl`/`Shift`+clique seleciona, e o arraste continua o do `@hello-pangea/dnd`. Se este documento e o protótipo divergirem, valem o código (funcionalidade), este documento (layout) e o `README.md` (tokens).

Arquivos: `app/app/pipelines/[id]/_client.tsx` (cabeçalho), `components/kanban/{FilterBar,FiltrosDoFunil,StageColumn,KanbanCard,KanbanBoard,ListaDoFunil}.tsx`.

## Cabeçalho em uma linha (controles de 40px)

- **Esquerda:** nome do funil (seletor, quando há mais de um), botão fixar/desafixar (só ícone, com dica), separador vertical, quantidade de leads e valor total do que está na tela (por moeda, a mesma régua do total da coluna). Sem cartões nem moldura.
- **Direita:** busca, Filtros, Ordenar, alternância Quadro/Lista, menu "⋯" (Importar, Exportar) e o botão primário "Novo Lead".
- **Responsividade progressiva:** Filtros, Ordenar e Quadro/Lista perdem o rótulo abaixo de `xl` e ficam só com o ícone (nome acessível e dica mantidos); a busca encolhe; o resumo (quantidade e valor) some abaixo de `lg` e passa para o topo do menu "⋯"; "Novo Lead" vira só o ícone "+" abaixo de `sm`. Em telas estreitas a linha quebra, e nenhuma função some.

## Coluna da etapa

- Largura 322px (no celular, 85vw), intervalo de 14px entre colunas, rolagem vertical própria e cabeçalho sempre visível.
- Cabeçalho: bolinha de 10px com a **cor da etapa** (única presença dessa cor), nome (editável por quem é gerente ou mais), contador discreto e botão "+" (adiciona lead na etapa). O valor total da etapa fica logo abaixo do nome. A caixa "selecionar a etapa" aparece ao passar o mouse.
- Moldura de 1px neutra (`--color-border`), raio 18px, padding de 10px e **fundo transparente**. Arrastar sobre a etapa tinge levemente o fundo.
- Barras de rolagem finas (6px visíveis), trilha transparente e indicador arredondado em cinza neutro — regra global em `app/globals.css`.

## Card

1. Avatar circular do **lead** (34px; foto do contato ou iniciais; sem borda colorida), nome (15px, peso 800, até 2 linhas) e menu "⋯" com todas as ações.
2. Etiquetas à esquerda e valor à direita (a linha some quando não há nenhum dos dois).
3. Faixa de pendência (proposta do agente, retomada, "sem resposta há…") com fundo semântico suave, e a última mensagem da conversa.
4. Rodapé separado por linha fina: à esquerda ícone de usuário + "Responsável · Nome" (12px, secundário, **sem avatar**; "Sem responsável" quando vazio); à direita relógio + tempo na etapa e o ícone de chat (Phosphor) que abre a conversa no chat suspenso. O nome da etapa não se repete no card.

Proibido: barra ou borda colorida permanente, cor da etapa como preenchimento, dois avatares, borda de hover em elementos internos, Lima ou verde funcional em texto e ícone do card, dados fictícios. O destaque do card selecionado é o anel `--color-accent`.

## Modo lista

Tabela com Seleção, Lead, Contato, Etapa (bolinha + nome), Responsável, Valor, Tags e Criado em; cabeçalho fixo; ordenação por coluna; carregamento de 100 em 100. Alternar Quadro/Lista preserva busca e filtros, que são da página.

## Bordas de interação

Valem as regras do `26-bordas-de-interacao.md`: só em botões com borda, busca, campos em foco e seletores. Nunca em nomes, avatares, ícones sem borda, elementos internos do card, linhas da tabela ou molduras.

## Carregamento

O quadro carrega com colunas-esqueleto (mesma largura e moldura das reais, `data-testid="quadro-carregando"`), sem deslocar o layout quando os dados chegam. Etapa vazia, funil sem lead, busca sem resultado e erro de carregamento têm mensagens próprias.

Vigiado por `components/kanban/KanbanCard.test.tsx`.

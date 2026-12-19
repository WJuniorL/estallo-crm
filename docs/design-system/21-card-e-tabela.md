# 21 — Card e Tabela (Lote 6)

Componentes: `components/ui/card.tsx`, `components/ui/table.tsx` e a tabela do Dashboard (`.data-table` em `app/app/dashboard/_components/dashboard.css`). Só aparência; estrutura semântica, props, `ref` e eventos não mudam.

## Card

O `Card` do CRM já tinha a geometria do `.es-card` (borda, raio `lg`, `shadow-xs`, `surface`), então só dois ajustes:

- `CardTitle`: fonte de títulos (Sora, `--ui-font-title`) em `--ui-title-sm` (16px), peso 600.
- `CardDescription`: `--ui-text-secondary` (13px; antes 14px).

O Dashboard tem painéis e KPIs (`.panel`, `.metric`) que já seguem a mesma estrutura do pacote (cabeçalho `20px 24px 0`, KPI em Sora 32px, rótulo 15px, rodapé 13px); não foram tocados.

## Tabela

| Parte               | Antes                                      | Depois                                                                                      |
| ------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Linha do corpo      | altura do conteúdo (~37px)                 | mínimo de `--ui-table-row` (56px), cresce com o conteúdo                                    |
| Cabeçalho           | 14px, peso 500, `muted-foreground`, `h-10` | 13px (`--ui-text-secondary`), peso 600, `text-muted`, fundo `surface-elevated`, `px-4 py-3` |
| Célula              | `p-2`                                      | `px-4 py-2`                                                                                 |
| Texto               | `text-sm`                                  | `--ui-text-body` (15px), `tabular-nums`                                                     |
| Hover / selecionada | `muted/50` / `muted`                       | `--ui-hover-bg` / `--ui-selected-bg`                                                        |
| Borda da linha      | cor padrão                                 | `border-border`                                                                             |

No Dashboard, `.data-table` ganha a linha mínima de 56px e o cabeçalho em peso 600 (era 450). Os números, filtros e fórmulas não mudam.

O respiro horizontal das células é o do pacote, 16px (`px-4`). Decisão do dono do produto: manter 16px e liberar largura tirando as três ações da linha de Contatos (conversa, editar, excluir) de ícones soltos e juntando-as num menu "⋯" (`DropdownMenu`), com as mesmas ações, condições e permissões. Foi a única mudança funcional do lote, pedida de forma explícita.

Não aplicado: o contêiner `.es-table-wrap` (borda e raio próprios), porque as tabelas do CRM vivem dentro de `Card`s e teriam borda dupla; a rolagem horizontal contida continua a do `Table`.

Vigiado por `components/ui/card-table-v2.test.tsx`.

## Tabela de Contatos: colunas fixas e filtros

Pedido explícito do dono do produto, posterior ao Lote 6.

- **Colunas de largura fixa** (`table-fixed` + `<colgroup>`, mínimo de 1092px, com rolagem horizontal contida abaixo disso). A largura não depende do conteúdo, do filtro nem da ordenação; o que não cabe vira reticências, inclusive o nome. Nome, e-mail, telefone e tags mostram o texto completo no `title`.
- **Colunas:** Nome, E-mail, Telefone, Tags, Valor já gasto, Ticket médio, Último ganho, Ações. Status e Última atividade saíram; os selos de estado (Anonimizado, Bloqueado, Pessoal, Cliente) ficam ao lado do nome, e "Ativo" deixou de aparecer.
- **Ordenação:** só Nome, Valor já gasto, Ticket médio e Último ganho. E-mail e telefone não ordenam. A ordem padrão continua sendo a da última atividade, sem coluna visível.
- **Valor já gasto / Ticket médio / Último ganho** vêm de `contacts.won_total_cents`, `won_avg_cents` e `last_won_at`, mantidos por gatilho a partir dos negócios `won` (migration 0755). Ticket médio divide só pelos ganhos com valor. A moeda é a da organização; negócios em moedas diferentes não são convertidos.
- **Filtros** (`components/contacts/FiltrosDeContatos.tsx`): um botão "Filtros" abre um painel lateral com tags (uma ou mais, com E/OU), origens, "última compra de X até Y dias", campos personalizados de texto, seleção, sim/não e múltipla escolha, e "Só pessoais". O botão mostra quantos filtros estão ativos.
- **Menu da linha:** ganhou "Desmarcar pessoal", para gerente e dono.

No funil, a visão Calendário deu lugar à **Lista** (`components/kanban/ListaDoFunil.tsx`): a mesma tabela fixa, com os negócios do funil, ordenação, seleção em lote e a ficha do negócio.

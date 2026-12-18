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
| Cabeçalho           | 14px, peso 500, `muted-foreground`, `h-10` | 13px (`--ui-text-secondary`), peso 600, `text-muted`, fundo `surface-elevated`, `px-3 py-3` |
| Célula              | `p-2`                                      | `px-4 py-2`                                                                                 |
| Texto               | `text-sm`                                  | `--ui-text-body` (15px), `tabular-nums`                                                     |
| Hover / selecionada | `muted/50` / `muted`                       | `--ui-hover-bg` / `--ui-selected-bg`                                                        |
| Borda da linha      | cor padrão                                 | `border-border`                                                                             |

No Dashboard, `.data-table` ganha a linha mínima de 56px e o cabeçalho em peso 600 (era 450). Os números, filtros e fórmulas não mudam.

O pacote usa 16px de respiro horizontal nas células; o CRM usa 12px (`px-3`), porque com 16px as colunas de Contatos ficavam estreitas e nomes e "Última atividade" quebravam em duas linhas.

Não aplicado: o contêiner `.es-table-wrap` (borda e raio próprios), porque as tabelas do CRM vivem dentro de `Card`s e teriam borda dupla; a rolagem horizontal contida continua a do `Table`.

Vigiado por `components/ui/card-table-v2.test.tsx`.

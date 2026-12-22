# 02 — Paleta Estallo

Origem: `Estallo-Design-System_CORRETO-atualizado.html`, seções "Paleta de cor" e "Tokens e tema", conforme [README](README.md). As cores da marca não são substituídas por preferências da organização. Troca de paleta e logo: dezembro de 2026; só cor e logo mudaram, sem alterar fonte, espaçamento, raio, layout ou comportamento.

## Cores da marca

| Cor oficial     | Hex       | Papel                                                                          |
| --------------- | --------- | ------------------------------------------------------------------------------ |
| Obsidiana       | `#01000F` | Fundo do tema escuro, texto no claro e palavra do logotipo em fundo claro      |
| Lima            | `#ACFA04` | **Discreto.** Detalhe pequeno: sublinhado de aba e barra lateral do item ativo |
| Verde funcional | `#435F00` | Ação: botões e balões enviados (tema claro)                                    |

Regras do Lima: só em detalhe pequeno (sublinhado, barra lateral) e no símbolo da marca. Nunca em texto, ícone, contorno (foco incluído), botão, balão de chat ou fundo, nos dois temas. O token é `--color-signal`. Exceção: a borda de interação sobre superfície escura ([26](26-bordas-de-interacao.md)).

O menu lateral é Obsidiana nos dois temas; o item ativo é neutro (`#292940`) com a barra Lima.

**Decisão do dono (21/12/2026), que se sobrepõe ao DS:** no tema escuro, `accent-text` e `ring` são neutros (o DS os definia como Lima).

## Rampa de ação (`--color-accent-*`)

| Degrau | Hex       | Origem                                       |
| ------ | --------- | -------------------------------------------- |
| 50     | `#F6FFE3` | **Derivado** (preenche lacuna)               |
| 100    | `#EBEBF4` | **Derivado**: é o `accent-soft` neutro do DS |
| 200    | `#DFFF99` | **Derivado**                                 |
| 300    | `#C4FF45` | DS                                           |
| 400    | `#B8FC24` | **Derivado**                                 |
| 500    | `#ACFA04` | DS (Lima)                                    |
| 600    | `#82B902` | **Derivado**                                 |
| 700    | `#587800` | DS (ação no escuro)                          |
| 800    | `#435F00` | DS (Verde funcional, ação no claro)          |
| 900    | `#314700` | DS (hover no claro)                          |
| 950    | `#1D2B00` | **Derivado**                                 |

Os degraus derivados só preenchem lacunas da rampa de 11 degraus que `extrairRegua()` exige. Nenhum deles altera a aparência de algo que use um degrau definido no DS.

## Papéis nos dois temas (todos do DS, salvo indicação)

| Papel                | Claro                       | Escuro                                                       |
| -------------------- | --------------------------- | ------------------------------------------------------------ |
| `bg`                 | `#F5F5FA`                   | `#01000F`                                                    |
| `surface`            | `#FFFFFF`                   | `#111022`                                                    |
| `surface-elevated`   | `#EBEBF4`                   | `#1B1B31`                                                    |
| `text`               | `#161627`                   | `#F5F5FA`                                                    |
| `text-muted`         | `#57576C`                   | `#C5C5D7`                                                    |
| `text-subtle`        | `#626276`                   | `#ADADC5`                                                    |
| `border`             | `#DDDDE7`                   | `#36364E`                                                    |
| `border-strong`      | `#818199`                   | `#9494AD`                                                    |
| `accent`             | `#435F00` (800)             | `#587800` (700)                                              |
| `accent-hover`       | `#314700` (900)             | `#435F00` (800)                                              |
| `accent-text`        | `#435F00`                   | `#F5F5FA` (decisão do dono)                                  |
| `accent-soft`        | `#EBEBF4`                   | `rgba(167, 172, 221, 0.16)` (≙ `#292940` sobre a superfície) |
| `ring` (foco)        | `#435F00`                   | `#C5C5D7` (decisão do dono)                                  |
| `success`            | `#216B40` / fundo `#E4F2E7` | `#A4DFB4` / `#1D4432`                                        |
| `warning`            | `#92500B` / fundo `#FFF2DC` | `#FFD091` / `#503A23`                                        |
| `error`              | `#A72B36` / fundo `#FCE9EA` | `#FFAAB1` / `#512D39`                                        |
| `info`               | `#315B78` / fundo `#E6EDF3` | `#AED3F0` / `#203747`                                        |
| `disabled`           | `#626276` / `#E9E9F0`       | `#BDBDD0` / `#323247`                                        |
| `chart-1`, `chart-2` | `#535A85`, `#587800`        | `#ACAFCF`, `#587800`                                         |

Neutros (`--color-neutral-*`) ancorados nesses papéis. **Do DS:** 50, 100, 200, 400, 500, 600 e 900 no claro; 50, 100, 200, 300, 400, 600, 700, 800 e 900 no escuro. **Derivados:** 300, 700 e 800 no claro (`#BDBDD0`, `#3F3F55`, `#2B2B40`) e 500 e 950 no escuro (`#626276`, `#000000`).

## Tokens operacionais e contraste

Componentes consomem tokens semânticos de `app/globals.css`, não hex literais. Verde funcional `#435F00` sobre branco: 7,30:1; sobre `#F5F5FA`: 6,72:1; sobre `#EBEBF4`: 6,16:1. O tema escuro tem tokens próprios; não inverter cores automaticamente. Verificar ao menos 4,5:1 para texto normal e 3:1 para texto grande e elementos gráficos relevantes. Texto sobre fundo de ação (`--color-accent-fg`) é sempre branco, nos dois temas.

Combinar cor com rótulo, ícone ou forma para indicar estados. Verde funcional comunica ação; o Lima só marca.

## Gradientes e composição

Gradientes e grafismos de marca são opcionais em apresentação e acesso, nunca nas telas operacionais, e usam apenas as cores desta paleta.

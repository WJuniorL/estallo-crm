# Design System Estallo — padrão do Estallo CRM

**Status: vigente. Revisão: 20/12/2026 (troca de paleta e logo).** O Design System da Estallo é a única referência visual do produto. Vale para todas as telas novas e próximos redesenhos; não existe um padrão diferente para módulos internos.

## Origem e precedência

A referência fornecida pelo proprietário é o **Estallo Design System** (`Estallo-Design-System_CORRETO-atualizado.html`, seções "Paleta de cor" e "Tokens e tema") e o kit **ESTALLO · Identidade refinada** (26 variações de logo, em `docs/brand/kit/`). Seus fundamentos estão registrados neste conjunto de documentos para que o desenvolvimento não dependa dessa pasta local.

Este conjunto aplica o Brand System ao CRM, sob a doutrina de `CLAUDE.md`. Specs, planos, handoffs e exemplos antigos não podem restaurar escolhas visuais herdadas. Seus contratos técnicos, permissões e jornadas continuam válidos dentro de seu escopo.

## Padrão obrigatório

- Marca fixa Estallo CRM com símbolo e logotipo oficiais. A empresa ativa é contexto da conta, sem substituir a identidade da plataforma.
- Sora para títulos, Manrope para leitura e controles, JetBrains Mono para dados técnicos.
- Obsidiana `#01000F`, Lima `#ACFA04` e Verde funcional `#435F00`. Verde funcional para ação (botões, balões enviados); Obsidiana para texto e fundo escuro; temas claro e escuro com contraste verificado. Valores, papéis e a lista dos degraus derivados: [02 — Paleta](02-palette-estallo.md).
- **O Lima é discreto**: só em detalhe pequeno (sublinhado de aba, barra lateral do item ativo) e no símbolo da marca. Nunca em texto, ícone, botão, balão de chat ou fundo, nos dois temas; em contorno, só como borda de interação sobre superfície escura. Token: `--color-signal`.
- **Borda de interação**: hover e foco de quem já tem contorno usam 1px a 60%, verde funcional no claro e Lima no escuro. Não criar contorno onde não havia. [26 — Bordas de interação](26-bordas-de-interacao.md).
- **Carregamento**: toda página, aba e ação nova mostra que está respondendo. Toda página com o próprio `loading.tsx` (o da pasta de cima não vale), aba trocada na hora (sem ir ao servidor), botão que navega ou grava fica ocupado. [27 — Carregamento](27-carregamento.md).
- Menu lateral Obsidiana nos dois temas; item ativo neutro (`#292940`) com barra Lima.
- Texto sobre fundo de ação (`--color-accent-fg`) é **sempre branco**, nos dois temas. A regra vale para qualquer fundo de ação, não só o token: cor dinâmica de etiqueta ou de etapa passa por `frenteSobreCor()` em `lib/branding/contraste.ts`. Nos tons pastel (`accent-50…200`, `bg-accent-soft`) o texto segue escuro. Não usar `hover:bg-accent` como realce neutro: para isso, `bg-surface-elevated`.
- Logo: use os SVGs de `public/assets/marca/` como vieram (são cópias do kit refinado, em `docs/brand/kit/`). Fundo claro usa a **oliva e lima** (27/28/29: barras `#435F00`, traço diagonal `#ACFA04`, palavra `#01000F`); fundo escuro usa a **colorida · texto branco** (barras Lima, raio oliva, palavra branca). Nunca a versão Lima nem a colorida de barras Lima sobre branco. Não recolorir, girar, deformar nem refazer a palavra. O descritor "CRM" é texto ao lado do logotipo, nunca desenhado no SVG.
- Layout claro, hierarquia consistente, respiro e densidade adequada ao atendimento.
- Gradientes e grafismos de marca são permitidos em composição, só com as cores da paleta e sem prejudicar leitura ou operação.
- Componentes compartilhados, tokens semânticos e acessibilidade; nenhuma tela cria uma identidade própria.

## Documentos

| Documento                                                                    | Uso                                                  |
| ---------------------------------------------------------------------------- | ---------------------------------------------------- |
| [00 — Overview](00-overview.md)                                              | Princípios e escopo                                  |
| [01 — Fundamentos](01-foundation-tokens.md)                                  | Espaçamento, raio, sombra e camadas                  |
| [02 — Paleta Estallo](02-palette-estallo.md)                                 | Cores oficiais, papéis e contraste                   |
| [03 — Tipografia](03-typography.md)                                          | Fontes e hierarquia                                  |
| [04 — Densidade](04-density-aerada.md)                                       | Leitura e responsividade                             |
| [05 — Iconografia](05-iconography-phosphor.md)                               | Convenção de ícones do CRM                           |
| [06 — Componentes](06-components.md)                                         | Estados e composição                                 |
| [07 — Movimento](07-motion-language.md)                                      | Transições e redução de movimento                    |
| [08 — Voz e tom](08-voice-and-tone.md)                                       | Linguagem e microcopy                                |
| [09 — Anti-patterns](09-anti-patterns.md)                                    | Escolhas que violam o padrão                         |
| [16 — Select com busca](16-selects.md)                                       | Combobox: estilo e contrato                          |
| [17 — Botão, Badge e Switch](17-botoes-badges-switches.md)                   | Variantes, tokens e tamanhos                         |
| [18 — Input, Textarea, Label e Select](18-campos.md)                         | Campos, estados e lista do select                    |
| [19 — Diálogo, gaveta, menu, balão, dica e abas](19-sobreposicoes-e-abas.md) | Sobreposições e abas                                 |
| [20 — Selects nos formulários](20-selects-nos-formularios.md)                | Combobox como select de formulário                   |
| [21 — Card e Tabela](21-card-e-tabela.md)                                    | Card, KPI e tabela                                   |
| [22 — Card do funil](22-card-do-funil.md)                                    | Cabeçalho, coluna, card e lista do funil (v14)       |
| [24 — Piso tipográfico e estados](24-piso-tipografico-e-estados.md)          | Piso de 12px e contraste das cores de estado         |
| [25 — Dashboard como padrão](25-dashboard-como-padrao.md)                    | O visual do dashboard nos componentes compartilhados |
| [23 — Notificações, Inbox e composer](23-notificacoes-e-inbox.md)            | Sino, Central, toasts, bolhas e composer             |
| [26 — Bordas de interação](26-bordas-de-interacao.md)                        | Hover e foco: onde há e onde não há borda            |
| [27 — Carregamento](27-carregamento.md)                                      | Esqueleto, aba imediata e botão ocupado              |
| [28 — Páginas de Configurações](28-paginas-de-configuracao.md)                | Índice de seções, grupos, linhas e largura           |
| [Fluxos de tela](screen-flow/README.md)                                      | Jornadas, estados e acessibilidade                   |

## Implementação e escopo atual

Tokens do produto: `app/globals.css`. Espelho runtime verificado por teste: `lib/branding/regua-do-produto.ts`. Fontes locais: `app/layout.tsx` e `app/fonts/`. Identidade fixa: `lib/branding/plataforma.ts`. Geometria oficial: `lib/branding/desenho.ts`. Navegação: `lib/navigation/registry.ts`.

A primeira etapa aplicou identidade, acesso, navegação e apresentação dos planos. O redesenho completo de Inbox, kanban, dashboard e demais módulos é progressivo, sempre sob este mesmo padrão. Isso não significa que todas as telas já passaram por revisão visual.

O laboratório em `app/design/` contém experimentos herdados e não é fonte normativa. Não copiar seus seletores de paleta, fontes alternativas ou valores visuais para o produto. A adaptação dessa vitrine é pendente.

Mudanças de identidade devem atualizar a documentação e os tokens correspondentes, com prova visual nos dois temas e em mobile. Histórico e atribuição upstream são preservados no Git.

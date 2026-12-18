# Evidência — Design System v2, Lote 5 (selects nativos → seletor com busca)

Troca dos 60 `<select>` nativos de `app/` e `components/` pelo `Combobox` (`components/ui/combobox.tsx`), em seis partes (A a F; ver [docs/design-system/20-selects-nos-formularios.md](../../docs/design-system/20-selects-nos-formularios.md)). Capturas sobre build de produção (`next start`), banco local fresco, login como `manager` (elevado a `admin` só no banco local de teste, durante a captura de Conversões e Segurança, e devolvido a `manager` depois), sem envios a clientes reais. "antes" = código do Lote 4; "depois" = código do Lote 5 inteiro.

## Inventário de ações (o que precisa continuar igual)

| Controle                                                                | Comportamento a preservar                                                                 | Como foi provado                                                                                                      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Filtros de Conversões › Histórico (período, status, evento, plataforma) | formulário GET: o valor escolhido vai na URL pelo `name`; "Todos" = valor vazio           | teste do Combobox (envio por `name`, valor vazio) + navegador                                                         |
| Selects de regras de conversão (Google/Meta) e formulário Google        | `id` do rótulo, valor gravado igual, ações por etapa                                      | `tests/unit/conversoes-formularios.test.tsx`                                                                          |
| Nível mínimo de MFA                                                     | grava o mesmo papel; desabilitado enquanto salva                                          | `tests/e2e/mfa-opcional.spec.ts` (interação ajustada)                                                                 |
| Campanha: número, funil, etapa, agente                                  | trocar o funil zera a etapa; etapa desabilitada sem funil; opções vazias = padrão         | navegador + leitura do código (mesma lógica, só o controle mudou)                                                     |
| Agenda: canal do lembrete, dono, categoria, local, unidade              | `name`/`defaultValue` no PATCH; canal indisponível preservado; desabilitado fora do envio | `tres-estados-da-lista.test.tsx`, `DiasBloqueados.test.tsx`, `agenda-tipos-de-agendamento.spec.ts`                    |
| Prospecção (4 campos obrigatórios)                                      | impede enviar sem escolha, foco no campo                                                  | teste do Combobox (`required`) + `prospecting-agent-dialog.test.tsx`                                                  |
| Inbox: canal, ordem, combinar tags, modelo da janela fechada            | só aplica no "Aplicar filtros"; envio do modelo igual                                     | `inbox-filters-scope`, `inbox-ordem-das-abas-2498`, `inbox-filtro-de-tags-no-popover`, `JanelaFechadaAviso*.test.tsx` |
| Funil: "Adicionar campo ao filtro"                                      | age ao confirmar e volta vazio                                                            | leitura do código (`semValorSelecionado`)                                                                             |
| Propostas, Conexões, IA, Cobrança, Admin                                | mesmas opções e valores                                                                   | testes unitários de cada tela ajustados só na interação                                                               |

## Medidas (navegador, mesma tela antes/depois)

Altura do controle: desktop 36–42px → **40px**; celular 36–42px → **44px** (alvo de toque). Fonte 15px (no Inbox, 12px → 15px). `overflowX = 0` em todas as telas, desktop e 390px.

| Tela                   | Antes (desktop) | Depois (desktop) |
| ---------------------- | --------------- | ---------------- |
| Conversões › Histórico | 41px            | 40px             |
| Campanha nova          | 36px            | 40px             |
| Agenda › tipos         | 41–42px         | 40px             |
| Segurança              | 36px            | 40px             |
| Inbox › filtros        | 37px, 12px      | 40px, 15px       |

## Arquivos

Nomes: `antes-` e `depois-` + tela + `-d` (desktop) ou `-m` (390px) + tema; `-lista-` é a lista aberta (só existe depois: a lista nativa do navegador não é capturável).

| Tela                                                                         | Arquivos                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Configurações › Conversões › Histórico de envios (4 filtros, formulário GET) | `antes-conversoes-historico-d-dark.png`, `antes-conversoes-historico-d-light.png`, `antes-conversoes-historico-m-light.png`, `depois-conversoes-historico-d-dark.png`, `depois-conversoes-historico-d-light.png`, `depois-conversoes-historico-lista-dark.png`, `depois-conversoes-historico-lista-light.png`, `depois-conversoes-historico-m-light.png` |
| Campanhas › Nova campanha (número, funil, etapa, agente)                     | `antes-campanha-nova-d-dark.png`, `antes-campanha-nova-d-light.png`, `antes-campanha-nova-m-light.png`, `depois-campanha-nova-d-dark.png`, `depois-campanha-nova-d-light.png`, `depois-campanha-nova-lista-dark.png`, `depois-campanha-nova-lista-light.png`, `depois-campanha-nova-m-light.png`                                                         |
| Agenda › tipos de agendamento (formulário de novo tipo)                      | `antes-agenda-tipos-d-dark.png`, `antes-agenda-tipos-d-light.png`, `antes-agenda-tipos-m-light.png`, `depois-agenda-tipos-d-dark.png`, `depois-agenda-tipos-d-light.png`, `depois-agenda-tipos-lista-dark.png`, `depois-agenda-tipos-lista-light.png`, `depois-agenda-tipos-m-light.png`                                                                 |
| Configurações › Segurança (nível mínimo de MFA)                              | `antes-seguranca-d-dark.png`, `antes-seguranca-d-light.png`, `antes-seguranca-m-light.png`, `depois-seguranca-d-dark.png`, `depois-seguranca-d-light.png`, `depois-seguranca-lista-dark.png`, `depois-seguranca-lista-light.png`, `depois-seguranca-m-light.png`                                                                                         |
| Inbox › popover Filtrar conversas (canal, ordem)                             | `antes-inbox-filtros-d-dark.png`, `antes-inbox-filtros-d-light.png`, `antes-inbox-filtros-m-light.png`, `depois-inbox-filtros-d-dark.png`, `depois-inbox-filtros-d-light.png`, `depois-inbox-filtros-lista-dark.png`, `depois-inbox-filtros-lista-light.png`, `depois-inbox-filtros-m-light.png`                                                         |

## Não verificado

- Aparelho físico (teclado do celular): simulado só pela altura da janela.
- Telas que dependem de dados que o banco fresco não tem (Propostas, Conexões › modelos, Resultados do roteamento, Cobrança/Admin): cobertas pelos testes unitários; sem captura.
- `pnpm test:unit` completo: 42 arquivos falharam; 7 passaram ao reexecutar (carga). Dos 35 restantes, 32 já falham igual na base (Lote 4) neste Windows — git/bash, PDF e guardas de release — e 3 eram regressões minhas, já corrigidas e verdes.

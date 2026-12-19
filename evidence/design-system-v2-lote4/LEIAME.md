# Evidência — Design System v2, Lote 4 (Dialog, AlertDialog, Sheet, DropdownMenu, Popover, Tooltip e Tabs)

Mudança **só visual** em `components/ui/{dialog,alert-dialog,sheet,dropdown-menu,popover,tooltip,tabs}.tsx`, mais uma linha de CSS em `components/inbox/inbox.css` (a faixa de pílulas do Inbox não quer o filete das abas). Nenhuma prop, evento, permissão ou chamada de API foi alterada. Capturas sobre build de produção (`next start`), banco local fresco, login como `manager`, sem envios a clientes reais. "antes" = código do Lote 3; "depois" = código do Lote 4.

## Inventário de ações (o que precisa continuar igual)

| Controle             | Comportamento a preservar                                                                                                                                                                     | Como foi provado                                                                                                              |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Dialog               | abre; `Esc` fecha; botão Fechar fecha; foco volta ao gatilho; título e descrição acessíveis; centralização e animação                                                                         | `components/ui/sobreposicoes-v2.test.tsx` (12 casos) + navegador                                                              |
| Dialog, botão Fechar | alvo de 44px abaixo de `lg`; ícone no mesmo lugar                                                                                                                                             | medido: 44×44 no celular; ícone a 1px do lugar antigo no desktop (caixa de 28px)                                              |
| AlertDialog          | confirmar chama a ação uma vez; cancelar e `Esc` não confirmam; clique fora **não** fecha                                                                                                     | teste + navegador (clique fora: continua aberto, igual ao antes)                                                              |
| Sheet                | abre pelo lado pedido (`data-lado`); `Esc`, Fechar e clique fora fecham                                                                                                                       | teste + navegador (clique fora fecha, igual ao antes)                                                                         |
| DropdownMenu         | abrir não executa; item executa uma vez e fecha; desabilitado não executa; checkbox e radio entregam o valor; `Esc` devolve o foco; setas pulam o desabilitado; submenu abre com seta direita | teste + navegador (log de eventos idêntico antes/depois)                                                                      |
| Popover              | abre pelo gatilho, `Esc` fecha                                                                                                                                                                | teste                                                                                                                         |
| Tooltip              | abre no foco do teclado, `role="tooltip"` com o texto                                                                                                                                         | teste                                                                                                                         |
| Tabs                 | clique troca o painel e avisa uma vez; seta direita ativa a seguinte e pula a desabilitada; desabilitada não ativa                                                                            | teste + navegador (idêntico antes/depois)                                                                                     |
| Telas reais          | sem estouro horizontal; Inbox idêntico                                                                                                                                                        | Automações, Equipe, Webhooks e Inbox, desktop (claro e escuro) e 390px: `overflowX = 0`; pílulas do Inbox 36px antes e depois |

## Medidas (navegador)

| Elemento                  | Antes                                 | Depois                                                          |
| ------------------------- | ------------------------------------- | --------------------------------------------------------------- |
| Faixa de abas, desktop    | 39px (aba 31px, pílula)               | 42px (aba 41px, sublinhada)                                     |
| Faixa de abas, 390px      | 52px (aba 44px)                       | 45px (aba 44px)                                                 |
| Aba ativa                 | fundo elevado, peso 500, texto escuro | linha de 2px azul, peso 600, texto azul (`--ui-link`)           |
| Título do diálogo         | 18px                                  | 20px                                                            |
| Item de menu, desktop     | 35px                                  | 40px                                                            |
| Painel do menu de exemplo | 183×304                               | 191×340                                                         |
| Dica                      | fundo azul de ação, 13px              | fundo escuro `--ui-tooltip-bg`, 13px                            |
| Cortina atrás das janelas | preto 80%                             | `--color-overlay`: azul-ardósia 42% (claro), preto 55% (escuro) |
| Botão Fechar, desktop     | 16×16                                 | 28×28 (ícone no mesmo lugar, ±1px)                              |

## Contraste medido (tokens reais, desktop)

| Item                                 | Claro          | Escuro                  |
| ------------------------------------ | -------------- | ----------------------- |
| Aba inativa                          | 5,8:1          | 9,9:1                   |
| Aba ativa                            | 5,4:1          | 10,2:1                  |
| Linha da aba ativa / página          | 5,4:1          | 7,4:1                   |
| Item de menu                         | 12,9:1         | 12,4:1                  |
| Rótulo de grupo do menu              | 6,0:1          | 8,0:1                   |
| Borda do painel / página             | 4,8:1          | 4,8:1                   |
| Dica                                 | 12,4:1         | 17,1:1                  |
| Título / descrição do diálogo        | 12,9:1 / 6,0:1 | 12,4:1 / 8,0:1          |
| Borda do diálogo / fundo             | 4,8:1          | 4,8:1                   |
| Item desabilitado e aba desabilitada | 4,8:1 / 4,6:1  | 6,7:1 / 8,3:1 (isentos) |
| **Fundo de hover do item / painel**  | **1,1:1**      | **1,25:1**              |

O fundo de hover do menu é sutil de propósito (token do pacote); o foco por teclado ganha contorno de 2px em `--ui-focus` (≥ 5,4:1). Para o mouse, o sinal é só esse fundo.

## Não verificado

- Leitor de tela real e teclado móvel físico.
- Menus, diálogos e gavetas dentro das telas reais com dados (o ambiente de teste está quase vazio; os estados foram provados numa página de teste fora do commit e nas telas reais só nas abas e no menu do avatar).
- Tela de Conexões (o usuário de teste recebe 403) e abas do detalhe do agente e do contato.
- Efeito da cortina mais leve sobre telas muito claras: avaliado só a olho, em capturas.
- `inbox.css` é CSS do Inbox, não de `components/ui`: se outra faixa de abas ganhar estilo próprio, o filete aparece nela.

## Imagens

- `antes-alerta-d-dark.png`
- `antes-alerta-d-light.png`
- `antes-alerta-m-light.png`
- `antes-automations-d-dark.png`
- `antes-automations-d-light.png`
- `antes-automations-m-light.png`
- `antes-dialog-d-dark.png`
- `antes-dialog-d-light.png`
- `antes-dialog-m-light.png`
- `antes-estados-d-dark.png`
- `antes-estados-d-light.png`
- `antes-estados-m-light.png`
- `antes-gaveta-baixo-m-light.png`
- `antes-gaveta-d-dark.png`
- `antes-gaveta-d-light.png`
- `antes-gaveta-m-light.png`
- `antes-inbox-d-dark.png`
- `antes-inbox-d-light.png`
- `antes-inbox-m-light.png`
- `antes-menu-avatar-d-dark.png`
- `antes-menu-avatar-d-light.png`
- `antes-menu-d-dark.png`
- `antes-menu-d-light.png`
- `antes-menu-m-light.png`
- `antes-menu-sub-d-dark.png`
- `antes-menu-sub-d-light.png`
- `antes-menu-sub-m-light.png`
- `antes-popover-d-dark.png`
- `antes-popover-d-light.png`
- `antes-popover-m-light.png`
- `antes-team-d-dark.png`
- `antes-team-d-light.png`
- `antes-team-m-light.png`
- `antes-tooltip-d-dark.png`
- `antes-tooltip-d-light.png`
- `antes-tooltip-m-light.png`
- `antes-webhooks-d-dark.png`
- `antes-webhooks-d-light.png`
- `antes-webhooks-m-light.png`
- `depois-alerta-d-dark.png`
- `depois-alerta-d-light.png`
- `depois-alerta-m-light.png`
- `depois-automations-d-dark.png`
- `depois-automations-d-light.png`
- `depois-automations-m-light.png`
- `depois-dialog-d-dark.png`
- `depois-dialog-d-light.png`
- `depois-dialog-m-light.png`
- `depois-estados-d-dark.png`
- `depois-estados-d-light.png`
- `depois-estados-m-light.png`
- `depois-gaveta-baixo-m-light.png`
- `depois-gaveta-d-dark.png`
- `depois-gaveta-d-light.png`
- `depois-gaveta-m-light.png`
- `depois-inbox-d-dark.png`
- `depois-inbox-d-light.png`
- `depois-inbox-m-light.png`
- `depois-menu-avatar-d-dark.png`
- `depois-menu-avatar-d-light.png`
- `depois-menu-d-dark.png`
- `depois-menu-d-light.png`
- `depois-menu-m-light.png`
- `depois-menu-sub-d-dark.png`
- `depois-menu-sub-d-light.png`
- `depois-menu-sub-m-light.png`
- `depois-popover-d-dark.png`
- `depois-popover-d-light.png`
- `depois-popover-m-light.png`
- `depois-team-d-dark.png`
- `depois-team-d-light.png`
- `depois-team-m-light.png`
- `depois-tooltip-d-dark.png`
- `depois-tooltip-d-light.png`
- `depois-tooltip-m-light.png`
- `depois-webhooks-d-dark.png`
- `depois-webhooks-d-light.png`
- `depois-webhooks-m-light.png`

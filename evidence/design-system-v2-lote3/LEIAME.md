# Evidência — Design System v2, Lote 3 (Input, Textarea, Label e Select)

Mudança **só visual** em `components/ui/{input,textarea,label,select}.tsx`. Nenhuma prop, evento, valor, permissão ou chamada de API foi alterada. Capturas feitas sobre build de produção (`next start`), banco local fresco (`baseline.sql`), login como `manager`, sem envios a clientes reais. "antes" = código do Lote 2; "depois" = código do Lote 3.

## Inventário de ações (o que precisa continuar igual)

| Controle                  | Comportamento a preservar                                                                                                                                                                | Como foi provado                                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Input / Textarea          | valor digitado chega ao `onChange`; `name`, `type`, `required`, `maxLength`, `rows`, `aria-invalid`, `ref` repassados; desabilitado não aceita digitação                                 | `components/ui/campos-v2.test.tsx` (14 casos, junto de Select/Label)                                                                   |
| Input / Textarea no toque | 16px abaixo de `md` (sem zoom do Safari), 44px de altura abaixo de `lg`                                                                                                                  | teste de classes + medida no navegador em 390px: Input 44px/16px, Textarea 16px                                                        |
| Label                     | clicar leva o foco ao campo; nome acessível do campo; `className` repassado                                                                                                              | teste + componente real                                                                                                                |
| Select (Radix)            | abrir não confirma; escolher chama `onValueChange` uma vez; Esc preserva o valor; opção desabilitada não é escolhida; gatilho desabilitado não abre; valor vai no formulário pelo `name` | teste + página de estados no navegador: inicial `b`, após Esc `b`, seta+Enter `a`, clique `c`, desabilitada `c`; foco volta ao gatilho |
| Select dentro de Dialog   | Esc fecha só a lista; segundo Esc fecha o Dialog                                                                                                                                         | navegador: após 1º Esc `dialog=1`, após 2º `dialog=0` (idêntico ao "antes")                                                            |
| Telas reais               | mesmos campos, sem estouro horizontal                                                                                                                                                    | Perfil, Distribuição de atendimento, Notificações, Contatos e Nova automação, desktop (claro/escuro) e 390px: `overflowX = 0` em todas |

## Medidas (navegador, `getBoundingClientRect` / `getComputedStyle`)

| Elemento                   | Antes                         | Depois                                        |
| -------------------------- | ----------------------------- | --------------------------------------------- |
| Input, desktop             | 40px, 15px, peso 400          | 40px, 15px, peso 400                          |
| Input, 390px               | 44px, 16px                    | 44px, 16px                                    |
| Textarea                   | mín. 80px                     | mín. 80px (agora redimensionável na vertical) |
| Gatilho do Select, desktop | 36px                          | 40px                                          |
| Gatilho do Select, 390px   | 44px                          | 44px                                          |
| Label                      | 15px, peso 500, linha de 15px | 15px, peso 600, linha de 21px                 |

Efeito em tela: formulários ganham ~6px por rótulo e ~4px por seletor no desktop.

## Contraste medido (tokens reais, página de estados, desktop)

| Item                         | Claro     | Escuro |
| ---------------------------- | --------- | ------ |
| Texto do campo               | 12,9:1    | 12,4:1 |
| Placeholder                  | 4,8:1     | 6,7:1  |
| Borda do campo / página      | 4,6:1     | 6,0:1  |
| Borda em foco e hover        | 5,4:1     | 7,4:1  |
| Borda inválida               | 5,5:1     | 7,3:1  |
| Painel do select / página    | 4,4:1     | 3,9:1  |
| Opção comum                  | 11,7:1    | 9,9:1  |
| Opção escolhida e percorrida | 8,9:1     | 13,4:1 |
| Texto desabilitado           | **4,4:1** | 5,4:1  |

O texto desabilitado no tema claro (4,37:1) fica um pouco abaixo de 4,5:1; texto de controle desabilitado é isento pela WCAG, e o token vem do pacote. A borda do campo desabilitado (1,2:1 / 1,9:1) é proposital: sinaliza "inativo".

## Não verificado

- Leitor de tela real e teclado móvel físico (o iPhone não foi testado; vale a regra de 16px, que foi medida).
- A descrição de opção (13px, cor secundária) não teve o contraste medido.
- Campos dentro de Sheet e de telas que não abri (só as listadas acima, mais a página de estados).
- 12 usos que fixam altura à mão (`h-8`, `h-9`) e 4 `SelectTrigger h-9` explícitos mantêm a medida deles, por desenho.

## Imagens

- `antes-automations-new-d-dark.png`
- `antes-automations-new-d-light.png`
- `antes-automations-new-m-light.png`
- `antes-campo-foco-d-dark.png`
- `antes-campo-foco-d-light.png`
- `antes-contacts-d-dark.png`
- `antes-contacts-d-light.png`
- `antes-contacts-m-light.png`
- `antes-estados-d-dark-cheio.png`
- `antes-estados-d-light-cheio.png`
- `antes-estados-m-light-cheio.png`
- `antes-select-aberto-d-dark.png`
- `antes-select-aberto-d-light.png`
- `antes-select-aberto-m-light.png`
- `antes-settings-atendimento-d-dark.png`
- `antes-settings-atendimento-d-light.png`
- `antes-settings-atendimento-m-light.png`
- `antes-settings-notifications-d-dark.png`
- `antes-settings-notifications-d-light.png`
- `antes-settings-notifications-m-light.png`
- `antes-settings-profile-d-dark.png`
- `antes-settings-profile-d-light.png`
- `antes-settings-profile-m-light.png`
- `depois-automations-new-d-dark.png`
- `depois-automations-new-d-light.png`
- `depois-automations-new-m-light.png`
- `depois-campo-foco-d-dark.png`
- `depois-campo-foco-d-light.png`
- `depois-contacts-d-dark.png`
- `depois-contacts-d-light.png`
- `depois-contacts-m-light.png`
- `depois-estados-d-dark-cheio.png`
- `depois-estados-d-light-cheio.png`
- `depois-estados-m-light-cheio.png`
- `depois-select-aberto-d-dark.png`
- `depois-select-aberto-d-light.png`
- `depois-select-aberto-m-light.png`
- `depois-settings-atendimento-d-dark.png`
- `depois-settings-atendimento-d-light.png`
- `depois-settings-atendimento-m-light.png`
- `depois-settings-notifications-d-dark.png`
- `depois-settings-notifications-d-light.png`
- `depois-settings-notifications-m-light.png`
- `depois-settings-profile-d-dark.png`
- `depois-settings-profile-d-light.png`
- `depois-settings-profile-m-light.png`

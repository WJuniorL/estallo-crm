# 23 — Notificações, Inbox e composer (Lote 8)

Aplica o Design System v2.3 ao sino, à Central de avisos, aos toasts e ao Inbox. Nenhuma ação mudou: o sino continua um link para a Central, "Marcar resolvido" e "Fixar conversa" chamam as mesmas rotas, e o composer envia só com o botão ou o atalho de sempre.

## Peças

| Peça             | Onde                                              | Regra                                                                                                                                        |
| ---------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Contador do sino | `components/shell/AlertsBell.tsx`                 | `.es-notification-count`: 20px, borda 2px, texto 12px. O `aria-label` do link carrega a contagem; o número é `aria-hidden`                   |
| Linha da Central | `app/app/ai/inbox/_components/AgentInboxList.tsx` | `.es-notification-row` com símbolo por severidade (`Info`, `Warning`, `WarningOctagon`). Cor nunca é o único sinal: o selo de texto continua |
| Toast            | `components/ui/sonner.tsx`                        | Fundo elevado, `rounded-lg`, 14px. Com `richColors`, sucesso e erro mantêm a cor semântica                                                   |
| Bolhas           | `components/inbox/inbox.css`                      | Tokens `--ui-message-incoming-*` e `--ui-message-outgoing-*`                                                                                 |
| Composer         | `components/inbox/inbox.css`                      | 15px (`--ui-text-body`); 16px em tela de toque, para o Safari não dar zoom                                                                   |

## Piso tipográfico

Nada abaixo de 12px em `components/inbox/`, `components/shell/` e na Central. Os selos que usavam 9–11px foram para 12px e ganharam altura (`h-5`).

## Contraste medido (navegador, dois temas)

Texto da bolha recebida 11,71 (claro) e 9,86 (escuro); enviada 5,66 e 7,56. Horário da bolha recebida 6,46 e 7,08 (era 4,37 no claro). Contador do sino 5,66 e 8,3.

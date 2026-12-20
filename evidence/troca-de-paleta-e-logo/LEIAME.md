# Troca de paleta e logo — prova pela tela

Ambiente: `pnpm build` + `next start` (produção) contra o Supabase local com o `baseline.sql`, logado como o usuário `manager` do seed de e2e. Tema escolhido por `localStorage` (`deskcomm-theme`). Viewport 1440×900. Cada tela existe nos dois temas.

| Tela | Claro | Escuro |
| --- | --- | --- |
| Login | `01-login-light.png` | `01-login-dark.png` |
| Cadastro | `02-cadastro-light.png` | `02-cadastro-dark.png` |
| Onboarding (conectar WhatsApp) | `03-onboarding-light.png` | `03-onboarding-dark.png` |
| Inbox, lista | `04-inbox-lista-light.png` | `04-inbox-lista-dark.png` |
| Inbox, conversa com balões | `05-inbox-conversa-light.png` | `05-inbox-conversa-dark.png` |
| Funil (kanban, etapa "Pago") | `06-funil-light.png` | `06-funil-dark.png` |
| Configurações | `07-configuracoes-light.png` | `07-configuracoes-dark.png` |
| Dashboard | `08-dashboard-light.png` | `08-dashboard-dark.png` |
| E-mail de confirmação (modelo com a marca) | `09-email-confirmacao-light.png` | `09-email-confirmacao-dark.png` |

## Medição por `getComputedStyle`

- Botão primário do login ("Entrar"): fundo `rgb(67, 95, 0)` no claro e `rgb(88, 120, 0)` no escuro, texto `rgb(255, 255, 255)`. Nenhum é Lima (`rgb(172, 250, 4)`).
- Balão enviado do Inbox: fundo `rgb(67, 95, 0)` no claro e `rgb(88, 120, 0)` no escuro, texto branco.
- Varredura de todos os elementos visíveis de cada tela em busca de Lima em cor de texto, fundo, borda, sombra ou preenchimento: `medicao-light.json` e `medicao-dark.json`. Onde o Lima aparece:
  - **Claro:** só o símbolo da marca sobre o painel Obsidiana (login, cadastro e menu lateral), o rótulo do painel escuro do login e a barra lateral da conversa selecionada (`ibx-selected`). Nenhum botão, balão, fundo ou contorno.
  - **Escuro:** além do acima, texto e ícones de realce (`--color-accent-text`) e o anel de foco (`--ring`), que o Design System define como Lima no tema escuro.
- Limitação: o card "ganho" do funil não ganhou barra Lima. Decisão registrada: só recolorir o que já existia, sem criar detalhes novos. A borda lateral do card segue a cor da etapa.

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
  - **Nos dois temas:** só o símbolo da marca e a barra lateral da conversa selecionada (`ibx-selected`), além da barra do item ativo do menu (pseudo-elemento, fora da varredura). Nenhum texto, ícone, botão, balão, fundo ou contorno.
  - Menu lateral Obsidiana (`#01000F`) com item ativo `#292940`. No escuro, texto de realce e anel de foco são neutros por decisão do dono (21/12/2026).
- Limitação: o card "ganho" do funil não ganhou barra Lima. Decisão registrada: só recolorir o que já existia, sem criar detalhes novos. A borda lateral do card segue a cor da etapa.

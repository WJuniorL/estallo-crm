# Lote 10 — o visual do dashboard como padrão

Provas pela tela (build de produção, Supabase local, usuário gerente), 1440×900.

- `antes/dashboard-light.png`, `antes/dashboard-dark.png`: o dashboard, a referência (sem mudança).
- `antes/contacts-light.png`, `antes/contacts-dark.png`, `antes/campaigns-light.png`, `antes/campaigns-dark.png`, `antes/settings-light.png`, `antes/settings-dark.png`: telas do resto do produto antes do lote.
- `depois/dashboard-light.png`, `depois/dashboard-dark.png`, `depois/contacts-light.png`, `depois/contacts-dark.png`, `depois/campaigns-light.png`, `depois/campaigns-dark.png`, `depois/settings-light.png`, `depois/settings-dark.png`: as mesmas telas depois do lote.
- `antes/medidas.json` e `depois/medidas.json`: estilo computado (altura, fonte, peso, raio, borda, fundo) das peças do dashboard e das telas compartilhadas. Em Contatos e Configurações, o título passou de 24px/600 para 32px/650, o botão secundário de 13px/600 com borda `rgb(100,116,128)` para 15px/500 com borda `rgb(226,231,235)`, e o campo de fundo branco para `rgb(248,250,251)`, os mesmos valores do dashboard.

Não provado pela tela: seletor com busca e switch em telas reais (as medidas não os encontraram nessas rotas), telas de administração e aparelho real.

# Lote 8 — notificações, Inbox e composer

Provas pela tela (build de produção, Supabase local, usuário gerente). Nada foi enviado a cliente: o composer só recebeu texto digitado, sem Enter.

- `central-de-avisos-light.png` e `central-de-avisos-dark.png`: cinco avisos com símbolo por gravidade (quatro críticos, um de atenção), contador do sino 20×20px.
- `inbox-conversa-light.png` e `inbox-conversa-dark.png`: bolhas recebidas e enviadas com os tokens de mensagem.
- `inbox-composer-light.png`: composer a 15px com duas linhas (Shift+Enter) preservadas.
- `toast-de-erro-light.png`: falha simulada ao fixar conversa.
- `toast-de-sucesso-light.png` e `toast-de-sucesso-dark.png`: "Conversa fixada no topo".
- `medidas.json`: sino (tamanho, fonte, borda, contraste, `aria-hidden`), linhas e símbolos da Central, menor fonte (12px no Inbox, 13px na Central), contraste das bolhas, fonte do composer e estilo computado dos toasts. Os campos `tempo` de `bolhas_contraste_*` foram lidos com um conversor que não entende `color(srgb …)`; os valores corretos do horário são 6,46 (claro) e 7,08 (escuro), recalculados dos `tempoCor` do mesmo arquivo.

Não provado pela tela: toast de atenção (`warning`) e toque em aparelho real.

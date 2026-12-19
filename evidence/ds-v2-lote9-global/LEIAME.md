# Lote 9 — piso de 12px e cores de estado

Provas pela tela (build de produção, Supabase local, usuário gerente), 1440×900, nos dois temas.

- `medidas.json`: para cada tela, quantos textos visíveis foram varridos e a menor fonte encontrada (12px em todas). `connections` e `pipelines` responderam 403/página mínima para o gerente (4 textos, 15px) e não provam nada além disso.
- `dashboard-light.png`, `agenda-light.png`, `tasks-light.png`: telas varridas, tema claro. `connections-light.png` é a página de acesso negado que o gerente recebe nessa rota.

O contraste dos estados foi calculado a partir dos tokens (tabela em `docs/design-system/24-piso-tipografico-e-estados.md`), não lido do navegador. Não provado: toque em aparelho real.

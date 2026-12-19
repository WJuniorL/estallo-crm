# Controle segmentado (componente compartilhado)

Medido pela tela contra o `.segment` do dashboard (build de produção, usuário gerente):
- `agenda-dark.png`
- `agenda-light.png`
- `funil-dark.png`
- `funil-light.png`
- `tarefas-dark.png`
- `tarefas-light.png`
- `medidas.json`: trilho (42px, borda, raio 14px), opção ativa (32px, 15px/500, tinta cheia com sombra) e inativa, nos dois temas, iguais às do dashboard; a cor da opção inativa no escuro é um pouco mais clara (`#c4cdd4` contra `#a5b6c3`). Clicar na outra opção trocou o estado em Tarefas (Calendário) e na Agenda (Dia).

Não medido: Funil (Quadro/Lista, Mês/Semana), Pareamento do WhatsApp, Filtros de contatos e Prospecção; a rota /app/kanban não mostra o controle.

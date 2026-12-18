# Funil: Importar, Exportar, nome "Lead" e o Otis sem faixa reservada

Provado pela tela (build de produção, Supabase local, usuário gerente). Nenhuma mensagem saiu para cliente real.

- `funil-quadro-d-light.png`: cabeçalho do funil com Quadro, Lista, **Importar**, **Exportar** e Novo Lead. O botão do Otis flutua no canto, por cima do conteúdo.
- `funil-lista-d-light.png`: visão Lista, com a coluna **Lead** (antes "Negócio").
- `funil-importar-dialogo-d-light.png`: o diálogo de importação aberto a partir do funil, sem a escolha de funil (há um só).
- `funil-importar-resumo-d-light.png`: resultado da importação de uma planilha de duas linhas ("2 leads criados · 1 contatos novos · 2 linhas na planilha").
- `funil-lista-depois-de-importar-d-light.png`: a lista já com os dois leads novos, sem recarregar a página.
- `funil-lista-m-light.png`: a Lista em 390px.

## Medidas (Playwright)

- Otis, 1440×900, no funil e em Contatos: `--rodape-ocupado` = 0px (antes, 16px + os 48px do botão = 64px). O fim do conteúdo do funil fica em 876px de 900px, só os 24px normais do `<main>`; o botão fica em 836–884px, por cima.
- Exportar o funil inteiro: 26 linhas (as 26 da lista), cabeçalho `nome,nome do contato,telefone,email,valor,origem,tags,observacao,etapa,situacao,criado_em,id`. Com a busca "Carlos" na tela: 4 linhas.
- Importar: a lista passou de 26 para 28 linhas.
- Cabeçalhos da Lista: Lead, Contato, Etapa, Responsável, Valor, Tags, Criado em.

## Não verificado

Exportação de funil com mais de 5.000 leads (o corte e o aviso existem no código, sem prova pela tela); importação acima de 500 linhas (teto do importador já existente).

# Contatos: ganhos, colunas fixas, Filtros e Lista do funil

Provado pela tela, com build de produção, Supabase local (migration 0755 aplicada) e o usuário gerente da organização de teste. Nenhuma mensagem saiu para cliente real.

Dados de teste: 6 contatos com e-mail (um com nome e e-mail longos) e 5 negócios ganhos semeados (hoje, ontem, 3 dias atrás e um de 40 dias).

## Contatos

- `contatos-d-light.png` e `contatos-d-dark.png`: tabela em 1440px, nos dois temas. Colunas Nome, E-mail, Telefone, Tags, Valor já gasto, Ticket médio, Último ganho e Ações. Sem Status e sem Última atividade. Nome e e-mail longos terminam em reticências.
- `contatos-m-light.png`: 390px, com rolagem horizontal contida na tabela.
- `contatos-ordem-valor-d-light.png`: ordenação por Valor já gasto.
- `contatos-barra-de-filtros-d-light.png`: barra com busca, botão Filtros e o seletor "Por página: 25" com seta.
- `contatos-filtros-painel-d-light.png` e `contatos-filtros-painel-d-dark.png`: painel Filtros com tags, origem, última compra (de X até Y dias) e Só pessoais.
- `contatos-filtro-ultima-compra-d-light.png`: filtro "de 0 até 5 dias" aplicado, com o contador no botão.
- `contatos-menu-desmarcar-pessoal-d-light.png`: menu da linha de um contato pessoal, com "Desmarcar pessoal".
- `editar-contato-tags-d-light.png`: Editar contato com o campo de tags na altura dos demais (40px) e as tags em uso listadas ao receber foco.

## Funil

- `funil-quadro-d-light.png`: visões Quadro e Lista no topo.
- `funil-lista-d-light.png` e `funil-lista-d-dark.png`: Lista, com colunas fixas.
- `funil-lista-selecao-d-light.png`: seleção de um negócio, com a barra de ações em lote.
- `funil-lista-ficha-d-light.png`: o nome do negócio abre a ficha.
- `funil-lista-m-light.png`: Lista em 390px.

## Medidas (Playwright, `getBoundingClientRect`)

- Larguras das colunas em 1440px, antes e depois de ordenar e de filtrar: idênticas (40, 194, 129, 170, 121, 137, 129, 133, 48 px; soma 1101). Sem rolagem interna.
- Ordenação por Valor já gasto: Carlos Verdade (R$ 3.200), Maria Fernanda (R$ 2.000), João Silva (R$ 350,50). Por Último ganho: João (hoje), Maria (ontem), Carlos (3 dias atrás).
- Filtro "de 0 até 5 dias": João, Maria e Carlos. Filtro por tag "cliente": só Maria.
- "Desmarcar pessoal": o contato sai do filtro Só pessoais na hora.
- Campo de tags em Editar contato: 40px, igual ao de e-mail.

## Não verificado

Teclado móvel em aparelho físico; Lista do funil com milhares de negócios (carrega de 100 em 100); cobrança de ticket médio com negócios em moedas diferentes (somados sem conversão).

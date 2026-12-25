# 28 — Páginas de Configurações

Como organizar uma página dentro de Configurações. A central (`/app/settings`) continua sendo o
índice geral; este padrão é o da página que abre a partir dela. O código está em
`components/configuracoes/PaginaDeConfiguracao.tsx`.

## Regras

1. **Uma seção por vez.** Página com mais de um assunto tem um índice à esquerda (faixa rolável no
   celular). Quem abre vê a primeira seção, não uma pilha de cartões. Página de um assunto só não
   tem índice.
2. **Uma largura só: 1040px**, com ou sem índice, para as margens não mudarem de uma página para a
   outra. Texto de apoio para em 62 caracteres. A exceção é `larga`: tabela com muitas colunas,
   painel de números e tela de duas colunas usam a largura toda, com o mesmo cabeçalho.
3. **Caminho de volta em toda página.** "‹ Configurações" acima do título; em página filha, também a
   página de cima (`acima={{ href, rotulo }}`), como em "‹ Configurações › Equipe". Tela do menu
   principal (Tarefas, Funis, Campanhas, Agentes, Automações, Conexões) não tem: ela não é filha da
   central, só aparece lá também.
4. **Grupo, painel, linha.** `Grupo` tem título e uma frase; `Painel` é a única superfície branca;
   cada `Linha` é um ajuste, com o nome à esquerda e o controle à direita. Não há cartão dentro de
   cartão.
5. **Controle certo.** Liga e desliga é `Switch` (`controle="chave"`), valor é campo, conteúdo largo
   é `controle="largo"`.
6. **O endereço guarda a seção.** `?secao=<id>` abre direto nela, e quem aponta para um ajuste usa
   esse endereço (é o que faz o catálogo de Recursos opcionais).
7. **Trocar de seção não perde o digitado.** As seções escondidas continuam montadas. Um formulário
   pode atravessar várias; campo inválido numa seção fechada abre a seção.
8. **Salvar diz o estado.** `Salvar` avisa quando há mudança pendente e fica travado quando não há.
   Ajuste que grava na hora (chave por número, foto) não tem botão de salvar.
9. **Ação destrutiva fica na última seção**, sozinha.
10. **Título, ação, filtros, conteúdo.** A ação principal fica no cabeçalho (`acao`); busca e abas de
   filtro ficam na linha de baixo, junto do que filtram.
11. **O esqueleto é o da página:** `EsqueletoDeConfiguracao` ou `EsqueletoDeConfiguracaoSimples` no
   `loading.tsx`.

## Texto

O leitor é a empresa assinante. A tela não cita variável de ambiente, comando, VPS nem "esta
instalação": o que depende da plataforma termina em "fale com o suporte".

## Páginas neste padrão

Moldura, caminho de volta e largura: as cinco abas da central e as páginas filhas. Quem usa o
padrão agora:
`grep -rl PaginaDeConfiguracao app/app`. O explorador de dados externos tem o caminho de volta e
ocupa a tela toda, porque é uma tabela.

Já organizadas em grupos e linhas: `tenant`, `atendimento`, `profile`, `api-tokens` e `recursos`. O
conteúdo das demais migra quando for mexido.

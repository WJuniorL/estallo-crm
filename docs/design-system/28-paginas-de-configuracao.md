# 28 — Páginas de Configurações

Como organizar uma página dentro de Configurações. A central (`/app/settings`) continua sendo o
índice geral; este padrão é o da página que abre a partir dela. O código está em
`components/configuracoes/PaginaDeConfiguracao.tsx`.

## Regras

1. **Uma seção por vez.** Página com mais de um assunto tem um índice à esquerda (faixa rolável no
   celular). Quem abre vê a primeira seção, não uma pilha de cartões. Página de um assunto só não
   tem índice.
2. **Largura curta.** 1040px com índice, 760px sem. Texto de apoio para em 62 caracteres.
3. **Grupo, painel, linha.** `Grupo` tem título e uma frase; `Painel` é a única superfície branca;
   cada `Linha` é um ajuste, com o nome à esquerda e o controle à direita. Não há cartão dentro de
   cartão.
4. **Controle certo.** Liga e desliga é `Switch` (`controle="chave"`), valor é campo, conteúdo largo
   é `controle="largo"`.
5. **O endereço guarda a seção.** `?secao=<id>` abre direto nela, e quem aponta para um ajuste usa
   esse endereço (é o que faz o catálogo de Recursos opcionais).
6. **Trocar de seção não perde o digitado.** As seções escondidas continuam montadas. Um formulário
   pode atravessar várias; campo inválido numa seção fechada abre a seção.
7. **Salvar diz o estado.** `Salvar` avisa quando há mudança pendente e fica travado quando não há.
   Ajuste que grava na hora (chave por número, foto) não tem botão de salvar.
8. **Ação destrutiva fica na última seção**, sozinha.
9. **O esqueleto é o da página:** `EsqueletoDeConfiguracao` ou `EsqueletoDeConfiguracaoSimples` no
   `loading.tsx`.

## Texto

O leitor é a empresa assinante. A tela não cita variável de ambiente, comando, VPS nem "esta
instalação": o que depende da plataforma termina em "fale com o suporte".

## Páginas neste padrão

`tenant`, `atendimento`, `profile`, `api-tokens` e `recursos`. As demais migram quando forem mexidas.

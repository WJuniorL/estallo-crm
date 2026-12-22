# 26 — Bordas de interação

**Status: vigente e obrigatório para todo componente e módulo novo (21/12/2026, decisão do dono).**

A borda de interação é a resposta de hover e de foco de quem **já tem contorno**. Ela troca só a cor da borda; não cria contorno onde não havia.

## Tokens

| Token                        | Claro                                    | Escuro                          |
| ---------------------------- | ---------------------------------------- | ------------------------------- |
| `--color-interaction-border` | `rgba(67, 95, 0, 0.6)` (verde funcional) | `rgba(172, 250, 4, 0.6)` (Lima) |
| `--interaction-border-width` | `1px`                                    | `1px`                           |

Estilo sólido; opacidade de 60% aplicada **só à cor da borda**, nunca ao componente.

- Definidos em `app/globals.css`. `--ui-control-border-hover` (em `app/estallo-tokens.css`) aponta para ele.
- A cor segue a **superfície**, não só o tema: o menu e o topo (`.estallo-navigation`) são sempre escuros e usam Lima mesmo no tema claro.
- **Nunca** Lima como borda sobre fundo branco ou claro.
- Componente não escreve HEX nem RGBA: usa o token.

## Onde aplicar

Botões secundários e outline, campos de texto e de busca, textareas, selects, comboboxes, acionadores contornados de dropdown, campos de data, hora, número, telefone e moeda, filtros e ordenação com contorno, e os campos de formulários em modais e painéis laterais.

| Caso                                  | Como                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| Componente de `components/ui`         | Já vem pronto (`Input`, `Textarea`, `SelectTrigger`, `Button` `secondary`/`outline`) |
| Campo escrito à mão com borda própria | classe `borda-interacao`                                                             |
| CSS próprio (Inbox, Dashboard)        | `border-color: var(--color-interaction-border)` no `:hover` e no foco                |

## Onde NÃO aplicar

Nomes de leads e contatos, links e textos clicáveis, ícones de ação rápida, botões de três pontos, ícones de chat, avatares, badges e tags, alertas e pendências, botões só de ícone sem borda, botões ghost, itens da barra lateral, itens de dropdown, botões de fechar, cards inteiros e seus elementos internos, linhas de tabela e botões primários preenchidos. Eles mantêm o hover que já têm (fundo, cor, sublinhado ou elevação). **Ser um `<button>` não dá direito a borda.**

## Comportamento

- **Padrão:** borda neutra, fundo, sombra e raio como sempre. Nenhuma dimensão muda.
- **Hover:** só a cor da borda, com a transição dos tokens de movimento. Sem brilho, sombra colorida ou deslocamento.
- **Foco em campo:** a mesma borda, sem `ring` e sem `outline` por cima.
- **Erro, sucesso, aviso, desabilitado e ação destrutiva** têm prioridade sobre a borda de interação.

## Acessibilidade

A 60% sobre branco, o verde funcional tem contraste de cerca de 2,9:1, abaixo de 3:1. No claro, o foco por teclado de botões e selects ganha um contorno neutro fino (`--ui-focus-complement`, 1px, afastado 2px). Campos de texto contam com o cursor de texto, porque neles o contorno apareceria também no clique e formaria borda dupla. No escuro o contraste passa e não há complemento.

O `:focus-visible` global continua valendo para tudo o que não é elegível, e no modo de alto contraste do sistema o contorno `Highlight` é mantido. Nunca remova a indicação de foco sem pôr outra no lugar.

## Exemplos

```tsx
// Certo: botão secundário e campo usam o componente compartilhado.
<Button variant="outline">Exportar</Button>
<Input />

// Certo: campo à mão que já tem contorno.
<input className="borda-interacao rounded-md border" />

// Errado: borda nova em link ou botão sem contorno.
<button className="hover:border hover:border-(--color-interaction-border)">Ver lead</button>

// Errado: cor solta no componente.
<input className="hover:border-[#acfa04]" />
```

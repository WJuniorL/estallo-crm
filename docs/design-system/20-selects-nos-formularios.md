# 20 — Selects nos formulários (Lote 5)

Padrão do Design System Estallo v2.3: **todo select usa a mesma apresentação do campo e da lista aberta, inclusive em catálogos pequenos**, sem misturar com o menu nativo do navegador ([06](06-components.md), [16](16-selects.md)). Os 60 `<select>` nativos de `app/` e `components/` foram trocados por `components/ui/combobox.tsx` (o seletor com busca do Piloto). Não sobrou `<select>` fora do laboratório `app/design/`.

## O que o Combobox ganhou para servir de select de formulário

Todos opcionais; quem já usava o Combobox não muda.

| Prop                                                                 | Para quê                                                                                       | Equivale ao select nativo   |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------- |
| `id`                                                                 | `<Label htmlFor>` e testes continuam achando o campo                                           | `id`                        |
| `name` + `defaultValue`                                              | O valor escolhido entra no envio do formulário (inclusive GET, como em Conversões › Histórico) | `name`, `defaultValue`      |
| `required`                                                           | Impede enviar sem escolha, com a validação do navegador; o campo inválido recebe o foco        | `required`                  |
| `value` opcional                                                     | Sem ele o componente guarda o valor; com ele continua controlado                               | não controlado / controlado |
| `data-testid`, `aria-labelledby`, `aria-describedby`, `aria-invalid` | Testes e acessibilidade                                                                        | idem                        |
| `data-value` (gatilho e opção)                                       | Mostra o valor escolhido; usado pelos testes                                                   | `value`                     |

Opção de valor vazio (`""`, "Todos", "Nenhum") funciona como qualquer outra — o Radix Select não aceita, o Combobox sim. Um `disabled` não entra no envio do formulário, como no nativo.

## Onde foi aplicado (um PR por módulo)

| Parte | Módulo                                                          | Selects |
| ----- | --------------------------------------------------------------- | ------- |
| A     | Configurações › Conversões e Segurança                          | 11      |
| B     | Campanhas (nova, edição, detalhe, lista)                        | 12      |
| C     | Agenda (tipos, lembretes, dias bloqueados, vínculo, evidência)  | 9       |
| D     | Prospecção, filtros do Inbox e do Funil, Equipe, janela fechada | 11      |
| E     | Conexões (modelos, redes sociais) e Propostas                   | 7       |
| F     | IA (roteamento, recuperação, operação), Cobrança, Admin         | 10      |

## Contrato preservado

Mesmas opções, mesmos valores enviados, mesmos `id`s de rótulo, mesma obrigatoriedade e mesmas regras acopladas (trocar o funil zera a etapa; trocar o campo zera o operador; "Adicionar campo ao filtro" age ao confirmar e volta vazio). Escolher continua exigindo clique ou Enter sobre uma opção: abrir e pesquisar nunca mudam o valor.

Único ajuste de conteúdo: em Resultados do roteamento, o "Agente esperado" lista cada agente uma vez, com as intenções dele juntas no rótulo (antes um agente com duas intenções aparecia duas vezes com o mesmo valor).

## Testes

`components/ui/combobox.test.tsx` cobre o contrato de formulário (nome, valor vazio, obrigatório, rótulo, foco, desabilitado). Os testes que antes usavam `selectOption`/`fireEvent.change` num `<select>` passaram a abrir a lista e clicar na opção — só a interação mudou, nenhuma expectativa de negócio. Em e2e, `tests/e2e/helpers/seletor.ts` (`escolherPorValor`, `escolherPorIndice`, `rotulosDoSeletor`).

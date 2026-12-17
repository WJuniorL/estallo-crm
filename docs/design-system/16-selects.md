# 16 — Select com busca (Combobox)

Componente: `components/ui/combobox.tsx`. Aparência vinda do Design System Estallo v2.3; estrutura e comportamento são os do CRM.

## O que é do CRM e não muda

- Gatilho é um `<button role="combobox">`; a lista abre num `Popover` do Radix com portal, `z-50`, detecção de colisão e largura do gatilho. A busca é um `<input>` dentro do popover, e a pesquisa tolerante vem de `lib/busca/busca-tolerante.ts`.
- Estilo **não** declara `position`, `inset`, `z-index`, `width` fixa, `:popover-open` nem `::backdrop`: isso é da primitiva. A altura máxima usa `--radix-popover-content-available-height`, para caber perto das bordas e com a tela reduzida.

## Arquivos de estilo

| Arquivo                      | Papel                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `app/estallo-tokens.css`     | Só os `--ui-*`, nos temas claro e escuro. Fora do `globals.css` de propósito: `extrairRegua` leria esses tokens como papéis da marca. |
| `app/estallo-components.css` | Classes `.es-*` do pacote (camada `components`).                                                                                      |
| `app/estallo-selects.css`    | Escrito para a estrutura do CRM: `.es-select`, `.es-select-search`, `.es-select-list`, `.es-select-group`, `.es-select-empty`.        |

## Contrato de interação

Abrir, pesquisar e percorrer **nunca** chamam `onValueChange`. Só clique ou Enter sobre a opção ativa confirma.

1. Ao abrir, a opção ativa é a já selecionada; sem seleção, nenhuma. Abrir + Enter não muda nada (importa em "Adicionar ação", que executa ao confirmar).
2. Pesquisar deixa o primeiro resultado habilitado ativo; Enter o confirma.
3. Setas pulam opções desabilitadas e rolam só a lista.
4. Cada abertura confirma uma única vez; Enter repetido e Enter durante composição de acento são ignorados.
5. Escape e clique fora preservam o valor e devolvem o foco ao gatilho.
6. `aria-activedescendant` aponta a opção ativa.
7. Campo de busca com 16px em toque (sem zoom no iPhone).

Vigiado por `components/ui/combobox.test.tsx` e `tests/unit/estallo-tokens.test.ts`.

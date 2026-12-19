# Lote 2 — Button, Badge e Switch no Design System v2

Capturas `antes-*` (base: Lote 1, `feat/ds-v2-piloto-combobox`) e `depois-*` (Lote 2), mesmas telas, mesma conta (`manager`), banco local de teste. `d` = desktop 1280px, `m` = 390px.

## Inventário de ações — evidência

| Componente                 | O que se preservou                                                                                                                      | Evidência                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Button                     | clique único, `disabled` (todas as 7 variantes), `type`, `ref`, `asChild`, alvo de 44px abaixo de `lg`                                  | `components/ui/primitivas-v2.test.tsx` (9 testes); e2e `automacoes-pagina` (criar, salvar, ligar, excluir), `automacoes-retencao` |
| Switch                     | alterna uma vez, avisa o novo valor, controlado só muda pelo pai, espaço alterna, desabilitado não alterna, `aria-checked`/`data-state` | `primitivas-v2.test.tsx`; e2e `automacoes-pagina` ("Ligar" → "Pausar")                                                            |
| Badge                      | conteúdo, `className`, atributos, todas as 9 variantes                                                                                  | `primitivas-v2.test.tsx`                                                                                                          |
| Botão de ação e destrutivo | contraste ≥ 4,5:1 nos dois temas, em repouso, hover e pressionado                                                                       | `tests/unit/estallo-identidade.test.tsx`                                                                                          |

## Medidas antes → depois (`getBoundingClientRect`, 10 telas)

- Sem estouro horizontal em nenhuma tela, desktop ou 390px.
- Desktop: botões 4px mais altos e até 4px mais largos (36→40px, peso 600), como o v2 define. No celular a altura não muda (já era 44px).
- Switch: 40×24px em qualquer tela; área de toque de 44×44px abaixo de `lg`; cores assentadas medidas nos dois temas (ligado = cor de ação, desabilitado = tokens de desabilitado).
- Badge de tom: sobre `surface` todos ≥ 4,75:1 nos dois temas; sobre `surface-elevated` no claro ficam em 4,44–4,48:1 (success, info, danger), marginalmente abaixo de 4,5:1. No escuro, sobre elevated: 3,88–4,97:1. Antes: claro 4,77–5,93:1; escuro 3,38–4,62:1 (danger escuro melhora de 4,14 para 4,75 sobre `surface`).

## Não verificado / limitações

- `antes-inbox-*` e `depois-inbox-*` não são comparáveis: a lista carrega em tempos diferentes entre rodadas.
- O e2e `automacoes-pagina` › "uma automação que espera" falhou três vezes com a spec original nesta máquina lenta: ela espera 1s fixo após clicar em "Pular a espera" e chama o worker; com uma cópia temporária que espera a resposta do clique (200) o teste passou, e o worker chamado à mão retomou a execução. Sem prova de que o mesmo ocorre na base nesta máquina: vale o e2e do CI.
- Badge e Switch não aparecem em todas as telas capturadas (as telas de teste não têm automações ativas); o Switch foi medido num elemento com as mesmas classes e visto na captura da lista de Automações.
- Teclado e leitor de tela: só pelos testes de contrato (`primitivas-v2.test.tsx`), sem leitor de tela real.
- Suíte unitária inteira: não rodada local; vale o CI. Recorte local: 37 arquivos / 447 testes verdes.

## Capturas

- ![antes-agenda-d-dark](antes-agenda-d-dark.png)
- ![antes-agenda-d-light](antes-agenda-d-light.png)
- ![antes-agenda-m-light](antes-agenda-m-light.png)
- ![antes-automations-d-dark](antes-automations-d-dark.png)
- ![antes-automations-d-light](antes-automations-d-light.png)
- ![antes-automations-m-light](antes-automations-m-light.png)
- ![antes-automations-new-d-dark](antes-automations-new-d-dark.png)
- ![antes-automations-new-d-light](antes-automations-new-d-light.png)
- ![antes-automations-new-m-light](antes-automations-new-m-light.png)
- ![antes-contacts-d-dark](antes-contacts-d-dark.png)
- ![antes-contacts-d-light](antes-contacts-d-light.png)
- ![antes-contacts-m-light](antes-contacts-m-light.png)
- ![antes-dashboard-d-dark](antes-dashboard-d-dark.png)
- ![antes-dashboard-d-light](antes-dashboard-d-light.png)
- ![antes-dashboard-m-light](antes-dashboard-m-light.png)
- ![antes-inbox-d-dark](antes-inbox-d-dark.png)
- ![antes-inbox-d-light](antes-inbox-d-light.png)
- ![antes-inbox-m-light](antes-inbox-m-light.png)
- ![antes-kanban-d-dark](antes-kanban-d-dark.png)
- ![antes-kanban-d-light](antes-kanban-d-light.png)
- ![antes-kanban-m-light](antes-kanban-m-light.png)
- ![antes-settings-d-dark](antes-settings-d-dark.png)
- ![antes-settings-d-light](antes-settings-d-light.png)
- ![antes-settings-m-light](antes-settings-m-light.png)
- ![antes-tasks-d-dark](antes-tasks-d-dark.png)
- ![antes-tasks-d-light](antes-tasks-d-light.png)
- ![antes-tasks-m-light](antes-tasks-m-light.png)
- ![antes-team-d-dark](antes-team-d-dark.png)
- ![antes-team-d-light](antes-team-d-light.png)
- ![antes-team-m-light](antes-team-m-light.png)
- ![depois-agenda-d-dark](depois-agenda-d-dark.png)
- ![depois-agenda-d-light](depois-agenda-d-light.png)
- ![depois-agenda-m-light](depois-agenda-m-light.png)
- ![depois-automations-d-dark](depois-automations-d-dark.png)
- ![depois-automations-d-light](depois-automations-d-light.png)
- ![depois-automations-m-light](depois-automations-m-light.png)
- ![depois-automations-new-d-dark](depois-automations-new-d-dark.png)
- ![depois-automations-new-d-light](depois-automations-new-d-light.png)
- ![depois-automations-new-m-light](depois-automations-new-m-light.png)
- ![depois-contacts-d-dark](depois-contacts-d-dark.png)
- ![depois-contacts-d-light](depois-contacts-d-light.png)
- ![depois-contacts-m-light](depois-contacts-m-light.png)
- ![depois-dashboard-d-dark](depois-dashboard-d-dark.png)
- ![depois-dashboard-d-light](depois-dashboard-d-light.png)
- ![depois-dashboard-m-light](depois-dashboard-m-light.png)
- ![depois-inbox-d-dark](depois-inbox-d-dark.png)
- ![depois-inbox-d-light](depois-inbox-d-light.png)
- ![depois-inbox-m-light](depois-inbox-m-light.png)
- ![depois-kanban-d-dark](depois-kanban-d-dark.png)
- ![depois-kanban-d-light](depois-kanban-d-light.png)
- ![depois-kanban-m-light](depois-kanban-m-light.png)
- ![depois-settings-d-dark](depois-settings-d-dark.png)
- ![depois-settings-d-light](depois-settings-d-light.png)
- ![depois-settings-m-light](depois-settings-m-light.png)
- ![depois-switch-d-dark](depois-switch-d-dark.png)
- ![depois-switch-d-light](depois-switch-d-light.png)
- ![depois-switch-m-dark](depois-switch-m-dark.png)
- ![depois-switch-m-light](depois-switch-m-light.png)
- ![depois-tasks-d-dark](depois-tasks-d-dark.png)
- ![depois-tasks-d-light](depois-tasks-d-light.png)
- ![depois-tasks-m-light](depois-tasks-m-light.png)
- ![depois-team-d-dark](depois-team-d-dark.png)
- ![depois-team-d-light](depois-team-d-light.png)
- ![depois-team-m-light](depois-team-m-light.png)

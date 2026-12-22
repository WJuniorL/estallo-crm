# 27 — Carregamento

**Status: vigente e obrigatório para toda página, aba e ação nova (22/12/2026, decisão do dono).**

Todo clique que não responde na hora precisa **mostrar que está respondendo**. Tela sem sinal nenhum parece travada, e quem usa clica de novo ou desiste. Vale para página, aba e ação, e vale ao criar uma tela nova, não só ao consertar uma antiga.

## Qual feedback usar

| Situação                                           | Feedback obrigatório                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Entrar numa página** que busca dados no servidor | `loading.tsx` ao lado do `page.tsx`, com esqueleto no formato da página. Sem ele cai no genérico de `app/app/loading.tsx` (3 blocos), que não serve a uma página com layout próprio                                  |
| **Trocar de aba** na mesma página                  | **Imediata**: estado local, e a URL acompanha por `window.history.replaceState`. Nunca `router.push`/`router.replace` em `onValueChange`: numa página `force-dynamic` o clique parece morto até o servidor responder |
| **Aba que carrega dados** ao abrir                 | Esqueleto no corpo da aba, no formato do conteúdo, com `role="status"` e `aria-busy="true"`. Texto solto ("Carregando…") sozinho não conta                                                                           |
| **Botão que navega** ou dispara ação demorada      | `useTransition` (ou o estado da mutação): botão `disabled`, `aria-busy`, ícone `CircleNotch` girando e o rótulo no gerúndio ("Abrindo…", "Salvando…")                                                                |
| **Lista ou tabela** que recarrega ao filtrar       | Mantém o conteúdo anterior esmaecido, ou esqueleto de linhas; nunca some com a lista                                                                                                                                 |

## Esqueleto

- Use `Skeleton` de `components/ui/skeleton.tsx`. Ele já respeita redução de movimento e leva `data-esqueleto`, que é o que os testes procuram.
- O esqueleto **imita a estrutura** do que vai aparecer (cabeçalho, abas, linhas, cartões), na mesma altura aproximada, para a página não pular quando o dado chega.
- Um esqueleto por região, não um por palavra. Não animar o que já carregou.
- Esqueleto compartilhado entre `loading.tsx` e o estado de carregamento de dentro da tela vive num arquivo `_esqueleto.tsx` ao lado da página (exemplo: `app/app/settings/tenant/pipelines/_esqueleto.tsx`).

## Ao criar página ou aba nova

1. A página busca dados no servidor? Crie o `loading.tsx` dela.
2. Tem abas? Troque a aba no cliente. Se a aba busca dados, ela tem o próprio esqueleto.
3. Tem botão que navega ou grava? Ele mostra "ocupado".
4. Texto novo do carregamento passa por `t()` e entra no `lib/i18n/dicionario.ts`.

Referências no código: a central de Configurações (`components/shell/CentralDeConfiguracoes.tsx`) troca de aba na hora, e a configuração do funil (`app/app/settings/tenant/pipelines/`) traz `loading.tsx`, esqueleto da aba e botão "Abrindo…". O comportamento da central é vigiado por `tests/unit/central-de-configuracoes.test.tsx`.

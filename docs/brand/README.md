# Marca Estallo CRM

A identidade vigente é a Estallo, com descritor CRM, conforme o [Design System Estallo](../design-system/README.md). O símbolo, o lettering e as cores vêm do kit **ESTALLO · Identidade refinada**, fornecido pelo proprietário e guardado nesta pasta em [`kit/`](kit/).

## Aplicação

- Geometria oficial: `lib/branding/desenho.ts` (extraída das matrizes em `kit/MATRIZES/`).
- Componente compartilhado: `components/branding/MarcaDoProduto.tsx`.
- Arquivos servidos pelo aplicativo: `public/assets/marca/` (SVG) e `public/assets/logo-*.png`, `simbolo*.png` (e-mail e página institucional).
- Identidade fixa: `lib/branding/plataforma.ts`.
- Cores e fontes operacionais: `app/globals.css` e `app/layout.tsx`.

Usar a versão adequada ao fundo e preservar proporções e área de respiro. Não substituir a marca pela organização ativa. Os dados legais da empresa continuam independentes.

## O kit (`kit/`)

26 variações — 8 horizontais, 8 verticais, 6 símbolos e 4 só com o nome — em três formatos: `SVG/` (vetor, preferido), `PNG_WEB/` (transparente, uso digital) e `MATRIZES/` (símbolo e lettering originais). A prancha `previa-26-variacoes.png` mostra todas; `GUIA-DOS-ARQUIVOS.txt` é o guia que veio com o kit. Os PNG em alta resolução (3200–4800 px) ficam com o proprietário e não foram versionados.

Paleta: Noturno `#01000F`, Lima `#ACFA04`, Oliva `#435F00`, Branco `#FFFFFF` (versões negativas).

## Qual versão o produto usa

| Onde                                                                                  | Fundo               | Variação do kit                                                                      |
| ------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ |
| Interface, tema claro (`marca/*-fundo-claro.svg`, `logo-colorida.png`, `simbolo.png`) | claro               | 08 horizontal · 16 vertical · 22 símbolo — **monocromática oliva**                   |
| Interface, tema escuro (`marca/*-fundo-escuro.svg`, `logo-reversa.png`)               | escuro              | 02 horizontal · 10 vertical — **colorida · texto branco**; 17 símbolo — **colorido** |
| Página institucional (`simbolo-branco.png`)                                           | escuro              | 20 — símbolo **branco**                                                              |
| Favicon e ícone do aplicativo                                                         | cor da aba / neutro | símbolo oliva (22), desenhado por `lib/branding/desenho.ts`                          |

O kit lista também a _colorida · texto escuro_ (01/09) para fundo claro. O produto **não** a usa: barras Lima sobre branco não têm contraste (regra do Design System). Para usá-la em material impresso ou de divulgação, o arquivo está no kit.

## Materiais herdados

Os arquivos `deskcomm-*`, o card `og-card.html` e a imagem de social preview do upstream foram **removidos** desta pasta: eram da identidade DeskcommCRM, não da Estallo. Ainda não há imagem de social preview da Estallo.

O histórico MIT e a atribuição DeskcommCRM são preservados. Isso não autoriza restaurar a identidade visual do upstream no produto.

## Evidências históricas do upstream

As capturas em `evidence/marca/` registram a implementação anterior à identidade Estallo e preservam o lastro histórico do repositório. Não representam o padrão visual atual nem devem orientar novos componentes.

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

29 variações — 9 horizontais, 9 verticais, 7 símbolos e 4 só com o nome (as 27 a 29, oliva e lima, foram acrescentadas às 26 do kit original) — em três formatos: `SVG/` (vetor, preferido), `PNG_WEB/` (transparente, uso digital) e `MATRIZES/` (símbolo e lettering originais). As pranchas `kit/previa-26-variacoes.png` e `kit/previa-27-a-29.png` mostram as variações; `GUIA-DOS-ARQUIVOS.txt` é o guia que veio com o kit. Os PNG em alta resolução (3200–4800 px) ficam com o proprietário e não foram versionados.

Paleta: Noturno `#01000F`, Lima `#ACFA04`, Oliva `#435F00`, Branco `#FFFFFF` (versões negativas).

## Qual versão o produto usa

| Onde                                                                                  | Fundo               | Variação do kit                                                                      |
| ------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ |
| Interface, tema claro (`marca/*-fundo-claro.svg`, `public/assets/logo-colorida.png`, `public/assets/simbolo.png`) | claro               | 27 horizontal · 28 vertical · 29 símbolo — **oliva e lima**                          |
| Interface, tema escuro (`marca/*-fundo-escuro.svg`, `public/assets/logo-reversa.png`)               | escuro              | 02 horizontal · 10 vertical — **colorida · texto branco**; 17 símbolo — **colorido** |
| Página institucional (`public/assets/simbolo-branco.png`)                                           | escuro              | 20 — símbolo **branco**                                                              |
| Favicon e ícone do aplicativo                                                         | cor da aba / neutro | símbolo oliva e lima (29), desenhado por `lib/branding/desenho.ts`                   |

A **oliva e lima** (27, 28 e 29) é a _colorida · texto escuro_ (01, 09 e 17) com oliva e lima trocados entre si: barras oliva `#435F00`, traço diagonal Lima `#ACFA04` e palavra noturna `#01000F`. Foi criada pela Estallo e não vem do kit original; a geometria é a mesma. O Lima fica só no traço, porque barras Lima sobre branco não têm contraste (1,28:1) — as barras oliva (7,3:1) e a palavra noturna carregam a leitura. A _colorida · texto escuro_ original (01/09/17) segue no kit para material impresso ou de divulgação.

## Materiais herdados

Os arquivos `deskcomm-*`, o card `og-card.html` e a imagem de social preview do upstream foram **removidos** desta pasta, assim como as capturas antigas de `evidence/marca/`: eram da identidade DeskcommCRM, não da Estallo. Ainda não há imagem de social preview da Estallo.

O histórico MIT e a atribuição DeskcommCRM são preservados. Isso não autoriza restaurar a identidade visual do upstream no produto.

# Logo oliva e lima sobre fundo claro (kit 27, 28 e 29)

Prova pela tela, contra o build de produção (`next start`) com banco local do `baseline.sql`.

- `marca-fundo-claro.png`: o SVG real do produto (`MarcaDoProduto`, clonado do login para uma superfície `#F5F5FA` fora do menu escuro), em 420 e 160 px. Medido com `getComputedStyle`: barras `rgb(67, 95, 0)` (#435F00), traço diagonal `rgb(172, 250, 4)` (#ACFA04), palavra `rgb(1, 0, 15)` (#01000F).
- `imagens-do-email.png`: `public/assets/logo-colorida.png` (1200 px) e `public/assets/simbolo.png` (400 px), as imagens que o e-mail e o site institucional usam sobre fundo claro.

O login e o menu lateral continuam sobre fundo escuro e usam a versão escura (barras Lima, traço oliva, palavra branca), sem mudança. O e-mail só inclui a logo quando a URL base é https, então o PNG foi conferido direto.

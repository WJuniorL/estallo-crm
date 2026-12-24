import { ImageResponse } from "next/og";

import { CORES_DA_MARCA, SIMBOLO } from "@/lib/branding/desenho";

/**
 * O ícone da aba: o símbolo da Estallo (`lib/branding/desenho.ts`) na versão de
 * fundo escuro, sobre Obsidiana. O fundo cheio é deliberado: com fundo
 * transparente, as barras oliva sumiam na aba escura do navegador (24/12/2026).
 * `public/favicon.ico` é o mesmo desenho, para quem pede o caminho clássico sem
 * ler o `<head>`; gere os dois juntos com `node scripts/gerar-favicon.mjs`.
 *
 * `/icon` precisa estar em `PUBLIC_PATHS` (`lib/auth/public-paths.ts`): sem a
 * entrada, responde 307 para `/login` a quem ainda não entrou.
 */

export const dynamic = "force-dynamic";

/** 64 e não 32: a aba pede 16-32 CSS px, e em tela retina isso são 32-64 reais. */
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

/** Obsidiana da paleta: legível em aba clara e escura. */
const FUNDO_DO_ICONE = CORES_DA_MARCA.claro.nome;

export default async function Icon() {
    // 78% da aresta: o D ocupa ~75% do próprio viewBox, então sobra o mesmo
    // respiro que a letra tem no ramo de baixo.
    const lado = Math.round(size.width * 0.78);
    return new ImageResponse(
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: FUNDO_DO_ICONE,
          borderRadius: 14,
        }}
      >
        <svg viewBox={SIMBOLO.viewBox} width={lado} height={lado}>
          <g transform={SIMBOLO.transform}>
            {SIMBOLO.paths.map((traco, indice) => (
              <path
                key={indice}
                d={traco.d}
                fill={
                  traco.papel === "raio" ? CORES_DA_MARCA.escuro.raio : CORES_DA_MARCA.escuro.simbolo
                }
              />
            ))}
          </g>
        </svg>
      </div>,
      { ...size, headers: CACHE },
    );
}

// 60s é deliberado, e o par com o TTL da marca: o operador que troca a cor em
// `/admin/marca` vê a aba acompanhar dentro de um minuto. Um `immutable` de um
// ano tornaria a tela de marca uma promessa que o ícone não cumpre; `no-store`
// faria o satori rodar a cada navegação.
const CACHE = { "cache-control": "public, max-age=60, stale-while-revalidate=600" };

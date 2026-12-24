import { ImageResponse } from "next/og";

import { CORES_DA_MARCA, SIMBOLO } from "./desenho";
import { NEUTROS_DE_SAIDA } from "./saida";

/** PNG do aplicativo instalado (manifest e apple-touch): o símbolo da Estallo. */
export async function gerarIconeDoApp(lado: 192 | 512): Promise<ArrayBuffer> {
  const desenho = Math.round(lado * 0.78);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: NEUTROS_DE_SAIDA.fundo,
      }}
    >
      <svg viewBox={SIMBOLO.viewBox} width={desenho} height={desenho}>
        <g transform={SIMBOLO.transform}>
          {SIMBOLO.paths.map((traco, indice) => (
            <path
              key={indice}
              d={traco.d}
              fill={
                traco.papel === "raio" ? CORES_DA_MARCA.claro.raio : CORES_DA_MARCA.claro.simbolo
              }
            />
          ))}
        </g>
      </svg>
    </div>,
    { width: lado, height: lado },
  ).arrayBuffer();
}

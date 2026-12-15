"use client";

/** O gráfico do modelo: área com a comparação tracejada, duas séries ou colunas. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useT } from "@/hooks/i18n/useT";
import { curva, type Ponto, tetoDoEixo } from "@/lib/metrics/dashboard";

import { useFormato } from "./contexto";

const ESQUERDA = 49;
const DIREITA = 12;
const TOPO = 12;
const BASE = 27;

function Degrade({
  id,
  cor,
  ate,
  deitado = false,
}: {
  id: string;
  cor: [string, string];
  ate: [number, number];
  deitado?: boolean;
}) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={deitado ? 1 : 0} y2={deitado ? 0 : 1}>
      <stop offset="0" stopColor={cor[0]} stopOpacity={ate[0]} />
      <stop offset="1" stopColor={cor[1]} stopOpacity={ate[1]} />
    </linearGradient>
  );
}

const AZUL = "var(--d-blue)";
const VERDE = "var(--d-green)";

export function Grafico({
  resumo,
  pontos,
  segunda,
  rotulo,
  rotuloDaSegunda,
  duasSeries = false,
  colunas = false,
  valor,
  eixo = valor,
  dinheiro = false,
}: {
  resumo: string;
  pontos: Ponto[];
  segunda: Ponto[] | null;
  rotulo: string;
  rotuloDaSegunda: string;
  /** A segunda é outra medida do mesmo período, e não a comparação. */
  duasSeries?: boolean;
  colunas?: boolean;
  valor: (n: number) => string;
  eixo?: (n: number) => string;
  dinheiro?: boolean;
}) {
  const t = useT();
  const f = useFormato();
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);
  const dica = useRef<HTMLDivElement>(null);
  const [{ L, A }, setTamanho] = useState({ L: 800, A: 239 });
  const [foco, setFoco] = useState<{ i: number; x: number; y: number } | null>(null);

  // Desenhado na medida real da caixa: texto e traço nunca esticam.
  useLayoutEffect(() => {
    const no = caixa.current;
    if (!no) return;
    const medir = () => {
      if (no.clientWidth) setTamanho({ L: no.clientWidth, A: no.clientHeight });
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(no);
    return () => observador.disconnect();
  }, []);

  useEffect(() => {
    const sumir = () => setFoco(null);
    document.addEventListener("scroll", sumir, true);
    return () => document.removeEventListener("scroll", sumir, true);
  }, []);

  useLayoutEffect(() => {
    const no = dica.current;
    if (!no || !foco) return;
    no.style.left = `${Math.min(innerWidth - no.offsetWidth - 12, Math.max(12, foco.x + 16))}px`;
    no.style.top = `${Math.min(innerHeight - no.offsetHeight - 12, Math.max(12, foco.y - 48))}px`;
  }, [foco]);

  const n = pontos.length;
  const teto = tetoDoEixo(
    [...pontos, ...(segunda ?? [])].map((p) => p.valor),
    dinheiro,
  );
  const largura = L - ESQUERDA - DIREITA;
  const altura = A - TOPO - BASE;
  const chao = A - BASE;
  const passo = largura / Math.max(1, n);
  const x = (i: number) => {
    if (colunas) return ESQUERDA + (i + 0.5) * passo;
    return n === 1 ? ESQUERDA + largura / 2 : ESQUERDA + (i / (n - 1)) * largura;
  };
  const y = (v: number) => TOPO + altura - (v / teto) * altura;
  const tracar = (serie: Ponto[]) => curva(serie.map((p, i) => ({ x: x(i), y: y(p.valor) })));
  const fechar = (caminho: string) =>
    n > 1 ? `${caminho} L${x(n - 1)},${chao} L${x(0)},${chao} Z` : "";
  const principal = tracar(pontos);
  const outra = segunda ? tracar(segunda) : "";
  const marcas = [
    ...new Set(
      (largura < 260 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((p) => Math.round((n - 1) * p)),
    ),
  ];
  const ancora = (i: number) => {
    if (n === 1) return "middle";
    return i === 0 ? "start" : i === n - 1 ? "end" : "middle";
  };
  const coluna = (i: number, v: number) => {
    const b = Math.min(40, passo * 0.62);
    const topo = y(v);
    const h = Math.max(0, chao - topo);
    if (!h) return "";
    const r = Math.min(6, b / 2, h);
    const e = x(i) - b / 2;
    const d = x(i) + b / 2;
    return `M${e},${chao} V${topo + r} Q${e},${topo} ${e + r},${topo} H${d - r} Q${d},${topo} ${d},${topo + r} V${chao} Z`;
  };
  const focado = foco ? pontos[foco.i] : undefined;
  const segundaFocada = foco ? segunda?.[foco.i] : undefined;

  return (
    <>
      <div className="chart-context">
        <div className="chart-summary">
          {resumo}{" "}
          <span className="muted">
            · {n} {n === 1 ? t("dia") : t("dias")}
          </span>
        </div>
        <div className="legend">
          <span>
            <i className={`legend-key ${colunas ? "bars" : duasSeries ? "" : "gradient"}`} />
            {rotulo}
          </span>
          {segunda ? (
            <span>
              <i className={`legend-key ${duasSeries ? "green" : "dashed"}`} />
              {rotuloDaSegunda}
            </span>
          ) : null}
        </div>
      </div>
      <div ref={caixa} className="chart-wrap" onPointerLeave={() => setFoco(null)}>
        <svg
          className="chart-svg"
          viewBox={`0 0 ${L} ${A}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${resumo}: ${valor(pontos.reduce((s, p) => s + p.valor, 0))}. ${t("Use Ver dados para a tabela completa.")}`}
        >
          <defs>
            <Degrade id={`${id}l`} cor={[AZUL, VERDE]} ate={[1, 1]} deitado />
            <Degrade id={`${id}a`} cor={[AZUL, AZUL]} ate={[0.23, 0.015]} />
            <Degrade id={`${id}s`} cor={[VERDE, VERDE]} ate={[0.14, 0]} />
            <Degrade id={`${id}c`} cor={[AZUL, AZUL]} ate={[1, 0.45]} />
          </defs>
          {[0, 1, 2, 3, 4].map((i) => {
            const v = (teto * i) / 4;
            return (
              <g key={i}>
                <line className="chart-grid" x1={ESQUERDA} x2={L - DIREITA} y1={y(v)} y2={y(v)} />
                <text className="chart-text" x={ESQUERDA - 10} y={y(v) + 4} textAnchor="end">
                  {eixo(v)}
                </text>
              </g>
            );
          })}
          {colunas ? (
            pontos.map((p, i) => (
              <path
                key={p.dia}
                className={`chart-bar ${i === n - 1 ? "chart-bar-highlight" : ""} ${foco?.i === i ? "is-active" : ""}`}
                d={coluna(i, p.valor)}
                fill={`url(#${id}c)`}
              />
            ))
          ) : (
            <>
              <path className="chart-area" d={fechar(principal)} fill={`url(#${id}a)`} />
              <path
                className="chart-line"
                style={{ stroke: duasSeries ? AZUL : `url(#${id}l)` }}
                d={principal}
              />
              <circle
                cx={x(n - 1)}
                cy={y(pontos[n - 1]?.valor ?? 0)}
                r="3.5"
                fill={duasSeries ? AZUL : VERDE}
                stroke="var(--color-surface)"
                strokeWidth="2"
              />
            </>
          )}
          {segunda && duasSeries ? (
            <>
              <path className="chart-area-secondary" d={fechar(outra)} fill={`url(#${id}s)`} />
              <path className="chart-line" style={{ stroke: VERDE }} d={outra} />
            </>
          ) : null}
          {segunda && !duasSeries ? <path className="chart-prev" d={outra} /> : null}
          {segunda?.length === 1 ? (
            <circle
              cx={x(0)}
              cy={y(segunda[0]?.valor ?? 0)}
              r="3"
              fill={duasSeries ? VERDE : "var(--d-muted)"}
            />
          ) : null}
          {foco && focado ? (
            <>
              <line
                className="chart-focus-line"
                x1={x(foco.i)}
                x2={x(foco.i)}
                y1={TOPO}
                y2={chao}
              />
              {colunas ? null : (
                <circle className="chart-focus-dot" cx={x(foco.i)} cy={y(focado.valor)} r="4" />
              )}
            </>
          ) : null}
          {marcas.map((i) => (
            <text key={i} className="chart-text" x={x(i)} y={A - 4} textAnchor={ancora(i)}>
              {f.dia(pontos[i]?.dia ?? "")}
            </text>
          ))}
        </svg>
        <div
          className="chart-hotspot"
          style={{ left: ESQUERDA, right: DIREITA, top: TOPO, bottom: BASE }}
        >
          {pontos.map((p, i) => {
            const de = colunas ? i * passo : i === 0 ? 0 : (x(i - 1) + x(i)) / 2 - ESQUERDA;
            const ate = colunas
              ? (i + 1) * passo
              : i === n - 1
                ? largura
                : (x(i) + x(i + 1)) / 2 - ESQUERDA;
            const par = segunda?.[i];
            return (
              <button
                key={p.dia}
                type="button"
                className="chart-hit"
                style={{
                  position: "absolute",
                  left: de,
                  width: Math.max(0, ate - de),
                  height: "100%",
                }}
                aria-label={`${f.dia(p.dia)}, ${rotulo}: ${valor(p.valor)}${par ? `, ${rotuloDaSegunda}: ${valor(par.valor)}` : ""}`}
                onPointerMove={(e) => setFoco({ i, x: e.clientX, y: e.clientY })}
                onFocus={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setFoco({ i, x: r.left, y: r.top });
                }}
                onBlur={() => setFoco(null)}
              />
            );
          })}
        </div>
      </div>
      {focado
        ? createPortal(
            <div className="dash3">
              <div ref={dica} className="chart-tooltip visible" role="tooltip">
                <div className="tooltip-title">{f.dia(focado.dia)}</div>
                <div>
                  {rotulo}: {valor(focado.valor)}
                </div>
                {segundaFocada ? (
                  <div>
                    {rotuloDaSegunda}: {valor(segundaFocada.valor)}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

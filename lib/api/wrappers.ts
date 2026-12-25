/**
 * Wrappers canônicos de API (sucesso e erro).
 *
 * Toda rota `/api/v1/*` DEVE usar `ok()` / `fail()` em vez de NextResponse direto.
 * Garante:
 *  - Formato consistente { data, meta? } / { error: { code, message, details? } }
 *  - Header X-Request-Id correlacionando com audit log
 *  - Status codes corretos (200/201/204/400/401/403/404/409/422/429/500)
 */

import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import type { ApiErrorCode } from "@/lib/api/errors";
import { logger } from "@/lib/logger";

// -----------------------------------------------------------------------------
// Tipos públicos
// -----------------------------------------------------------------------------

export type CursorMeta = {
  cursor?: string | null;
  has_more?: boolean;
  total?: number | null;
};

export type ApiSuccess<T> = {
  data: T;
  meta?: CursorMeta & Record<string, unknown>;
};

export type ApiError = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

type OkOptions = {
  status?: 200 | 201 | 204;
  meta?: ApiSuccess<unknown>["meta"];
  requestId?: string;
  headers?: HeadersInit;
};

export function ok<T>(data: T, opts: OkOptions = {}): NextResponse<ApiSuccess<T>> {
  const { status = 200, meta, requestId, headers } = opts;
  const body: ApiSuccess<T> = meta ? { data, meta } : { data };

  const res = NextResponse.json(body, { status, headers });
  res.headers.set("X-Request-Id", requestId ?? randomUUID());
  return res;
}

type FailOptions = {
  details?: unknown;
  requestId?: string;
  headers?: HeadersInit;
};

/**
 * O jeito de falar do Postgres, do PostgREST, do Node e do fetch, sempre em inglês. As rotas repassam
 * `error.message` em centenas de `fail(..., 500)`, e o texto entrega nome de tabela, coluna,
 * restrição e host a quem chamou. O que o time escreveu em português passa.
 * ponytail: reconhece por texto; se um erro novo escapar, some a expressão aqui (o teste lista os casos).
 */
const TEXTO_DE_MAQUINA =
  /\b(relation|column|constraint|violates|schema cache|syntax error|permission denied|row-level security|duplicate key|invalid input|null value|does not exist|could not|cannot|canceling statement|statement timeout|deadlock|connection|password authentication|fetch failed|socket|timed? ?out|unexpected (token|end)|is not (a function|defined|valid)|JWT|JWS|E(CONN|NOTFOUND|HOSTUNREACH|PIPE|AI_AGAIN)\w*|PGRST\d+)\b/i;

export const ERRO_INTERNO = "Erro interno. Tente novamente em instantes.";

export function fail(
  code: ApiErrorCode | (string & {}),
  message: string,
  status: number,
  opts: FailOptions = {},
): NextResponse<ApiError> {
  const requestId = opts.requestId ?? randomUUID();
  let { details } = opts;
  if (status >= 500) {
    // Troca só o texto de máquina: as contagens e nomes que a rota pôs em `details` seguem inteiros.
    const limpo = <V>(valor: V): V =>
      valor === undefined
        ? valor
        : (JSON.parse(
            JSON.stringify(valor, (_, v: unknown) =>
              typeof v === "string" && TEXTO_DE_MAQUINA.test(v) ? ERRO_INTERNO : v,
            ),
          ) as V);
    const [mensagemLimpa, detalhesLimpos] = [limpo(message), limpo(details)];
    if (mensagemLimpa !== message || JSON.stringify(detalhesLimpos) !== JSON.stringify(details)) {
      // A causa fica no log, achável pelo `X-Request-Id` que quem chamou recebeu.
      logger.error("[api] falha interna", { requestId, code, status, mensagem: message, details });
      message = mensagemLimpa;
      details = detalhesLimpos;
    }
  }
  const body: ApiError = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };

  const res = NextResponse.json(body, { status, headers: opts.headers });
  res.headers.set("X-Request-Id", requestId);
  return res;
}

// -----------------------------------------------------------------------------
// Atalhos comuns
// -----------------------------------------------------------------------------

export const noContent = (requestId?: string) => {
  const res = new NextResponse(null, { status: 204 });
  res.headers.set("X-Request-Id", requestId ?? randomUUID());
  return res;
};

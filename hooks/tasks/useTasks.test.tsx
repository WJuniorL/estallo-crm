import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/lib/query/client";

import { useTasks } from "./useTasks";

const resposta = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status });

function montar() {
  const client = makeQueryClient();
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retryDelay: 1 },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useTasks({ lead_id: "l-1" }), { wrapper });
}

afterEach(() => vi.unstubAllGlobals());

it("servidor trocando de versão (502 passageiro) não deixa a lista em erro", async () => {
  const fetchFalso = vi
    .fn()
    .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
    .mockImplementation(async () => resposta(200, { data: { tasks: [{ id: "t-1" }] } }));
  vi.stubGlobal("fetch", fetchFalso);

  const { result } = montar();
  await waitFor(() => expect(result.current.tarefas).toHaveLength(1));
  expect(result.current.falhou).toBe(false);
  expect(fetchFalso).toHaveBeenCalledTimes(2);
});

it("recusa (403) aparece na hora, sem repetir", async () => {
  const fetchFalso = vi.fn(async () =>
    resposta(403, { error: { code: "forbidden_role", message: "Não" } }),
  );
  vi.stubGlobal("fetch", fetchFalso);

  const { result } = montar();
  await waitFor(() => expect(result.current.falhou).toBe(true));
  expect(fetchFalso).toHaveBeenCalledTimes(1);
});

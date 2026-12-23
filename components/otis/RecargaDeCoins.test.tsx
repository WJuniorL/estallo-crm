// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { IdiomaProvider } from "@/lib/i18n/IdiomaProvider";
import { ApiError } from "@/lib/api/types";

import { RecargaDeCoins } from "./RecargaDeCoins";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", () => ({ apiClient: { post } }));

afterEach(cleanup);

it("o administrador vê os quatro pacotes e o aviso de modo de teste", () => {
  render(<RecargaDeCoins admin disponivel teste retorno={null} />);
  expect(screen.getAllByRole("button")).toHaveLength(4);
  expect(screen.getByText("Pagamento em modo de teste: nenhuma cobrança real é feita.")).toBeTruthy();
});

it("os outros papéis são mandados ao administrador, sem botão", () => {
  render(<RecargaDeCoins admin={false} disponivel teste={false} retorno={null} />);
  expect(screen.getByText("Peça ao administrador para recarregar os Otis Coins.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("na volta do pagamento não promete saldo que ainda não entrou", () => {
  render(<RecargaDeCoins admin disponivel teste={false} retorno="paga" />);
  expect(screen.getByRole("status").textContent).toContain("quando o pagamento é confirmado");
  expect(screen.queryByText(/modo de teste/)).toBeNull();
});

it("com a recarga indisponível não há botão nem para o administrador", () => {
  render(<RecargaDeCoins admin disponivel={false} teste retorno={null} />);
  expect(screen.getByText("A recarga ainda não está disponível.")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

it("o erro do servidor aparece em espanhol, pelo código", async () => {
  post.mockRejectedValue(new ApiError(503, "provedor_indisponivel", undefined, "r1", "O provedor de pagamento não respondeu."));
  render(
    <IdiomaProvider locale="es">
      <RecargaDeCoins admin disponivel teste={false} retorno={null} />
    </IdiomaProvider>,
  );
  fireEvent.click(screen.getAllByRole("button")[0]!);
  expect((await screen.findByRole("alert")).textContent).toMatch(/^El proveedor de pago/);
});

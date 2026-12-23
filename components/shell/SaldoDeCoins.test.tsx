import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  auth: { current: null as unknown },
  saldo: { current: undefined as unknown },
}));
vi.mock("@/hooks/auth/AuthProvider", () => ({ useAuth: () => h.auth.current }));
vi.mock("@/hooks/otis/useSaldoDeCoins", () => ({ useSaldoDeCoins: () => ({ data: h.saldo.current }) }));
vi.mock("@/hooks/i18n/useT", () => ({ useT: () => (s: string) => s }));
vi.mock("@/hooks/i18n/useLocaleDeData", () => ({ useTagDeIdioma: () => "pt-BR" }));

import { SaldoDeCoins } from "./SaldoDeCoins";

const comPapel = (role: string) => ({
  user: { is_platform_admin: false, support: null },
  activeOrg: { role, interface_settings: null },
});

beforeEach(() => {
  h.auth.current = comPapel("admin");
  h.saldo.current = { total: 2340, franquia_concedida: 5000 };
});
afterEach(cleanup);

it("mostra o saldo e leva à tela de uso", () => {
  render(<SaldoDeCoins />);
  const chip = screen.getByTestId("saldo-de-coins");
  expect(chip.textContent).toContain("2.340 OC");
  expect(chip.getAttribute("data-estado")).toBe("normal");
  expect(chip.getAttribute("href")).toBe("/app/ai/usage");
});

it("saldo baixo (20% ou menos da franquia) fica em aviso", () => {
  h.saldo.current = { total: 900, franquia_concedida: 5000 };
  render(<SaldoDeCoins />);
  expect(screen.getByTestId("saldo-de-coins").getAttribute("data-estado")).toBe("baixo");
});

it("zerado: vermelho, '0 OC · Recarregar' e o clique vai ao bloco de recarga", () => {
  h.saldo.current = { total: 0, franquia_concedida: 5000 };
  render(<SaldoDeCoins />);
  const chip = screen.getByTestId("saldo-de-coins");
  expect(chip.getAttribute("data-estado")).toBe("zerado");
  expect(chip.textContent).toContain("0 OC");
  expect(chip.textContent).toContain("Recarregar");
  expect(chip.getAttribute("href")).toBe("/app/ai/usage#recarga");
});

it("gerente vê o saldo, mas zerado não é mandado a uma recarga que só o administrador faz", () => {
  h.auth.current = comPapel("manager");
  h.saldo.current = { total: 0, franquia_concedida: 5000 };
  render(<SaldoDeCoins />);
  const chip = screen.getByTestId("saldo-de-coins");
  expect(chip.textContent).not.toContain("Recarregar");
  expect(chip.getAttribute("href")).toBe("/app/ai/usage");
});

it.each(["agent", "viewer"])("%s não vê o chip", (papel) => {
  h.auth.current = comPapel(papel);
  render(<SaldoDeCoins />);
  expect(screen.queryByTestId("saldo-de-coins")).toBeNull();
});

it("organização isenta (sem linha de saldo) ou leitura falha: sem chip", () => {
  h.saldo.current = null;
  render(<SaldoDeCoins />);
  expect(screen.queryByTestId("saldo-de-coins")).toBeNull();
  cleanup();
  h.saldo.current = undefined;
  render(<SaldoDeCoins />);
  expect(screen.queryByTestId("saldo-de-coins")).toBeNull();
});

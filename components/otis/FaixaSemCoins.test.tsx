// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { FaixaSemCoins } from "./FaixaSemCoins";

afterEach(cleanup);

it("o administrador vê o caminho para a recarga", () => {
  render(<FaixaSemCoins admin />);
  expect(screen.getByRole("link", { name: "Recarregar Otis Coins" }).getAttribute("href")).toBe("/app/ai/usage#recarga");
});

it("os outros papéis são mandados ao administrador, sem link", () => {
  render(<FaixaSemCoins admin={false} />);
  expect(screen.getByText("Peça ao administrador para recarregar os Otis Coins.")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});

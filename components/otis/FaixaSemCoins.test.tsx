// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { FaixaSemCoins } from "./FaixaSemCoins";

afterEach(cleanup);

it("o administrador vê o caminho para Uso de IA", () => {
  render(<FaixaSemCoins admin />);
  expect(screen.getByRole("link", { name: "Ver uso de IA" }).getAttribute("href")).toBe("/app/ai/usage");
});

it("os outros papéis são mandados ao administrador, sem link", () => {
  render(<FaixaSemCoins admin={false} />);
  expect(screen.getByText("Peça ao administrador para repor o saldo.")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});

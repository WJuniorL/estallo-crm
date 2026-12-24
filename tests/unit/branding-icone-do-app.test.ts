// @vitest-environment node
import { describe, expect, it } from "vitest";

import { gerarIconeDoApp } from "@/lib/branding/icone-do-app";

describe("PNG real do aplicativo", () => {
  it.each([192, 512] as const)("desenha o símbolo em %i×%i", async (lado) => {
    const corpo = Buffer.from(await gerarIconeDoApp(lado));
    expect(corpo.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(corpo.readUInt32BE(16)).toBe(lado);
    expect(corpo.readUInt32BE(20)).toBe(lado);
  });
});

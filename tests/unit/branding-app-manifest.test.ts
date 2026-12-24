import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";

describe("manifest do aplicativo", () => {
  it("oferece os dois tamanhos reais do ícone e abre no CRM", async () => {
    const valor = await manifest();
    expect(valor.start_url).toBe("/app");
    expect(valor.icons).toEqual([
      { src: "/app-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png" },
    ]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fotoDoUsuario } from "./foto-do-usuario";

const EU = "11111111-1111-4111-8111-111111111111";
const ARQUIVO = "22222222-2222-4222-8222-222222222222.jpg";

describe("foto do usuário", () => {
  beforeEach(() => {
    window.__PUBLIC_ENV__ = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" } as never;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a foto enviada vence a do Google", () => {
    expect(
      fotoDoUsuario(EU, {
        foto_path: `avatares/${EU}/${ARQUIVO}`,
        avatar_url: "https://g.co/a.png",
      }),
    ).toBe(`https://x.supabase.co/storage/v1/object/public/brand-logos/avatares/${EU}/${ARQUIVO}`);
  });

  it("sem foto enviada, usa a do login; tirada, volta às iniciais", () => {
    expect(fotoDoUsuario(EU, { avatar_url: "https://g.co/a.png" })).toBe("https://g.co/a.png");
    expect(fotoDoUsuario(EU, { foto_path: "", avatar_url: "https://g.co/a.png" })).toBeNull();
  });

  it("não aceita caminho de outra pessoa nem endereço que não seja http", () => {
    expect(fotoDoUsuario(EU, { foto_path: `avatares/outra/${ARQUIVO}` })).toBeNull();
    expect(fotoDoUsuario(EU, { foto_path: `avatares/${EU}/../platform/x.png` })).toBeNull();
    expect(fotoDoUsuario(EU, { avatar_url: "javascript:alert(1)" })).toBeNull();
    expect(fotoDoUsuario(EU, null)).toBeNull();
  });
});

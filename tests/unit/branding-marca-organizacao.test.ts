import { describe, expect, it } from "vitest";

import { marcaDaOrganizacaoDeSettings } from "@/lib/branding/organizacao";

describe("ler `settings.branding` sem confiar em nada", () => {
  it("jsonb que não é objeto vira `null`, sem lançar", () => {
    // `settings` é jsonb livre: escrita manual, versão futura e migração pela
    // metade cabem lá. Isto roda no layout que embrulha `/app` inteiro — uma
    // exceção aqui é 500 em todas as telas do tenant, inclusive na tela onde o
    // admin corrigiria o valor.
    for (const lixo of [null, undefined, 42, "texto", [1, 2], { branding: 42 }, { branding: "azul" }, { branding: [1] }]) {
      expect(() => marcaDaOrganizacaoDeSettings(lixo)).not.toThrow();
      expect(marcaDaOrganizacaoDeSettings(lixo), JSON.stringify(lixo) ?? "undefined").toBeNull();
    }
  });

  it("campo de tipo errado vira `null`, não desce para a derivação", () => {
    // Um `accent_hex` numérico produziria um `envelope_malformado` apontando para
    // o campo errado no diagnóstico — o admin procuraria o defeito no lugar errado.
    expect(
      marcaDaOrganizacaoDeSettings({
        branding: { app_name: 7, accent_hex: { a: 1 }, logo_path: ["x"] },
      }),
    ).toEqual({ app_name: null, accent_hex: null, logo_path: null });
  });

  it("lê os dois campos e ignora o que não conhece", () => {
    // Chave desconhecida é código velho lendo dado novo — o estado NORMAL de um
    // rollback do kit, não a exceção.
    expect(
      marcaDaOrganizacaoDeSettings({
        visibility_mode: "own",
        branding: {
          app_name: "Loja da Ana",
          accent_hex: "#b3261e",
          logo_path: "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png",
          // `logo_url` NÃO é lido nesta camada, e continua no fixture de
          // propósito: é chave que existe no jsonb de clones antigos e a
          // asserção de que ela é IGNORADA é a metade do caso que uma leitura
          // "por spread" quebraria em silêncio.
          logo_url: "https://x/y.svg",
          updated_by: "u",
        },
      }),
    ).toEqual({
      app_name: "Loja da Ana",
      accent_hex: "#b3261e",
      logo_path: "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png",
    });
  });
});

import { describe, expect, it } from "vitest";

import { otisDaOrganizacao, type LinhaDoUso } from "./margem";

const LINHA: LinhaDoUso = {
  coins_consumidos: 100, coins_assistente: 10, chamadas: 4, chamadas_sem_custo: 1, custo_cents: 200,
  custo_assistente_cents: 20, coins_vendidos: 2500, recargas_cents: 14_700, recargas_sem_valor: 0,
  mensalidade_brl_cents: 4_990,
};

describe("margem por organização", () => {
  it("recargas e mensalidade menos custo convertido pelo câmbio", () => {
    expect(otisDaOrganizacao(LINHA, 5.4)).toMatchObject({
      custo_usd_cents: 200, mensalidade_brl_cents: 4_990, margem_brl_cents: 18_610, chamadas_sem_custo: 1,
    });
  });
  it("nenhuma chamada com custo: não medido, e a margem também", () => {
    expect(otisDaOrganizacao({ ...LINHA, chamadas_sem_custo: 4, custo_cents: 0 }, 5.4)).toMatchObject({ custo_usd_cents: null, margem_brl_cents: null });
  });
  it("recarga sem valor registrado: não medido, nunca estimado", () => {
    expect(otisDaOrganizacao({ ...LINHA, recargas_sem_valor: 1 }, 5.4)).toMatchObject({ recargas_brl_cents: null, margem_brl_cents: null });
  });
  it("sem movimento no período: zeros", () => {
    expect(otisDaOrganizacao(undefined, 5.4)).toMatchObject({ coins_consumidos: 0, custo_usd_cents: 0, margem_brl_cents: 0 });
  });
});

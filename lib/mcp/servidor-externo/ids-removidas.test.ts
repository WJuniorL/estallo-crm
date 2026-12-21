import { describe, expect, it } from "vitest";

import { semRemovidas, toolIdAceito } from "./ids";

describe("ferramentas da Agenda removidas", () => {
  it("versão antiga continua publicável, e a ferramenta não chega ao agente", () => {
    expect(toolIdAceito("crm_book_appointment", new Set())).toBe(true);
    expect(semRemovidas(["crm_book_appointment", "crm_list_stages"])).toEqual(["crm_list_stages"]);
  });
});

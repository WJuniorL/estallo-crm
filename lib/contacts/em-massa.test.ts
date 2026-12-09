import { describe, expect, it } from "vitest";

import { csvDosContatos } from "./em-massa";
import type { Contact } from "@/lib/types/contacts";

const contato = (p: Partial<Contact>): Contact =>
  ({ id: "c-1", name: "Ana", display_name: null, phone_number: "+5577997000332", email: null, tags: [], birthdate: null, source: "manual", created_at: "2026-12-01T10:00:00Z", last_activity_at: null, ...p }) as Contact;

describe("csvDosContatos", () => {
  it("cabeçalho, BOM, tags com ponto e vírgula e telefone intacto", () => {
    const csv = csvDosContatos([contato({ tags: ["vip", "retorno"] })]);
    expect(csv.startsWith("﻿nome,telefone,email,tags")).toBe(true);
    expect(csv).toContain('Ana,+5577997000332,,"vip;retorno"');
  });
  it("aspas e vírgula escapadas; fórmula neutralizada", () => {
    const csv = csvDosContatos([contato({ name: 'Ana "A", Silva' }), contato({ name: "=HYPERLINK(1)" }), contato({ name: "-x" })]);
    expect(csv).toContain('"Ana ""A"", Silva"');
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("'-x");
  });
});

import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { frameMediaBody } from "@/lib/agent-engine/edge/crm/get-lead-context";
import { MARCADOR_NAO_LIDA, MidiaNaoLegivelError } from "@/lib/messaging/media/derivable";
import { deriveMediaText, type DeriveDeps } from "@/lib/messaging/media/derive";
import { midiaDaMensagem, tamanhoDeclaradoOf } from "@/lib/waha/ingest";
import type { WahaPayload } from "@/lib/waha/envelope";

const TETO = 15 * 1024 * 1024;
const imagem = (fileLength: unknown, url: string | null = "http://waha/api/files/a.jpg"): WahaPayload =>
  ({
    id: "x",
    hasMedia: true,
    media: url ? { url, mimetype: "image/jpeg" } : null,
    _data: { message: { imageMessage: { fileLength } } },
  }) as unknown as WahaPayload;

describe("tamanho declarado pelo NOWEB", () => {
  it("lê número, texto e Long", () => {
    expect(tamanhoDeclaradoOf(imagem(10))).toBe(10);
    expect(tamanhoDeclaradoOf(imagem("20"))).toBe(20);
    expect(tamanhoDeclaradoOf(imagem({ low: 30, high: 0, unsigned: true }))).toBe(30);
    expect(tamanhoDeclaradoOf({ id: "x" } as WahaPayload)).toBeNull();
  });

  it("no teto baixa; um byte acima não baixa e avisa a IA", () => {
    expect(midiaDaMensagem(imagem(TETO), "inbound").baixar).toBe(true);
    const grande = midiaDaMensagem(imagem(TETO + 1), "inbound");
    expect(grande.baixar).toBe(false);
    expect(grande.metadata).toMatchObject({ media_status: "too_large" });
    expect(grande.colunas).toMatchObject({ media_derived_text: MARCADOR_NAO_LIDA, media_derived_status: "skipped" });
    expect(midiaDaMensagem(imagem(TETO + 1), "outbound").colunas).not.toHaveProperty("media_derived_text");
  });

  it("anexo anunciado sem URL fica registrado como falha", () => {
    expect(midiaDaMensagem(imagem(10, null), "inbound").metadata).toMatchObject({ media_status: "failed" });
  });
});

const deps = { extractPdf: async () => "do pdf", describeImage: async () => "da imagem" } as unknown as DeriveDeps;
const ler = (mime: string, buffer: Buffer) => deriveMediaText("document", buffer, mime, deps);

describe("leitura de documentos", () => {
  it("lê texto, CSV, DOCX e XLSX", async () => {
    expect(await ler("text/csv", Buffer.from("a,b"))).toBe("a,b");
    const docx = zipSync({ "word/document.xml": strToU8("<w:p><w:t>Olá &amp; tchau</w:t></w:p>") });
    expect(
      (await ler("application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.from(docx))).trim(),
    ).toBe("Olá & tchau");
    const xlsx = zipSync({
      "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Item</t></is></c></row><row r="2"><c r="A2"><v>42</v></c></row></sheetData></worksheet>',
      ),
    });
    expect(await ler("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", Buffer.from(xlsx))).toBe(
      "Item\n42",
    );
  });

  it("formato sem leitor é recusado em vez de voltar vazio", async () => {
    await expect(ler("application/zip", Buffer.from("x"))).rejects.toThrow(MidiaNaoLegivelError);
  });
});

describe("o que a IA lê quando não conseguiu abrir", () => {
  it("manda pedir ao cliente e não finge que leu", () => {
    const corpo = frameMediaBody("image", "olha isso", MARCADOR_NAO_LIDA);
    expect(corpo).toContain("NÃO pôde ser lido");
    expect(corpo).toContain("Legenda do cliente: olha isso");
    expect(corpo).not.toContain("já processou");
    expect(frameMediaBody("image", null, "um boleto")).toContain("Conteúdo: um boleto");
  });
});

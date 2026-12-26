/**
 * O contrato do formulário: cada erro que o editor mostra e cada resposta que a página pública recusa.
 *
 *     pnpm vitest run lib/forms/definicao.test.ts
 */
import { describe, expect, it } from "vitest";

import {
  campoNovo,
  cnpjValido,
  comChavesFinais,
  formularioNovo,
  formularioSchema,
  lerResposta,
  lerRespostas,
  mascararCpf,
  paraPublico,
  TIPOS_DE_CAMPO,
  type CampoDoForm,
  type FormularioInput,
} from "./definicao";
import { lerDefinicao } from "./operacao";
import { contraste, TEMAS_DO_FORMULARIO, textoSobre } from "./temas";

const FUNIL = "11111111-1111-4111-8111-111111111111";
const ETAPA = "22222222-2222-4222-8222-222222222222";

const valido = (): FormularioInput => ({ ...formularioNovo(), name: "Contato do site" });

/** As mensagens que o formulário alterado produz, com o caminho de cada uma. */
function erros(mudar: (f: FormularioInput) => void): Record<string, string> {
  const f = valido();
  mudar(f);
  const lido = formularioSchema.safeParse(f);
  return lido.success ? {} : Object.fromEntries(lido.error.issues.map((i) => [i.path.join("."), i.message]));
}

describe("formulário novo", () => {
  it("nasce com nome, e-mail e telefone, e só falta dar um nome a ele", () => {
    expect(formularioNovo().fields.map((c) => [c.label, c.destino, c.required])).toEqual([
      ["Nome", "nome", true],
      ["E-mail", "email", true],
      ["Telefone / WhatsApp", "telefone", true],
    ]);
    expect(erros((f) => void (f.name = " "))).toEqual({ name: "Dê um nome para o formulário." });
    expect(erros(() => {})).toEqual({});
  });

  it.each(TIPOS_DE_CAMPO)("o campo novo do tipo %s já nasce válido", (type) => {
    expect(erros((f) => f.fields.push(campoNovo(type, f.fields)))).toEqual({});
  });

  it("o segundo campo do mesmo tipo ganha outro rótulo e não disputa o destino do primeiro", () => {
    const { fields } = valido();
    const novo = campoNovo("email", fields);
    expect(novo.label).toBe("E-mail 2");
    expect(novo.destino).not.toBe("email");
  });
});

describe("erros do editor", () => {
  const casos: Array<[string, (f: FormularioInput) => void, string, RegExp]> = [
    ["rótulo vazio", (f) => void (f.fields[0]!.label = ""), "fields.0.label", /Escreva o texto do campo/],
    ["rótulo repetido, ignorando acento e maiúscula", (f) => void (f.fields[1]!.label = "NÓME"), "fields.1.label", /outro campo com este rótulo/],
    ["dois campos no mesmo destino", (f) => void f.fields.push({ ...campoNovo("text", f.fields), destino: "nome" }), "fields.3.destino", /já é salvo nesse destino/],
    ["campo personalizado não escolhido", (f) => void f.fields.push({ ...campoNovo("text", f.fields), destino: "campo_contato" }), "fields.3.campo", /Selecione o campo/],
    ["lista sem opções", (f) => void f.fields.push({ ...campoNovo("select", f.fields), options: [] }), "fields.3.options", /pelo menos uma opção/],
    ["opções repetidas", (f) => void f.fields.push({ ...campoNovo("radio", f.fields), options: ["Sim", "sim "] }), "fields.3.options", /opções repetidas/],
    ["sem telefone nem e-mail", (f) => void (f.fields = f.fields.slice(0, 1)), "fields", /telefone ou de e-mail/],
    ["nenhum campo", (f) => void (f.fields = []), "fields", /pelo menos um campo/],
    ["CPF em campo personalizado ficaria em claro", (f) => void f.fields.push({ ...campoNovo("cpf", f.fields), destino: "campo_contato", campo: "doc" }), "fields.3.destino", /não pode ser salvo/],
    ["funil sem etapa", (f) => void (f.pipeline_id = FUNIL), "stage_id", /Escolha a etapa/],
    ["etapa sem funil", (f) => void (f.stage_id = ETAPA), "pipeline_id", /Escolha o funil/],
    ["campo do lead num formulário sem funil", (f) => void f.fields.push({ ...campoNovo("text", f.fields), destino: "campo_lead", campo: "x" }), "fields.3.destino", /sem funil/],
    ["redirecionamento que não é http", (f) => void (f.config.apos.redirecionar_para = "javascript:alert(1)"), "config.apos.redirecionar_para", /https/],
    ["webhook que não é endereço", (f) => void (f.config.apos.webhook_url = "meu-site"), "config.apos.webhook_url", /https/],
    ["mensagem de sucesso vazia", (f) => void (f.config.apos.mensagem = ""), "config.apos.mensagem", /mensagem de sucesso/],
    ["texto do botão vazio", (f) => void (f.config.textos.botao = ""), "config.textos.botao", /texto do botão/],
    ["cor inválida", (f) => void (f.config.estilo.cores.botao = "red;}"), "config.estilo.cores.botao", /cor no formato/],
  ];
  it.each(casos)("%s", (_nome, mudar, caminho, mensagem) => {
    expect(erros(mudar)[caminho]).toMatch(mensagem);
  });
});

describe("temas", () => {
  it("formulário salvo com um tema aposentado mantém a configuração inteira", () => {
    const { config } = valido();
    config.estilo = { ...config.estilo, tema: "meia_noite", cores: { ...config.estilo.cores, fundo: "#0b1220" } };
    config.etiquetas = ["site"];
    const lida = lerDefinicao({ id: "f", form_fields: [], form_config: config }).config;
    expect(lida).toEqual(config);
  });

  it.each(TEMAS_DO_FORMULARIO.map((t) => [t.nome, t.cores] as const))("%s é legível", (_nome, c) => {
    for (const texto of [c.texto, c.rotulos]) expect(contraste(texto, c.fundo)).toBeGreaterThanOrEqual(4.5);
    for (const peca of [c.botao, c.destaque]) expect(contraste(peca, c.fundo)).toBeGreaterThanOrEqual(3);
    expect(contraste(textoSobre(c.botao), c.botao)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("chaves dos campos", () => {
  const campo = (key: string, label: string): CampoDoForm => ({ ...campoNovo("text"), key, label });

  it("campo gravado mantém a chave quando o rótulo muda; o novo recebe a dele", () => {
    const r = comChavesFinais([campo("cidade", "Onde você mora"), campo("tmp", "Estado")], new Set(["cidade"]));
    expect(r.map((c) => c.key)).toEqual(["cidade", "estado"]);
  });

  it("dois rótulos que dão a mesma chave não colidem, e chave reservada é desviada", () => {
    const r = comChavesFinais([campo("a", "Cidade"), campo("b", "cidade!"), campo("c", "utm_source")], new Set());
    expect(new Set(r.map((c) => c.key)).size).toBe(3);
    expect(r[2]!.key).toMatch(/^campo/);
  });
});

describe("respostas do visitante", () => {
  const ler = (type: CampoDoForm["type"], valor: unknown, extra: Partial<CampoDoForm> = {}) =>
    lerResposta({ ...campoNovo(type), required: false, ...extra }, valor, new Date("2026-12-26T12:00:00Z"));

  it.each([
    ["email", "ana@exemplo.com", "ana@exemplo.com"],
    ["phone", "+5511988887777", "+5511988887777"],
    ["cpf", "52998224725", "529.982.247-25"],
    ["cnpj", "11222333000181", "11.222.333/0001-81"],
    ["birthdate", "1990-02-28", "1990-02-28"],
    ["number", "3,5", 3.5],
    ["currency", "R$ 1.500,00", 1500],
    ["nps", "10", 10],
    ["select", "Opção 1", "Opção 1"],
    ["checkbox", "true", true],
  ] as const)("%s aceita %s", (type, bruto, valor) => {
    expect(ler(type, bruto)).toEqual({ valor });
  });

  it.each([
    ["email", "ana@"],
    ["phone", "11988887777"],
    ["phone", "+5511"],
    ["cpf", "11111111111"],
    ["cpf", "52998224724"],
    ["cnpj", "11222333000182"],
    ["birthdate", "1990-02-30"],
    ["birthdate", "2027-01-01"],
    ["number", "12x"],
    ["currency", "abc"],
    ["nps", "11"],
    ["select", "Outra"],
    ["text", "a".repeat(501)],
  ] as const)("%s recusa %s", (type, bruto) => {
    expect(ler(type, bruto)).toHaveProperty("erro");
  });

  it("obrigatório em branco é erro; opcional em branco não entra; oculto nunca cobra a pessoa", () => {
    expect(ler("text", "  ", { required: true })).toEqual({ erro: "Preencha este campo." });
    expect(ler("checkbox", false, { required: true })).toHaveProperty("erro");
    expect(ler("hidden", "", { required: true })).toEqual({ valor: null });
    const { valores, erros: e } = lerRespostas([{ ...campoNovo("text"), key: "a" }], { a: "", estranho: "x" });
    expect(valores).toEqual({});
    expect(e).toEqual({});
  });

  it("CNPJ alfanumérico vale; CPF sai mascarado", () => {
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true);
    expect(mascararCpf("529.982.247-25")).toBe("***.***.***-25");
  });
});

it("a página pública não recebe destino, responsável, etiquetas nem webhook", () => {
  const f = valido();
  f.config.apos.webhook_url = "https://segredo.exemplo.com/x";
  f.config.etiquetas = ["interna"];
  const texto = JSON.stringify(paraPublico({ token: "t", fields: f.fields, config: f.config }, null));
  for (const segredo of ["segredo.exemplo.com", "interna", "destino", "responsavel"]) expect(texto).not.toContain(segredo);
});

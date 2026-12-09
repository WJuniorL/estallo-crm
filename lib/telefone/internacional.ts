import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  isValidPhoneNumber,
  Metadata,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/max";

/**
 * Telefone internacional do campo `TelefoneInternacional` (mesma regra do
 * MedMargem): país pelo seletor ou pelo "+DDI" digitado, máscara do país e
 * valor em E.164. Metadados "max": os "min" aceitariam número BR sem DDD.
 * A validação que vale é a do servidor (`contactPatchSchemaDoPais`).
 */
export type Pais = { iso: CountryCode; nome: string; ddi: string; bandeira: string };

const nomes = new Intl.DisplayNames(["pt-BR"], { type: "region" });
const AMERICA_DO_SUL = new Set<string>(["AR", "BO", "CL", "CO", "EC", "GY", "PY", "PE", "SR", "UY", "VE"]);
// Bandeira por emoji (indicadores regionais), sem imagens.
const bandeira = (iso: string) => String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));
const alfabetica = (a: Pais, b: Pais) => a.nome.localeCompare(b.nome, "pt-BR");

/** Brasil, depois América do Sul em ordem alfabética, depois o resto em ordem alfabética. */
export const paises: Pais[] = (() => {
  const todos = getCountries().map((iso) => ({
    iso,
    nome: nomes.of(iso) ?? iso,
    ddi: getCountryCallingCode(iso),
    bandeira: bandeira(iso),
  }));
  return [
    ...todos.filter((p) => p.iso === "BR"),
    ...todos.filter((p) => AMERICA_DO_SUL.has(p.iso)).sort(alfabetica),
    ...todos.filter((p) => p.iso !== "BR" && !AMERICA_DO_SUL.has(p.iso)).sort(alfabetica),
  ];
})();
export const paisPorIso = (iso: string) => paises.find((p) => p.iso === iso);
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca por nome (sem acento) ou DDI ("55", "+55"). */
export function buscarPaises(termo: string): Pais[] {
  const t = semAcento(termo.trim());
  const ddi = t.replace(/^\+/, "");
  if (!t) return paises;
  return paises.filter((p) => semAcento(p.nome).includes(t) || (/^\d+$/.test(ddi) && p.ddi.startsWith(ddi)));
}

// Método público da classe Metadata que os tipos do pacote não declaram (país principal primeiro).
const metadata = new Metadata() as unknown as {
  getCountryCodesForCallingCode(ddi: string): string[] | undefined;
};
/** País principal de um DDI (1 → EUA, 44 → Reino Unido); undefined se o DDI não existe. */
export const paisDoDdi = (ddi: string) =>
  metadata.getCountryCodesForCallingCode(ddi)?.[0] as CountryCode | undefined;

function nacional(digitos: string, pais: CountryCode) {
  if (!digitos) return { mostrado: "", valor: "" };
  const mostrado = new AsYouType(pais).input(digitos);
  return {
    mostrado,
    valor: parsePhoneNumberFromString(digitos, pais)?.number ?? `+${getCountryCallingCode(pais)}${digitos}`,
  };
}

/**
 * Lê o texto digitado: "+DDI…" identifica o país; sem "+", vale o país do
 * seletor. Devolve o país, o número para mostrar e o valor (E.164 quando dá).
 */
export function lerDigitado(texto: string, pais: CountryCode) {
  const digitos = texto.replace(/\D/g, "");
  if (texto.trim().startsWith("+")) {
    const tipo = new AsYouType();
    tipo.input(`+${digitos}`);
    const ddi = tipo.getCallingCode();
    if (!ddi)
      return {
        pais,
        ddiDesconhecido: digitos.length >= 3,
        mostrado: texto.replace(/[^\d+ ()-]/g, ""),
        valor: digitos ? `+${digitos}` : "",
      };
    const iso = tipo.getCountry() ?? (getCountryCallingCode(pais) === ddi ? pais : (paisDoDdi(ddi) ?? pais));
    return { pais: iso, ddiDesconhecido: false, ...nacional(digitos.slice(ddi.length), iso) };
  }
  return { pais, ddiDesconhecido: false, ...nacional(digitos, pais) };
}

/** Valor gravado (E.164, ou dígitos BR legados) → país e número para o campo. */
export function separarTelefone(
  valor: string | null | undefined,
  padrao: CountryCode = "BR",
): { pais: CountryCode; mostrado: string } {
  const v = (valor ?? "").trim();
  if (!v) return { pais: padrao, mostrado: "" };
  const n = parsePhoneNumberFromString(v.startsWith("+") ? v : `+${v.replace(/\D/g, "")}`) ?? parsePhoneNumberFromString(v, "BR");
  if (!n) return { pais: "BR", mostrado: v };
  const pais = n.country ?? paisDoDdi(n.countryCallingCode) ?? "BR";
  return { pais, mostrado: new AsYouType(pais).input(n.nationalNumber) };
}

/** O número existe pelas regras do país (DDD, tamanho, prefixo)? O servidor só confere o formato. */
export const telefoneValido = (e164: string) => isValidPhoneNumber(e164);

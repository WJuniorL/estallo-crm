/** O proxy sobrescreve este cabeçalho com o método recebido do servidor HTTP. */
export const CABECALHO_METODO_HTTP = "x-metodo-da-requisicao";

export function ehLeituraHttp(metodo: string | null): boolean {
  return metodo === "GET" || metodo === "HEAD";
}

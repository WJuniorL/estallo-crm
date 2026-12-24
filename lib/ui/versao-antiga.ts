/**
 * Aba aberta antes de um deploy: a versão nova apaga os arquivos JS da antiga, e
 * a próxima tela que a aba carrega falha. `reset()` não resolve — o arquivo não
 * existe mais —, só recarregar a página resolve.
 */
const CHAVE = "recarregou-por-versao-antiga";
/** Falhou de novo logo depois de recarregar? Não é versão antiga: mostre o erro. */
const INTERVALO_MS = 60_000;

/** As duas formas em que o runtime do Turbopack acusa peça que não existe mais. */
export function ehErroDeVersaoAntiga(error: Error): boolean {
  return (
    error.name === "ChunkLoadError" ||
    /Failed to load chunk|module factory is not available/.test(error.message)
  );
}

/** Pode recarregar sozinho agora? Já deixa marcado, para nunca virar laço. */
export function podeRecarregarPorVersaoAntiga(error: Error, agora = Date.now()): boolean {
  if (!ehErroDeVersaoAntiga(error)) return false;
  try {
    const ultima = Number(window.sessionStorage.getItem(CHAVE) ?? 0);
    if (agora - ultima < INTERVALO_MS) return false;
    window.sessionStorage.setItem(CHAVE, String(agora));
    return true;
  } catch {
    return false; // sem storage não há como evitar o laço: fica o botão.
  }
}

import { describe, expect, it } from "vitest";

import { bloqueioDePublicacao, type EntradaDoBloqueio } from "./bloqueio-de-publicacao";

/** Um agente pronto para publicar: chave da instalação presente, número no ar. */
function pronto(over: Partial<EntradaDoBloqueio> = {}): EntradaDoBloqueio {
  return {
    temRascunhoVigente: true,
    formularioValido: true,
    alteracoesNaoSalvas: false,
    iaConfigurada: true,
    numero: { estado: "WORKING" },
    ...over,
  };
}

describe("bloqueioDePublicacao", () => {
  it("não bloqueia quando tudo está no lugar", () => {
    expect(bloqueioDePublicacao(pronto())).toBeNull();
  });

  it("bloqueia quando a instalação não tem a chave de IA", () => {
    expect(bloqueioDePublicacao(pronto({ iaConfigurada: false }))).toEqual({
      codigo: "ia_nao_configurada",
    });
  });

  // Número é requisito de ATENDER, não de rascunhar.
  it("bloqueia a publicação — e só ela — quando nenhum número foi escolhido", () => {
    expect(bloqueioDePublicacao(pronto({ numero: { estado: null } }))).toEqual({
      codigo: "sem_numero",
    });
  });

  it("bloqueia número que não está conectado, dizendo o estado", () => {
    expect(bloqueioDePublicacao(pronto({ numero: { estado: "SCAN_QR_CODE" } }))).toEqual({
      codigo: "numero_desconectado",
      estado: "SCAN_QR_CODE",
    });
  });

  it("aceita o estado do canal em minúsculas — é o mesmo estado", () => {
    expect(bloqueioDePublicacao(pronto({ numero: { estado: "working" } }))).toBeNull();
  });

  it("reporta o motivo de fora para dentro — rascunho antes de chave e número", () => {
    const tudoErrado = pronto({
      temRascunhoVigente: false,
      formularioValido: false,
      alteracoesNaoSalvas: true,
      iaConfigurada: false,
      numero: { estado: null },
    });
    expect(bloqueioDePublicacao(tudoErrado)).toEqual({ codigo: "sem_rascunho" });
    expect(bloqueioDePublicacao({ ...tudoErrado, temRascunhoVigente: true })).toEqual({
      codigo: "formulario_invalido",
    });
    expect(
      bloqueioDePublicacao({ ...tudoErrado, temRascunhoVigente: true, formularioValido: true }),
    ).toEqual({ codigo: "alteracoes_nao_salvas" });
  });
});

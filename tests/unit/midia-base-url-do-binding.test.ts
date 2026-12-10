import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as ModuloDeTranscricao from "@/lib/messaging/media/transcription";

/**
 * O worker de mídia e o ENDEREÇO do serviço de transcrição do `.env`: a chamada
 * leva a chave no cabeçalho, então destino interno é recusado antes de ela sair,
 * salvo o que o dono da instalação autorizou (#964, #1004). O motivo técnico vai
 * para o log; a Central só diz a quem avisar.
 */

const downloadMock = vi.fn();
const updateEqMock = vi.fn();
const inboxInsertMock = vi.fn();
const transcribeDoSvcMock = vi.fn(async () => "transcrição de mentira");
const provedorDeTranscricaoMock = vi.fn((_cfg: unknown) => ({
  transcribe: transcribeDoSvcMock,
}));

// O guarda de destino resolve o nome antes de julgar (é o "inclusive depois da
// resolução de DNS" do requisito). Aqui a resolução é controlada por variável:
// por padrão um IP público, e cada teste escolhe a resposta que quiser.
const dns = vi.hoisted(() => ({
  resposta: [] as Array<{ address: string; family: number }>,
  erro: null as Error | null,
}));
vi.mock("node:dns/promises", () => {
  const lookup = vi.fn(async () => {
    if (dns.erro) throw dns.erro;
    return dns.resposta;
  });
  // O default é obrigatório: sem ele o vitest recusa o mock na coleta.
  return { lookup, default: { lookup } };
});

/** A linha da mensagem: trocada de tipo conforme o caso (imagem / áudio). */
let linhaDaMensagem = {
  id: "msg1",
  organization_id: "org1",
  type: "image" as string,
  media_mime: "image/jpeg",
  media_storage_path: "org1/conv1/msg1.jpg",
  media_derived_status: null as string | null,
};

// O dublê de `admin` responde por TABELA (mensagem / Central) e deixa qualquer
// encadeamento passar.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (tabela: string) => {
      const linha = tabela === "agent_inbox_items" ? null : linhaDaMensagem;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const terminais: any = {
        maybeSingle: async () => ({ data: linha, error: null }),
        single: async () => ({ data: linha, error: null }),
        insert: async (row: Record<string, unknown>) => {
          if (tabela === "agent_inbox_items") inboxInsertMock(row);
          return { error: null };
        },
        update: (patch: Record<string, unknown>) => {
          updateEqMock(patch);
          return { eq: () => ({ eq: async () => ({ error: null }) }) };
        },
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve({ data: linha ? [linha] : [], error: null }).then(resolve),
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const chain: any = new Proxy(terminais, {
        get: (alvo, prop) => (prop in alvo ? alvo[prop as keyof typeof alvo] : () => chain),
      });
      return chain;
    },
    storage: { from: () => ({ download: downloadMock }) },
  }),
}));

// `deriveMediaText` é a fronteira: os casos leem as deps que o worker passou.
vi.mock("@/lib/messaging/media/derive", () => ({
  deriveMediaText: vi.fn(async () => "derivado de mentira"),
  // O tipo `DeriveDeps` continua vindo do módulo real (import type abaixo).
}));

vi.mock("@/lib/agent-engine/edge/llm/credentials", () => ({
  resolveOrgLlmConfig: vi.fn(async () => ({
    provider: "openai",
    apiKey: "chave-da-instalacao",
    origemDaChave: "chave_da_instalacao",
    defaultModel: "gpt-6-luna",
    params: {},
    orcamento: { modo: "off", tetoCents: 0, efetivoEm: null, limiarPct: 80 },
    orcamentoIndisponivelPorque: null,
  })),
}));

vi.mock("@/lib/messaging/media/transcription", async (importOriginal) => ({
  // As funções puras (modelo e idiomas em vigor) seguem REAIS: o worker as usa
  // para montar o que vai ao provedor, e é isso que os casos conferem.
  ...(await importOriginal<typeof ModuloDeTranscricao>()),
  // A referência é resolvida na CHAMADA, não na fábrica: `vi.mock` é içado para
  // o topo do arquivo e um `const` de módulo ainda não existe nesse momento.
  apiTranscriptionProvider: (cfg: unknown) => provedorDeTranscricaoMock(cfg),
}));

// O worker lê o trio da transcrição pelo `env` — a régua do app (`lib/env.ts`)
// —, e não pelo `process.env` cru: `vi.stubEnv` já não alcança esse caminho. O
// módulo real continua inteiro; só as três chaves da transcrição passam a vir
// de um objeto que cada caso controla.
const transcricaoDoEnv = vi.hoisted(() => ({ apiKey: "", baseUrl: "", model: "", languages: "" }));
vi.mock("@/lib/env", async (importOriginal) => {
  const real = await importOriginal<{ env: Env }>();
  return {
    env: {
      ...real.env,
      get TRANSCRIPTION_API_KEY() {
        return transcricaoDoEnv.apiKey;
      },
      get TRANSCRIPTION_BASE_URL() {
        return transcricaoDoEnv.baseUrl;
      },
      get TRANSCRIPTION_MODEL() {
        return transcricaoDoEnv.model;
      },
      get TRANSCRIPTION_LANGUAGES() {
        return transcricaoDoEnv.languages;
      },
      get IA_DESTINOS_INTERNOS_PERMITIDOS() {
        return destinosInternosDoEnv.valor;
      },
    },
  };
});

/**
 * O trio da transcrição, do jeito que o `env` o entrega.
 *
 * Sem argumento, é o default do schema (vazio) — o caso "não configurei
 * serviço nenhum", que segue transcrevendo pela chave da OpenAI.
 */
function comTranscricaoNoEnv(t: Partial<typeof transcricaoDoEnv> = {}): void {
  Object.assign(transcricaoDoEnv, { apiKey: "", baseUrl: "", model: "", languages: "" }, t);
}

import { deriveMessageMedia } from "@/workers/media-derive-worker";
import { esquecerDestinosInternos } from "@/lib/automation/destinos-internos-autorizados";
import { deriveMediaText, type DeriveDeps } from "@/lib/messaging/media/derive";
import type { Env } from "@/lib/env";
import { logger } from "@/lib/logger";

function eventRow(attempts = 0) {
  return {
    id: "ev1",
    organization_id: "org1",
    event_type: "media.derive_requested",
    entity_kind: "message",
    entity_id: "msg1",
    payload: { message_id: "msg1" },
    metadata: {},
    consumed_by: [],
    attempts,
  };
}

/** As deps que o worker montou, ou erro explícito se a derivação nem começou. */
function depsDaChamada(): DeriveDeps {
  const chamada = vi.mocked(deriveMediaText).mock.calls[0];
  if (!chamada) throw new Error("deriveMediaText não foi chamado: a derivação parou antes das deps");
  const deps = chamada[3];
  if (!deps) throw new Error("deriveMediaText foi chamado sem deps");
  return deps;
}

/** A lista de destinos internos autorizados pelo dono da instalação (#1004). */
const destinosInternosDoEnv = vi.hoisted(() => ({ valor: "" }));

/**
 * Declara a lista do dono como o operador a escreve no `.env`. Quem a lê é o
 * `env` do app — o mesmo caminho da transcrição acima —, então o caso controla
 * por aqui, e não por `vi.stubEnv`.
 */
function comDestinosAutorizados(valor = ""): void {
  destinosInternosDoEnv.valor = valor;
}

/** O motivo técnico das recusas, que vai para o log. */
function recusas(): string[] {
  return vi.mocked(logger.warn).mock.calls.map((c) => String((c[1] as { recusa?: string } | undefined)?.recusa ?? ""));
}

/** Os corpos já escritos na Central: é por onde a recusa deixa rastro. */
function corposDaCentral(): string[] {
  return inboxInsertMock.mock.calls.map((c) =>
    String((c[0] as { body?: string } | undefined)?.body ?? ""),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  comTranscricaoNoEnv();
  comDestinosAutorizados();
  // A lista é memoizada em `globalThis` com TTL de 30s — sem isto, o primeiro
  // caso que a lê decide a lista de todos os outros e a suíte fica verde por
  // motivo nenhum.
  esquecerDestinosInternos();
  dns.erro = null;
  dns.resposta = [{ address: "93.184.216.34", family: 4 }];
  vi.stubEnv("OPENAI_API_KEY", "chave-da-instalacao");
  vi.spyOn(logger, "warn");
  linhaDaMensagem = {
    id: "msg1",
    organization_id: "org1",
    type: "image",
    media_mime: "image/jpeg",
    media_storage_path: "org1/conv1/msg1.jpg",
    media_derived_status: null,
  };
  downloadMock.mockResolvedValue({ data: { arrayBuffer: async () => new ArrayBuffer(8) }, error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("worker de mídia: o serviço de transcrição do .env", () => {
  it("usa o serviço de transcrição do .env, quando ele está configurado", async () => {
    comTranscricaoNoEnv({
      apiKey: "chave-do-servico",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "whisper-large-v3",
    });
    linhaDaMensagem = {
      ...linhaDaMensagem,
      type: "audio",
      media_mime: "audio/ogg",
      media_storage_path: "org1/conv1/msg1.ogg",
    };

    await deriveMessageMedia(eventRow());

    expect(provedorDeTranscricaoMock).toHaveBeenCalledWith({
      apiKey: "chave-do-servico",
      baseUrl: "https://api.groq.com/openai/v1",
      model: "whisper-large-v3",
      languages: [],
    });
  });

  // Trocar `whisper-1` por um modelo melhor da própria OpenAI não pode exigir
  // copiar a chave da organização para o `.env`: modelo e idioma do ambiente
  // valem também no caminho de sempre (sem TRANSCRIPTION_API_KEY).
  it("sem serviço próprio, modelo e idioma do .env vão para a transcrição com a chave da instalação", async () => {
    comTranscricaoNoEnv({ model: "gpt-transcribe", languages: "es" });
    linhaDaMensagem = {
      ...linhaDaMensagem,
      type: "audio",
      media_mime: "audio/ogg",
      media_storage_path: "org1/conv1/msg1.ogg",
    };

    await deriveMessageMedia(eventRow());

    expect(provedorDeTranscricaoMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gpt-transcribe", languages: ["es"] }),
    );
    expect(provedorDeTranscricaoMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: expect.anything() }),
    );
  });

  // Um `.env` antigo com o modelo do Groq e sem a chave própria transcrevia com
  // whisper-1 pela OpenAI. O update não pode passar a pedir `whisper-large-v3`
  // à OpenAI: o modelo do `.env` só vale nesse caminho sem BASE_URL.
  it("modelo e BASE_URL de outro serviço sem a chave própria: segue whisper-1 na OpenAI", async () => {
    comTranscricaoNoEnv({ model: "whisper-large-v3", baseUrl: "https://api.groq.com/openai/v1" });
    linhaDaMensagem = {
      ...linhaDaMensagem,
      type: "audio",
      media_mime: "audio/ogg",
      media_storage_path: "org1/conv1/msg1.ogg",
    };

    await deriveMessageMedia(eventRow());

    expect(provedorDeTranscricaoMock).toHaveBeenCalledWith(expect.objectContaining({ model: "whisper-1" }));
    expect(provedorDeTranscricaoMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: expect.anything() }),
    );
  });

  it("sem nada no .env, a transcrição segue com whisper-1 e sem idioma — o comportamento de sempre", async () => {
    comTranscricaoNoEnv();
    linhaDaMensagem = {
      ...linhaDaMensagem,
      type: "audio",
      media_mime: "audio/ogg",
      media_storage_path: "org1/conv1/msg1.ogg",
    };

    await deriveMessageMedia(eventRow());

    expect(provedorDeTranscricaoMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: "whisper-1", languages: [] }),
    );
  });

  it("não manda a chave do serviço de transcrição para endereço interno", async () => {
    comTranscricaoNoEnv({
      apiKey: "chave-do-servico",
      baseUrl: "http://169.254.169.254/v1",
    });

    await deriveMessageMedia(eventRow());
    const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

    expect(transcribeDoSvcMock).not.toHaveBeenCalled();
    expect(texto).not.toContain("transcrição de mentira");
    expect(recusas()).toContainEqual(expect.stringContaining("unsafe_url:private_host"));
    expect(corposDaCentral().some((b) => b.includes("não foi aceito como destino"))).toBe(true);
  });

  it("segue transcrevendo no serviço quando o endereço é aceito", async () => {
    comTranscricaoNoEnv({
      apiKey: "chave-do-servico",
      baseUrl: "https://api.groq.com/openai/v1",
    });

    await deriveMessageMedia(eventRow());
    const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

    expect(transcribeDoSvcMock).toHaveBeenCalledTimes(1);
    expect(texto).toBe("transcrição de mentira");
  });

  it("a chave só no ambiente não liga mais o serviço: a régua é o `env` (#964)", async () => {
    // Sabotagem: o `process.env` tem o trio inteiro, e é ele que a leitura ANTES
    // desta correção consultava — o serviço seria chamado com a chave e o
    // endereço crus. Agora quem responde é o `env` (o schema do app), e o
    // default dele é vazio: a transcrição segue pelo caminho de sempre.
    vi.stubEnv("TRANSCRIPTION_API_KEY", "chave-só-no-ambiente");
    vi.stubEnv("TRANSCRIPTION_BASE_URL", "https://api.groq.com/openai/v1");
    vi.stubEnv("TRANSCRIPTION_MODEL", "whisper-large-v3");
    comTranscricaoNoEnv();
    linhaDaMensagem = {
      ...linhaDaMensagem,
      type: "audio",
      media_mime: "audio/ogg",
      media_storage_path: "org1/conv1/msg1.ogg",
    };

    await deriveMessageMedia(eventRow());

    expect(provedorDeTranscricaoMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "chave-só-no-ambiente" }),
    );
    expect(provedorDeTranscricaoMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: "https://api.groq.com/openai/v1" }),
    );
  });

  // A lista de destinos internos é de quem paga a máquina; ela dispensa só a
  // recusa por endereço interno.
  describe("#1004: destinos internos autorizados pela INSTALAÇÃO", () => {
    it("1. interno que ninguém listou é recusado, e o aviso diz a quem avisar", async () => {
      comDestinosAutorizados();
      comTranscricaoNoEnv({ apiKey: "chave-do-servico", baseUrl: "http://10.1.2.7:8080/v1" });

      await deriveMessageMedia(eventRow());
      const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

      expect(transcribeDoSvcMock, "a chave saiu para um endereço interno").not.toHaveBeenCalled();
      expect(texto).not.toContain("transcrição de mentira");
      expect(recusas()).toContainEqual(expect.stringContaining("unsafe_url:private_host"));
      expect(corposDaCentral().some((b) => b.includes("avise o administrador da plataforma"))).toBe(true);
    });

    it("2. interno listado, e configurado pela INSTALAÇÃO, passa", async () => {
      comDestinosAutorizados("10.1.0.0/16");
      comTranscricaoNoEnv({ apiKey: "chave-do-servico", baseUrl: "http://10.1.2.7:8080/v1" });

      await deriveMessageMedia(eventRow());
      const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

      expect(transcribeDoSvcMock).toHaveBeenCalledTimes(1);
      expect(texto).toBe("transcrição de mentira");
    });

    it("4. listado, mas com protocolo que as guardas recusam, continua recusado", async () => {
      // Lista larga o bastante para cobrir tudo o que é IPv4 — e ainda assim o
      // literal IPv6 não passa: a lista dispensa a recusa por endereço interno,
      // e SÓ ela.
      comDestinosAutorizados("0.0.0.0/0");
      comTranscricaoNoEnv({ apiKey: "chave-do-servico", baseUrl: "http://[::1]:8080/v1" });

      await deriveMessageMedia(eventRow());
      const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

      expect(transcribeDoSvcMock).not.toHaveBeenCalled();
      expect(texto).not.toContain("transcrição de mentira");
      expect(recusas()).toContainEqual(expect.stringContaining("unsafe_url:ipv6_literal"));
    });

    it("5. nome que resolve para endereço FORA da lista é recusado", async () => {
      comDestinosAutorizados("10.1.0.0/16");
      comTranscricaoNoEnv({
        apiKey: "chave-do-servico",
        baseUrl: "https://coletor.interno.exemplo/v1",
      });
      dns.resposta = [{ address: "10.9.9.9", family: 4 }];

      await deriveMessageMedia(eventRow());
      const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

      expect(transcribeDoSvcMock, "decidiu pelo nome, sem olhar o endereço").not.toHaveBeenCalled();
      expect(texto).not.toContain("transcrição de mentira");
      expect(recusas()).toContainEqual(expect.stringContaining("unsafe_url:private_ip"));
    });

    it("CONTROLE: a lista não engole o caminho que já funcionava", async () => {
      // Sem ele, uma implementação que recusasse TUDO deixaria os seis casos
      // acima verdes — cinco deles esperam recusa.
      comDestinosAutorizados("10.1.0.0/16");
      comTranscricaoNoEnv({ apiKey: "chave-do-servico", baseUrl: "https://api.groq.com/openai/v1" });

      await deriveMessageMedia(eventRow());
      const texto = await depsDaChamada().transcriber.transcribe(Buffer.from("ogg"), "audio/ogg");

      expect(transcribeDoSvcMock).toHaveBeenCalledTimes(1);
      expect(texto).toBe("transcrição de mentira");
    });
  });
});

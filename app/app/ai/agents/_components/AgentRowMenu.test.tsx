/**
 * O agente PADRÃO (o que o onboarding cria) pode ser apagado como qualquer outro:
 * organização sem agente é válida. A recusa antiga (`cannot_archive_default`)
 * saiu da action e do menu — o item "Apagar" nunca fica desabilitado para ele.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentRow } from "@/hooks/ai/useAgent";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../_actions", () => ({
  archiveAgentAction: vi.fn(),
  duplicateAgentAction: vi.fn(),
  pauseAgentAction: vi.fn(),
  unpauseAgentAction: vi.fn(),
}));

import { toast } from "sonner";
import { archiveAgentAction } from "../_actions";
import { AgentRowMenu } from "./AgentRowMenu";

function agente(isDefault: boolean): AgentRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    organization_id: "00000000-0000-4000-8000-000000000002",
    name: "Atendente",
    description: null,
    system_prompt: "",
    is_active: true,
    is_default: isDefault,
    config: {},
    guardrails: null,
    active_kb_version_id: null,
    published_version_id: "00000000-0000-4000-8000-000000000003",
    archived_at: null,
    created_at: "2026-09-01T00:00:00Z",
    updated_at: "2026-09-01T00:00:00Z",
  };
}

async function abreMenu(isDefault: boolean) {
  const user = userEvent.setup({ delay: null });
  render(<AgentRowMenu agent={agente(isDefault)} />);
  await user.click(screen.getByRole("button", { name: "Menu de ações" }));
  return { user, arquivar: await screen.findByRole("menuitem", { name: "Apagar" }) };
}

describe("AgentRowMenu — o agente padrão também se apaga", () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    vi.mocked(archiveAgentAction).mockReset();
  });

  it("deixa Apagar habilitado para o padrão", async () => {
    const { arquivar } = await abreMenu(true);
    expect(arquivar).not.toHaveAttribute("aria-disabled");
    expect(arquivar).not.toHaveAttribute("title");
  });

  it("deixa Apagar habilitado para o agente comum", async () => {
    const { arquivar } = await abreMenu(false);
    expect(arquivar).not.toHaveAttribute("aria-disabled");
  });

  it("falha da action aparece como a frase dela, nunca o código cru", async () => {
    vi.mocked(archiveAgentAction).mockResolvedValue({ ok: false, error: "not_found", message: "Agente não encontrado." });
    const { user, arquivar } = await abreMenu(true);

    await user.click(arquivar);
    await user.click(await screen.findByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: "Apagar agente" }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("Agente não encontrado."));
  });
});

describe("AgentRowMenu — apagar pede duas confirmações", () => {
  beforeEach(() => vi.mocked(archiveAgentAction).mockReset());

  it("só apaga depois do aviso E do botão final", async () => {
    vi.mocked(archiveAgentAction).mockResolvedValue({ ok: true });
    const { user, arquivar } = await abreMenu(false);
    await user.click(arquivar);

    // 1ª confirmação: o botão final ainda nem existe e nada foi apagado.
    expect(screen.queryByRole("button", { name: "Apagar agente" })).toBeNull();
    expect(archiveAgentAction).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Continuar" }));

    // 2ª confirmação: ainda nada apagado até o clique final.
    const apagar = await screen.findByRole("button", { name: "Apagar agente" });
    expect(archiveAgentAction).not.toHaveBeenCalled();

    await user.click(apagar);
    await vi.waitFor(() =>
      expect(archiveAgentAction).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001"),
    );
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnexoSobDemanda } from "@/components/inbox/media/AnexoSobDemanda";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:anexo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const cartao = (extra: Partial<React.ComponentProps<typeof AnexoSobDemanda>> = {}) => (
  <AnexoSobDemanda messageId="m1" tipo="image" mime="image/jpeg" sizeBytes={2048} {...extra} />
);
const entregue = () => fetchMock.mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) });

describe("AnexoSobDemanda", () => {
  it("não pede o arquivo antes do clique", () => {
    const { container } = render(cartao());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector("img, video, a[href]")).toBeNull();
    expect(screen.getByRole("button", { name: /baixar imagem \(2,0 KB\)/i })).toBeInTheDocument();
  });

  it("baixa no clique só este anexo, mostra a imagem e amplia", async () => {
    entregue();
    render(cartao());
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    await waitFor(() => expect(screen.getByAltText("Imagem")).toHaveAttribute("src", "blob:anexo"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/messages/m1/media");
    fireEvent.click(screen.getByRole("button", { name: /ampliar imagem/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("falha temporária oferece tentar de novo", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 });
    render(cartao({ tipo: "video", mime: "video/mp4" }));
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    await screen.findByText("Tentar de novo");
    entregue();
    fireEvent.click(screen.getByRole("button", { name: /baixar/i }));
    await waitFor(() => expect(document.querySelector("video")).toHaveAttribute("src", "blob:anexo"));
  });

  it("documento é salvo com o nome original", async () => {
    entregue();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("Orcamento.pdf");
    });
    render(cartao({ tipo: "document", mime: "application/pdf", fileName: "Orcamento.pdf" }));
    fireEvent.click(screen.getByRole("button", { name: /baixar Orcamento\.pdf/i }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    click.mockRestore();
  });

  it("acima do limite não há botão, só o aviso", () => {
    render(cartao({ acimaDoLimite: true, naoLida: "x" }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/ultrapassa o tamanho máximo/)).toBeInTheDocument();
  });

  it("mostra ao atendente por que a IA não leu", () => {
    render(cartao({ naoLida: "o PDF não tem texto selecionável" }));
    expect(screen.getByText(/A IA não conseguiu ler.*sem|texto selecionável/)).toBeInTheDocument();
  });
});

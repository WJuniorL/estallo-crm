/** O botão clicado gira; o vizinho que divide o mesmo estado só desabilita. */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Button } from "@/components/ui/button";

afterEach(cleanup);

function Fileira() {
  const [ocupado, setOcupado] = useState(false);
  return (
    <>
      <Button disabled={ocupado} carregando={ocupado} onClick={() => setOcupado(true)}>Salvar</Button>
      <Button disabled={ocupado} carregando={ocupado}>Excluir</Button>
      <button onClick={() => setOcupado(false)}>terminar</button>
    </>
  );
}

const giro = (nome: string) => screen.getByRole("button", { name: nome }).querySelector("[data-giro]");

describe("Button carregando", () => {
  it("gira só o clicado, desabilita os dois e para quando a ação termina", async () => {
    render(<Fileira />);
    expect(giro("Salvar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(giro("Salvar")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBe("true");
    expect(giro("Excluir")).toBeNull();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "terminar" }));
    expect(giro("Salvar")).toBeNull();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
  });

  it("Enter no formulário também conta como clique no botão de envio", async () => {
    function Form() {
      const [enviando, setEnviando] = useState(false);
      return (
        <form onSubmit={(e) => { e.preventDefault(); setEnviando(true); }}>
          <input aria-label="nome" />
          <Button type="submit" carregando={enviando}>Enviar</Button>
        </form>
      );
    }
    render(<Form />);
    await userEvent.type(screen.getByLabelText("nome"), "x{Enter}");
    expect(giro("Enviar")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Enviar" })).toBeDisabled();
  });
});

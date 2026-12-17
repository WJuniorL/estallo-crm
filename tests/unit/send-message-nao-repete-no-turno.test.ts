/**
 * `send_message` não manda o MESMO texto duas vezes no mesmo turno.
 *
 * Medido em produção (2026-12-16, Elvis iPhone): três bolhas idênticas
 * ("Combinado! Assim que eu tiver a confirmação sobre o MagSafe, te aviso.") no
 * mesmo segundo, de um único turno — o modelo chamou a tool três vezes, até o
 * teto de MAX_SENDS_PER_TURN. Mesma técnica de `send-message-corpo-vazio.test.ts`:
 * o `execute` é closure sem ponto de injeção barato, então o teste prende o `if`
 * no corpo da tool, e a posição dele.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const FONTE = readFileSync(join(process.cwd(), "lib/agent-engine/agent/inbound-turn.ts"), "utf8");
const corpoDoSend = (() => {
  const i = FONTE.indexOf("send_message: tool({");
  const j = FONTE.indexOf("update_lead_state: tool({", i);
  expect(i).toBeGreaterThan(-1);
  expect(j).toBeGreaterThan(i);
  return FONTE.slice(i, j);
})();

describe("send_message recusa o texto já enviado no turno", () => {
  it("compara com `corposEnviados` e devolve erro que manda encerrar o turno", () => {
    expect(corpoDoSend).toMatch(/corposEnviados\.some\(/);
    expect(corpoDoSend).toContain("code: 'mensagem_repetida'");
    expect(corpoDoSend).toMatch(/encerre o turno/);
  });

  it("a recusa vem antes de qualquer envio (antes da foto e da cadeia de guardrails)", () => {
    const recusa = corpoDoSend.indexOf("'mensagem_repetida'");
    const cadeia = corpoDoSend.indexOf("prepararFotosDoProduto(");
    expect(recusa).toBeGreaterThan(-1);
    expect(cadeia).toBeGreaterThan(-1);
    expect(recusa).toBeLessThan(cadeia);
  });
});

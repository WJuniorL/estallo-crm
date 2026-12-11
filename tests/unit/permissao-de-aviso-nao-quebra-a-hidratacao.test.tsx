// @vitest-environment jsdom
/**
 * A hidratação usa o snapshot DO SERVIDOR. Se ele ler `Notification` do
 * navegador, quem bloqueou os avisos desenha um HTML diferente do recebido
 * (erro 418 do React em Configurações › Notificações).
 */
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

import { useNotificationPermission } from "@/hooks/notifications/useNotificationPermission";

afterEach(() => vi.unstubAllGlobals());

it("o render de servidor ignora a permissão do navegador", () => {
  vi.stubGlobal("Notification", { permission: "denied" });
  function Sonda() {
    return <p>{useNotificationPermission().permission}</p>;
  }
  expect(renderToString(<Sonda />)).toBe("<p>unsupported</p>");
});

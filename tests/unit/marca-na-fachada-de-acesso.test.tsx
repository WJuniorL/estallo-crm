import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { DEFAULT_APP_NAME } from "@/lib/branding";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: null } })) },
  })),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

it("a casca das telas de acesso mostra o logotipo da Estallo e o formulário", async () => {
  const { default: PublicLayout } = await import("@/app/(public)/layout");
  const html = renderToStaticMarkup(await PublicLayout({ children: <p>formulário</p> }));
  expect(html).toContain(`aria-label="${DEFAULT_APP_NAME}"`);
  expect(html).not.toContain("<img");
  expect(html).toContain("formulário");
});

/**
 * NENHUMA TELA CONGELADA — a regra de `docs/design-system/27-carregamento.md` como gate.
 *
 * O defeito que originou o teste: `app/app/loading.tsx` cobria a ENTRADA em
 * `/app/settings`, mas ir de `/app/settings/tenant` para `/app/settings/billing`
 * não troca o segmento que ele vigia, então a tela antiga ficava parada até o
 * servidor responder. 135 páginas estavam assim. Página nova sem `loading.tsx`
 * no próprio diretório reprova aqui.
 */
import fs from "node:fs";
import path from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();

/** Páginas estáticas, sem dado nenhum do servidor para esperar. */
const SEM_ESPERA = ["app/403", "app/500", "app/503", "app/support-ended", "app/legal/privacy", "app/legal/terms", "app/developer/documentation", "app/design"];

function arquivos(dir: string, casa: (nome: string) => boolean): string[] {
  return fs
    .readdirSync(path.join(RAIZ, dir), { recursive: true, encoding: "utf8" })
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`)
    .filter(casa);
}

const telas = [...arquivos("app", ehTela), ...arquivos("components", ehTela)];
function ehTela(f: string) {
  return f.endsWith(".tsx") && !f.endsWith(".test.tsx") && !f.startsWith("app/design/") && !f.startsWith("components/ui/");
}
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");

describe("toda página mostra que está carregando", () => {
  const paginas = arquivos("app", (f) => f.endsWith("/page.tsx")).map((f) => path.posix.dirname(f));

  it("a varredura enxerga as páginas (guarda de vacuidade)", () => {
    expect(paginas.length).toBeGreaterThan(130);
    expect(paginas).toContain("app/app/settings/billing");
  });

  it("⭐ tem `loading.tsx` ao lado do `page.tsx`", () => {
    const faltam = paginas.filter((d) => !SEM_ESPERA.includes(d) && !fs.existsSync(path.join(RAIZ, d, "loading.tsx")));
    expect(faltam, "crie o loading.tsx (components/carregamento/esqueletos.tsx tem os formatos)").toEqual([]);
  });

  it("a lista de exceções só cita página que existe", () => {
    expect(SEM_ESPERA.filter((d) => !paginas.includes(d))).toEqual([]);
  });
});

describe("bloco e navegação", () => {
  it("nenhum «Carregando…» solto: use <Carregando />", () => {
    const solto = /<(p|div|td|TableCell|li)\b[^>]*>\s*(\{t\("Carregando[^"]*"\)\}|Carregando…)\s*<\/\1>/;
    expect(telas.filter((f) => solto.test(ler(f).replace(/^\s*(\/\/|\*).*$/gm, "")))).toEqual([]);
  });

  it("quem navega com `router.push` usa o useRouter que acende a barra do topo", () => {
    const sem = telas.filter((f) => {
      if (!/^(app\/app|app\/admin|components)\//.test(f)) return false;
      const s = ler(f);
      return /router\.push\(/.test(s) && /import \{[^}]*\buseRouter\b[^}]*\} from "next\/navigation"/.test(s);
    });
    expect(sem, 'importe de "@/hooks/navegacao/useRouter"').toEqual([]);
  });
});

describe("todo botão que espera mostra que está ocupado", () => {
  const ESPERA = /(isPending|isSubmitting|pending|ocupad|salvando|enviando|busy|saving|sending|submitting|isFetchingNextPage)/i;

  function semSinal(f: string): string[] {
    const fonte = ler(f);
    if (!fonte.includes("disabled=")) return [];
    const sf = ts.createSourceFile(f, fonte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const achados: string[] = [];
    const visitar = (no: ts.Node) => {
      if (ts.isJsxOpeningElement(no) || ts.isJsxSelfClosingElement(no)) {
        const props = no.attributes.properties.filter(ts.isJsxAttribute);
        const prop = (n: string) => props.find((p) => p.name.getText() === n);
        const elemento = ts.isJsxOpeningElement(no) ? no.parent.getText() : no.getText();
        if (
          ["Button", "AlertDialogAction"].includes(no.tagName.getText()) &&
          ESPERA.test(prop("disabled")?.initializer?.getText() ?? "") &&
          !prop("carregando") &&
          !elemento.includes("animate-spin")
        ) {
          achados.push(`${f}:${sf.getLineAndCharacterOfPosition(no.getStart()).line + 1}`);
        }
      }
      ts.forEachChild(no, visitar);
    };
    visitar(sf);
    return achados;
  }

  it("⭐ `disabled` por espera vem com `carregando`", () => {
    expect(telas.flatMap(semSinal), "passe a mesma condição em `carregando` (components/ui/button.tsx)").toEqual([]);
  }, 60_000);
});

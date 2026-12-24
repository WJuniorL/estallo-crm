import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Toaster } from "sonner";
import { coresDaBarraDoNavegador } from "@/lib/branding/barra-do-navegador";
import { DEFAULT_APP_NAME } from "@/lib/branding";
import { REGUA_DO_PRODUTO } from "@/lib/branding/regua-do-produto";
import { ThemeProvider } from "@/lib/theme";
import { Providers } from "./providers";
import { PublicEnvScript } from "./public-env-script";
import "./globals.css";

// Fontes oficiais versionadas com licença OFL; build e runtime independem de rede.
const manrope = localFont({
  src: "./fonts/manrope-variable.ttf",
  weight: "200 800",
  display: "swap",
  variable: "--font-manrope",
});
const sora = localFont({
  src: "./fonts/sora-variable.ttf",
  weight: "100 800",
  display: "swap",
  variable: "--font-sora",
});
const jetbrains = localFont({
  src: "./fonts/jetbrainsmono-variable.ttf",
  weight: "100 800",
  display: "swap",
  variable: "--font-jetbrains",
});

/**
 * A marca é uma só: a da Estallo. O `template` faz as páginas filhas declararem
 * apenas o próprio nome ("Entrar") e herdarem o sufixo daqui.
 */
export async function generateMetadata(): Promise<Metadata> {
  const name = DEFAULT_APP_NAME;
  return {
    title: {
      default: `${name} — atendimento e vendas por WhatsApp com agentes de IA`,
      template: `%s · ${name}`,
    },
    description:
      "Centralize o atendimento por WhatsApp num funil só. Agentes de IA resolvem o que dá pra resolver e passam para o time humano o que importa — com tudo registrado. Multi-tenant, LGPD-nativo, feito para operações brasileiras.",
    applicationName: name,
    authors: [{ name }],
    keywords: ["CRM", "atendimento", "WhatsApp", "IA conversacional", "LGPD", "multi-tenant"],
    robots: { index: false, follow: false },
    // Sem esta linha o navegador pede `/favicon.ico`, que não existe: medido em
    // produção, o 404 é a `app/not-found.tsx` INTEIRA (19.435 bytes de HTML)
    // servida para um pedido de ícone, em toda navegação sem cache. Declarar
    // `/icon` faz o pedido ir para `app/icon.tsx`, que desenha o símbolo do produto.
    icons: { icon: "/icon", apple: "/app-icon/192" },
  };
}

/**
 * A cor da barra do navegador sai da RÉGUA, não de dois hexes redigitados aqui.
 * O porquê — inclusive por que isto NÃO deve virar `generateViewport()` lendo o
 * banco — está no cabeçalho de `lib/branding/barra-do-navegador.ts`.
 *
 * ─── As quatro linhas abaixo do `themeColor`, e por que não são enfeite ──────
 *
 * `viewportFit: "cover"` é PRÉ-REQUISITO, não acabamento. Sem ele o navegador
 * não estende o documento sob o notch, e aí `env(safe-area-inset-*)` devolve
 * **zero** em toda regra que o consulte — o CSS fica escrito e sem efeito. O
 * princípio 3 de `docs/design-system/screen-flow/07-responsive-strategy.md`
 * ("`safe-area-inset-bottom` em qualquer composer ou bottom-bar") estava escrito
 * desde abril de 2026 e não tinha como funcionar: faltava esta chave.
 *
 * `interactiveWidget: "resizes-content"` é o que faz o teclado virtual ENCOLHER
 * a área de conteúdo em vez de deslizar por cima dela. No padrão
 * (`resizes-visual`) o composer da conversa fica atrás do teclado — a mesma
 * classe de defeito do rodapé, só que causada pelo sistema.
 *
 * `width`/`initialScale` o Next já emitia por padrão; declarar aqui é o que
 * impede que acrescentar qualquer outra chave a este objeto apague o default
 * silenciosamente (o Next só emite o default quando NENHUMA das duas existe).
 * Nada de `maximumScale` nem `userScalable: false`: impedir o zoom é barreira
 * de acessibilidade, e quem lê a tela de perto precisa dele.
 */
export const viewport: Viewport = {
  themeColor: coresDaBarraDoNavegador(REGUA_DO_PRODUTO),
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

// Inline FOUC-prevention. Conteúdo é string literal estática (zero input do usuário),
// portanto seguro. Lê localStorage + prefers-color-scheme antes do primeiro paint.
const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('deskcomm-theme');var d=window.matchMedia('(prefers-color-scheme: dark)').matches;var r=(s==='dark'||s==='light')?s:((s==='system'||!s)&&d?'dark':'light');document.documentElement.setAttribute('data-theme',r);}catch(e){document.documentElement.setAttribute('data-theme','light');}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="pt-BR"
      data-theme="light"
      suppressHydrationWarning
      className={`${manrope.variable} ${sora.variable} ${jetbrains.variable}`}
    >
      <head>
        {/* Config pública do Supabase, em runtime. */}
        <PublicEnvScript />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      {/*
        `min-h-dvh` e não `min-h-screen`: `100vh` é a janela com a barra de
        endereço do navegador móvel RECOLHIDA, e esse valor nunca é corrigido.
        Com a barra visível — o estado em que toda página abre — o `<body>` mede
        mais que a janela e o documento nasce rolável sem ter conteúdo para
        rolar: um puxão de ~60px que não leva a nada, na primeira interação de
        quem abre o produto no celular. Princípio 2 de
        `docs/design-system/screen-flow/07-responsive-strategy.md`.
      */}
      <body className="min-h-dvh bg-bg font-sans text-text antialiased">
        <Providers>
          <ThemeProvider>{children}</ThemeProvider>
          {/*
            O AVISO VAI PARA BAIXO, e isto foi medido na tela.

            Com `position="top-right"` o sonner usa largura CHEIA abaixo de
            600px (regra dele, não nossa) — então no celular o aviso virava uma
            faixa colada no topo, **cobrindo a barra de navegação inteira**:
            hambúrguer, organização, busca e sino sumiam atrás dele. Visto em
            360px na agenda, com um aviso de quatro linhas.

            `position` é prop, não CSS: não dá para torná-la responsiva sem
            decidir layout em JavaScript, que é o que a casa recusa (pisca na
            hidratação). E a estratégia responsiva já pedia baixo nos DOIS
            tamanhos — "Desktop: bottom-right; Mobile: bottom-center,
            full-width com `safe-area-inset-bottom`". O código é que discordava.

            ⚠️ Isto muda o desktop também: o aviso passa do canto superior
            direito para o inferior direito.

            `mobileOffset` sobe o aviso acima do que o rodapé já ocupa — a barra
            de abas do celular (`components/shell/BarraInferior.tsx`) mora
            exatamente onde o aviso cairia. O número vem do contrato
            (`--rodape-ocupado`), não de uma constante aqui: é a mesma variável
            que o `<main>` desconta, então os dois nunca discordam. Quando não
            há barra, o `max()` cai na área segura do iOS (ou nos 8px).
          */}
          <Toaster
            position="bottom-right"
            richColors
            closeButton
            duration={4000}
            mobileOffset={{
              bottom:
                "calc(0.5rem + max(0.5rem, env(safe-area-inset-bottom, 0px), var(--rodape-ocupado, 0px)))",
              left: "0.75rem",
              right: "0.75rem",
            }}
          />
        </Providers>
      </body>
    </html>
  );
}

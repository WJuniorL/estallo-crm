/**
 * ONDE UM MÓDULO OPCIONAL APARECE depois de ligado.
 *
 * ─── O defeito que isto fecha ───────────────────────────────────────────────
 *
 * Quem administra a instalação liga um módulo em Recursos opcionais
 * (`/admin/sistema`) e a tela não diz o que mudou. O operador vai ao CRM, não
 * acha nada e conclui que o interruptor não funcionou — às vezes com razão
 * (dois módulos não criam porta nenhuma), às vezes sem (a porta existe e está
 * dentro de Configurações, onde ele não procurou).
 *
 * A informação já existia no produto, com UM consumidor só: a tela da EMPRESA
 * (`/app/settings/recursos`) mostra a porta via `portaDoModuloNaEmpresa()`. A
 * tela de quem LIGA não a tinha.
 *
 * ─── Por que aqui, e lido do menu ───────────────────────────────────────────
 *
 * Módulo puro, sem dependência de servidor: a tela do interruptor é um
 * componente de cliente, e qualquer coisa que arraste `logger`/Supabase para
 * dentro dela não compilaria. `ModuloOpcional` entra como importação de TIPO,
 * que é apagada na transpilação.
 *
 * As portas saem de `NAV_CATALOG` e o nome do grupo de `NAV_GROUPS` — nunca de
 * uma segunda lista escrita à mão, que divergiria na primeira tela que mudasse
 * de grupo. Vigiado em `tests/unit/porta-do-modulo-ligado.test.tsx`.
 */
import type { ModuloOpcional } from "@/lib/instalacao/modulos";

import { abaDaTela, NAV_CATALOG, type NavMetadata } from "./catalogo";

export interface PortaDoModulo {
  href: string;
  /** Rótulo da porta, como o menu a escreve. */
  label: string;
  /** Primeiro passo, como se lê na tela: "Menu" ou "Configurações". */
  grupo: string;
  /**
   * Passo DO MEIO: a aba da central de Configurações ("CRM", "Canais"…).
   *
   * Os campos são separados, e não um array de passos, por causa da catraca do espanhol: ela
   * resolve `t(porta.campo)` sobre o parâmetro de iteração e NÃO resolve `t(passo)` sobre elemento
   * de array (viraria "parâmetro livre"). Então a forma do dado é escolhida para que cada passo
   * possa ser traduzido no sítio da chamada.
   */
  hub?: string;
}

/**
 * Todas as portas do menu que este módulo acende, na ordem do menu. Vazio = o
 * módulo não cria porta — e vazio é a resposta honesta, não um palpite: mandar
 * o operador procurar no lugar errado é pior que dizer que não há lugar.
 */
/**
 * O caminho até QUALQUER porta do catálogo, derivado — nunca escrito à mão.
 *
 * Existe porque eu escrevi um à mão e errei: o texto de `login_codex` dizia
 * "Agente de IA › Credenciais", e `/app/ai/credentials` também é só-no-hub, então o caminho real
 * tem o passo "Central IA". Era o mesmo defeito que esta feature conserta, reproduzido na
 * prosa, e nenhuma guarda lia aquele campo. Hoje `foraDoMenu` é proibido de conter `›`
 * (`tests/unit/porta-do-modulo-ligado.test.tsx`) e quem precisa de caminho chama isto.
 *
 * `null` quando o `href` não está no catálogo — por exemplo uma tela de `/admin`, que tem
 * navegação própria (`components/admin/AdminSidebar.tsx`) e não passa por aqui.
 */
export function caminhoDaPorta(href: string): PortaDoModulo | null {
  const d = (NAV_CATALOG as readonly NavMetadata[]).find((x) => x.href === href);
  return d ? caminhoDe(d) : null;
}

function caminhoDe(d: NavMetadata): PortaDoModulo {
  const aba = d.sidebar ? undefined : abaDaTela(d.href);
  return {
    href: d.href,
    label: d.label,
    grupo: d.sidebar ? "Menu" : "Configurações",
    ...(aba ? { hub: aba.label } : {}),
  };
}

export function ondeOModuloAparece(modulo: ModuloOpcional): PortaDoModulo[] {
  return (NAV_CATALOG as readonly NavMetadata[]).filter((d) => d.modulo === modulo).map(caminhoDe);
}

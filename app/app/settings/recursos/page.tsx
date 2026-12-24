/**
 * Configurações › Sua empresa › Recursos opcionais.
 *
 * A TELA QUE FALTAVA (pedido do mantenedor, doc 73; desenho no doc 80): tudo o
 * que esta empresa pode ligar, num lugar só, com o estado e um botão que leva à
 * tela onde a chave mora. Antes, cada chave vivia perto do assunto dela, em pelo
 * menos nove telas, e ninguém sabia que existia.
 *
 * SÓ LEITURA, de propósito: ligar daqui criaria um segundo caminho de escrita
 * para a mesma chave. Quem liga continua sendo a tela do assunto. Exceção: a
 * Agenda não tem tela de assunto, então a chave dela mora aqui (pedido do dono).
 *
 * Gate = manager+. O admin vê tudo com "Ajustar"; o gerente vê a lista inteira,
 * mas só ganha o botão onde a tela de destino o aceita — link que morre em /403
 * ensina a não clicar. Atendente e leitor não veem: não decidem nada daqui.
 */
import { redirect } from "next/navigation";

import {
  Grupo,
  NaSecao,
  PaginaDeConfiguracao,
  type SecaoDaPagina,
} from "@/components/configuracoes/PaginaDeConfiguracao";
import { LinhaDoRecurso, LISTA_DE_RECURSOS } from "@/components/recursos-opcionais/LinhaDoRecurso";
import { requireAuth, resolveActiveOrg } from "@/lib/auth/server";
import { ROLE_RANK, type Role } from "@/lib/auth/types";
import { LINK_DE_SUPORTE } from "@/lib/branding";
import { traduzir } from "@/lib/i18n/dicionario";
import {
  MODULOS_DA_EMPRESA,
  RECURSOS_OPCIONAIS,
  ROTULO_DO_ESTADO,
  estadoDoRecurso,
  portaDoModuloNaEmpresa,
  type RecursoOpcional,
} from "@/lib/recursos-opcionais/catalogo";
import { fontesDaEmpresa } from "@/lib/recursos-opcionais/estado";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recursos opcionais" };

const SECOES: readonly SecaoDaPagina[] = [
  { id: "empresa", rotulo: "Da sua empresa", icone: "empresa" },
  { id: "agentes", rotulo: "Em cada agente", icone: "ia" },
  { id: "modulos", rotulo: "Módulos do CRM", icone: "modulos" },
];

const PAPEL_QUE_DECIDE: Record<Exclude<RecursoOpcional["quemDecide"], "dono_do_servidor">, Role> = {
  admin: "admin",
  manager: "manager",
};

export default async function RecursosOpcionaisPage() {
  const user = await requireAuth();
  const t = (texto: string) => traduzir(texto, user.idioma);
  const activeOrg = await resolveActiveOrg(user);
  if (!activeOrg) redirect("/app");
  const dono = user.is_platform_admin && !user.support;
  if (!dono && ROLE_RANK[activeOrg.role] < ROLE_RANK.manager) redirect("/403");

  const idioma = user.idioma;
  // Admin client: `platform_config` não tem policy. O id da organização vem da sessão.
  const fontes = await fontesDaEmpresa(createAdminClient(), activeOrg.orgId);
  const podeAbrir = (r: RecursoOpcional): boolean =>
    dono ||
    (r.quemDecide !== "dono_do_servidor" &&
      ROLE_RANK[activeOrg.role] >= ROLE_RANK[PAPEL_QUE_DECIDE[r.quemDecide]]);

  const modulos = MODULOS_DA_EMPRESA;
  const daEmpresa = RECURSOS_OPCIONAIS.filter((r) => r.nivel === "organizacao");
  const deCadaAgente = RECURSOS_OPCIONAIS.filter((r) => r.nivel === "agente");

  /** Recurso que depende de módulo que a Estallo não liberou: a empresa sabe que existe e a quem pedir. */
  const semModulo = (r: RecursoOpcional): boolean =>
    !!r.modulo && fontes.modulos !== null && !fontes.modulos.includes(r.modulo);

  const linha = (r: RecursoOpcional) => {
    const estado = estadoDoRecurso(r, fontes);
    const rotulo = semModulo(r)
      ? traduzir("Não liberado", idioma)
      : traduzir(ROTULO_DO_ESTADO[estado], idioma);
    return (
      <LinhaDoRecurso
        key={r.id}
        recurso={r}
        estado={estado}
        rotuloDoEstado={rotulo}
        ajustar={!semModulo(r) && r.href && podeAbrir(r) ? r.href : null}
        idioma={idioma}
      />
    );
  };

  return (
    <PaginaDeConfiguracao
      titulo={t("Recursos opcionais")}
      descricao={t("Tudo o que se liga e desliga, num lugar só. Cada recurso continua sendo ligado na tela dele: o botão Ajustar leva até lá.")}
      secoes={SECOES}
    >
      <NaSecao id="empresa">
        <Grupo titulo={t("Da sua empresa")} descricao={t("Valem para a empresa inteira.")}>
          <ul className={LISTA_DE_RECURSOS}>{daEmpresa.map(linha)}</ul>
        </Grupo>
      </NaSecao>

      <NaSecao id="agentes">
        <Grupo
          titulo={t("Em cada agente")}
          descricao={t("Estes se ligam em cada agente, em Agente de IA › Agentes.")}
        >
          <ul className={LISTA_DE_RECURSOS}>{deCadaAgente.map(linha)}</ul>
        </Grupo>
      </NaSecao>

      <NaSecao id="modulos">
        <Grupo
          titulo={t("Módulos do CRM")}
          descricao={
            <>
              {traduzir(
                "A Estallo libera estes módulos. Precisa de um que não está disponível?",
                idioma,
              )}{" "}
              <a href={LINK_DE_SUPORTE} className="font-medium text-foreground underline">
                {traduzir("Fale com o suporte", idioma)}
              </a>
            </>
          }
        >
          <ul className={LISTA_DE_RECURSOS}>
            {modulos.map((r) => {
              const estado = estadoDoRecurso(r, fontes);
              const porta = r.modulo ? portaDoModuloNaEmpresa(r.modulo) : null;
              return (
                <LinhaDoRecurso
                  key={r.id}
                  recurso={r}
                  estado={estado}
                  rotuloDoEstado={
                    estado === "ligado"
                      ? traduzir("Disponível", idioma)
                      : estado === "desligado"
                        ? traduzir("Não liberado", idioma)
                        : traduzir(ROTULO_DO_ESTADO[estado], idioma)
                  }
                  ajustar={
                    estado === "ligado" &&
                    porta &&
                    (dono || ROLE_RANK[activeOrg.role] >= ROLE_RANK[porta.minRole ?? "viewer"])
                      ? porta.href
                      : null
                  }
                  idioma={idioma}
                />
              );
            })}
          </ul>
        </Grupo>
      </NaSecao>
    </PaginaDeConfiguracao>
  );
}

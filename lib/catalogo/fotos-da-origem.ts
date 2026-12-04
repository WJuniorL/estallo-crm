import { randomUUID } from "node:crypto";

import { audit } from "@/lib/audit";
import { assertSafeOutboundUrl } from "@/lib/automation/outbound-url";
import { BUCKET_DAS_FOTOS, MAXIMO_DE_FOTOS, TAMANHO_MAXIMO_DA_FOTO } from "@/lib/catalogo/fotos";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

/** Arquivo de origem maior que isto nem é baixado: a foto final tem de caber em 5 MB. */
const MAXIMO_NA_ORIGEM = 4 * TAMANHO_MAXIMO_DA_FOTO;

/**
 * AS FOTOS DE UM PRODUTO QUE VEIO DO CATÁLOGO EXTERNO.
 *
 * O catálogo do CRM só guarda JPEG e PNG no próprio Storage (é o que o
 * WhatsApp recebe), e a origem costuma servir WebP por URL. Então cada foto é
 * baixada, convertida para JPEG e gravada no bucket do catálogo, no mesmo
 * caminho que o upload da tela gera (`<org>/<produto>/<uuid>.jpg`).
 *
 * Tudo aqui é melhor esforço: foto que falha é registrada no log e pulada.
 * Quem chama já confirmou a cotação; uma foto ausente não a desfaz, e a equipe
 * sobe a foto pela tela do produto.
 *
 * ponytail: o tamanho é conferido pelo `content-length` declarado; uma origem
 * que minta no cabeçalho ainda é lida inteira (limitada pelo tempo). A origem é
 * a conexão que a própria organização cadastrou.
 *
 * Sem `server-only` e com o `sharp` carregado só aqui dentro: este módulo entra
 * na cadeia do worker (a cotação roda no agente, fora do Next), e o boot do
 * worker não pode depender nem de pacote do Next nem do binário nativo do sharp.
 */
export async function copiarFotosDaOrigem(
  orgId: string,
  produtoId: string,
  urls: readonly string[],
  requestId: string,
): Promise<number> {
  const admin = createAdminClient();
  const caminhos: string[] = [];
  for (const url of urls.slice(0, MAXIMO_DE_FOTOS)) {
    try {
      assertSafeOutboundUrl(url);
      const resposta = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
      if (!resposta.ok) throw new Error(`http_${resposta.status}`);
      if (Number(resposta.headers.get("content-length") ?? 0) > MAXIMO_NA_ORIGEM) throw new Error("origem_grande_demais");
      const original = Buffer.from(await resposta.arrayBuffer());
      const { default: sharp } = await import("sharp");
      const jpeg = await sharp(original)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer();
      if (jpeg.length > TAMANHO_MAXIMO_DA_FOTO) throw new Error("foto_grande_demais");
      const caminho = `${orgId}/${produtoId}/${randomUUID()}.jpg`;
      const { error } = await admin.storage
        .from(BUCKET_DAS_FOTOS)
        .upload(caminho, jpeg, { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error(error.message);
      caminhos.push(caminho);
    } catch (erro) {
      logger.warn("[catalogo/fotos-da-origem] foto da origem não copiada", {
        detalhe: erro instanceof Error ? erro.message : String(erro),
        requestId,
      });
    }
  }
  if (caminhos.length === 0) return 0;

  // Só preenche produto ainda sem foto: o que alguém já subiu pela tela vence.
  const { data, error } = await admin
    .from("catalog_products")
    .update({ fotos: caminhos })
    .eq("organization_id", orgId)
    .eq("id", produtoId)
    .eq("fotos", "{}")
    .select("id");
  if (error || !data?.length) {
    await admin.storage.from(BUCKET_DAS_FOTOS).remove(caminhos);
    if (error) logger.warn("[catalogo/fotos-da-origem] fotos não gravadas", { detalhe: error.message, requestId });
    return 0;
  }
  await audit({
    organizationId: orgId,
    action: "catalog_product.photo_added",
    resourceType: "catalog_products",
    resourceId: produtoId,
    requestId,
    bypassedRls: true,
    metadata: { origem: "catalogo_externo", fotos: caminhos.length },
  });
  return caminhos.length;
}

"use client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { UsageTenantRow } from "@/app/api/v1/admin/usage/route";
import { useT } from "@/hooks/i18n/useT";
import { formatCentsUSD } from "@/lib/money";

const num = (n: number) => Math.ceil(n).toLocaleString("pt-BR");
const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Otis Coins, recargas, custo do provedor e margem, por organização. */
export function OtisMargemTable({ tenants, cambio }: { tenants: UsageTenantRow[]; cambio: number }) {
  const t = useT();
  const naoMedido = <span className="text-muted-foreground">{t("não medido")}</span>;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-medium text-muted-foreground">{t("Otis Coins e margem")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Câmbio usado: US$ 1 = R$ {cambio}. A margem soma a mensalidade equivalente do plano ativo e as recargas do período, menos o custo de IA do período.").replace(
            "{cambio}",
            cambio.toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
          )}
        </p>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tenant</TableHead>
              <TableHead className="text-right">{t("Coins consumidos")}</TableHead>
              <TableHead className="text-right">{t("Coins vendidos")}</TableHead>
              <TableHead className="text-right">{t("Valor das recargas")}</TableHead>
              <TableHead className="text-right">{t("Mensalidade do plano")}</TableHead>
              <TableHead className="text-right">{t("Custo de IA")}</TableHead>
              <TableHead className="text-right">{t("Margem")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tenants.map(({ organization_id, tenant_name, otis }) => (
              <TableRow key={organization_id}>
                <TableCell className="text-sm font-medium">{tenant_name}</TableCell>
                {otis === null ? (
                  <TableCell colSpan={6} className="text-right text-sm">
                    {naoMedido}
                  </TableCell>
                ) : (
                  <>
                    <TableCell className="text-right text-sm tabular-nums">
                      {num(otis.coins_consumidos)}
                      {otis.coins_assistente > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {t("assistente Otis")}: {num(otis.coins_assistente)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{num(otis.coins_vendidos)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {otis.recargas_brl_cents === null ? naoMedido : brl(otis.recargas_brl_cents)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {brl(otis.mensalidade_brl_cents)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      {otis.custo_usd_cents === null ? (
                        naoMedido
                      ) : (
                        <>
                          {brl(otis.custo_usd_cents * cambio)}
                          <span className="block text-xs text-muted-foreground">{formatCentsUSD(otis.custo_usd_cents)}</span>
                        </>
                      )}
                      {otis.custo_assistente_usd_cents > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {t("assistente Otis")}: {formatCentsUSD(otis.custo_assistente_usd_cents)}
                        </span>
                      )}
                      {otis.chamadas_sem_custo > 0 && (
                        <span className="block text-xs text-muted-foreground">
                          {t("Chamadas sem custo medido")}: {num(otis.chamadas_sem_custo)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-sm font-medium tabular-nums">
                      {otis.margem_brl_cents === null ? naoMedido : brl(otis.margem_brl_cents)}
                    </TableCell>
                  </>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

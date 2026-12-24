"use client";

import { Carregando } from "@/components/carregamento/Carregando";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { showApiError } from "@/components/feedback/ApiErrorToast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useT } from "@/hooks/i18n/useT";
import { apiClient } from "@/lib/api/client";
import { tagDeIdioma } from "@/lib/i18n/datas";
import { useIdioma } from "@/lib/i18n/IdiomaProvider";
import type { EstadoDoEstorno, RecargaParaEstorno } from "@/lib/otis/estorno";

type Recarga = Omit<RecargaParaEstorno, "sessao_id">;

export function RecargasOtisCard({ orgId }: { orgId: string }) {
  const t = useT();
  const idioma = tagDeIdioma(useIdioma());
  const real = new Intl.NumberFormat(idioma, { style: "currency", currency: "BRL" });
  const data = new Intl.DateTimeFormat(idioma, { dateStyle: "short" });
  const espelho = `/api/v1/admin/tenants/${orgId}/recargas`;
  const [aberto, setAberto] = useState(false);
  const [selecionada, setSelecionada] = useState<Recarga | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState("");
  const resultado = useQuery({
    queryKey: ["admin", "tenant", orgId, "recargas"],
    queryFn: async () => (await apiClient.get<{ data: Recarga[] }>(espelho)).data,
    enabled: aberto,
  });

  async function estornar(compra: Recarga) {
    setOcupado(true);
    setRecado("");
    try {
      const { data: estorno } = await apiClient.post<{ data: { estado: EstadoDoEstorno } }>(espelho, { recarga_id: compra.id });
      setRecado(t(
        estorno.estado === "confirmado" ? "Estorno confirmado."
          : estorno.estado === "reservado" ? "Aguardando confirmação da Stripe. Os coins restantes estão reservados."
          : "A Stripe encerrou a tentativa de estorno.",
      ));
      setSelecionada(null);
      await resultado.refetch();
    } catch (erro) {
      showApiError(erro);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Card className="p-6">
      <details onToggle={(evento) => setAberto(evento.currentTarget.open)}>
        <summary className="w-fit cursor-pointer text-base font-semibold">{t("Recargas de Otis Coins")}</summary>
        {recado && <p role="status" className="mt-3 text-sm">{recado}</p>}
        {resultado.isLoading && <Carregando rotulo={t("Carregando…")} className="mt-3" />}
        {resultado.isError && <p role="alert" className="mt-3 text-sm">{t("Não foi possível carregar as recargas.")}</p>}
        {resultado.data?.length === 0 && <p className="mt-3 text-sm">{t("Nenhuma recarga registrada.")}</p>}
        {!!resultado.data?.length && (
          <div className="mt-3 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Data")}</TableHead>
                  <TableHead>{t("Valor")}</TableHead>
                  <TableHead>{t("Coins usados")}</TableHead>
                  <TableHead>{t("Estorno")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resultado.data.map((compra) => (
                  <TableRow key={compra.id}>
                    <TableCell>{data.format(new Date(compra.criada_em))}</TableCell>
                    <TableCell>{compra.valor_cents === null ? "—" : real.format(compra.valor_cents / 100)}</TableCell>
                    <TableCell>{compra.usados} / {compra.coins}</TableCell>
                    <TableCell>
                      {compra.estado === "confirmado"
                        ? t(compra.usados > 20 ? "Estorno confirmado acima do limite" : "Estorno confirmado")
                        : compra.usados > 20 ? t("Limite de 20 coins excedido")
                        : (
                          <Button size="sm" variant="outline" disabled={compra.valor_cents === null} onClick={() => setSelecionada(compra)}>
                            {t(compra.estado === "reservado" ? "Verificar estorno" : "Estornar")}
                          </Button>
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </details>
      <Dialog open={selecionada !== null} onOpenChange={(aberto) => { if (!aberto && !ocupado) setSelecionada(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Estornar recarga")}</DialogTitle>
            <DialogDescription>
              {t("O valor integral será devolvido pela Stripe. Os coins restantes do pacote serão retirados do saldo da empresa.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={ocupado} carregando={ocupado} onClick={() => setSelecionada(null)}>{t("Cancelar")}</Button>
            <Button variant="destructive" disabled={ocupado || !selecionada} carregando={ocupado} onClick={() => selecionada && void estornar(selecionada)}>
              {t("Confirmar estorno")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

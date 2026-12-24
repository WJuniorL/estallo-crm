"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useT } from "@/hooks/i18n/useT";
import { iniciaisDaPessoa } from "@/lib/users/iniciais";

const LADO = 320;

/** Corta o centro em quadrado e reduz: a foto do celular chega ao servidor com poucos KB. */
async function prepararFoto(arquivo: File): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo);
  const lado = Math.min(imagem.width, imagem.height);
  const tela = document.createElement("canvas");
  tela.width = tela.height = LADO;
  const pincel = tela.getContext("2d")!;
  // JPEG não tem transparência: sem o fundo, PNG recortado ficaria preto.
  pincel.fillStyle = "#ffffff";
  pincel.fillRect(0, 0, LADO, LADO);
  pincel.drawImage(
    imagem,
    (imagem.width - lado) / 2,
    (imagem.height - lado) / 2,
    lado,
    lado,
    0,
    0,
    LADO,
    LADO,
  );
  imagem.close();
  return new Promise((ok, falha) =>
    tela.toBlob((b) => (b ? ok(b) : falha(new Error("vazio"))), "image/jpeg", 0.88),
  );
}

/** A foto vale na hora: não espera o Salvar do formulário ao lado. */
export function FotoDoPerfil({
  nome,
  email,
  fotoInicial,
}: {
  nome: string;
  email: string;
  fotoInicial: string | null;
}) {
  const t = useT();
  const router = useRouter();
  const consultas = useQueryClient();
  const entrada = useRef<HTMLInputElement>(null);
  const [foto, setFoto] = useState(fotoInicial);
  const [ocupado, setOcupado] = useState<"enviar" | "remover" | null>(null);

  async function gravar(acao: "enviar" | "remover", arquivo?: File) {
    setOcupado(acao);
    try {
      let corpo: FormData | undefined;
      if (arquivo) {
        corpo = new FormData();
        try {
          corpo.append("file", await prepararFoto(arquivo), "foto.jpg");
        } catch {
          toast.error(t("Não consegui abrir esta imagem. Use uma foto em JPG, PNG ou WebP."));
          return;
        }
      }
      const res = await fetch("/api/v1/profile/avatar", {
        method: arquivo ? "POST" : "DELETE",
        body: corpo,
      });
      const lido = (await res.json().catch(() => null)) as {
        data?: { avatar_url: string | null };
        error?: { message?: string };
      } | null;
      if (!res.ok || !lido?.data) {
        toast.error(t(lido?.error?.message ?? "Não foi possível salvar a foto. Tente novamente."));
        return;
      }
      setFoto(lido.data.avatar_url);
      toast.success(t(arquivo ? "Foto atualizada." : "Foto removida."));
      // O menu do topo lê a sessão do servidor; as listas da equipe, este cache.
      void consultas.invalidateQueries({ queryKey: ["team"] });
      router.refresh();
    } catch {
      toast.error(t("Não foi possível salvar a foto. Tente novamente."));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-5 px-5 py-5">
      <Avatar className="size-20">
        {foto && <AvatarImage src={foto} alt={t("Sua foto")} className="object-cover" />}
        <AvatarFallback className="font-display text-xl font-semibold">
          {iniciaisDaPessoa(nome, email)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t("Sua foto")}</p>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {t("Aparece no lugar das iniciais para toda a equipe. O corte é quadrado, pelo centro.")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={entrada}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={t("Escolher foto")}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const arquivo = e.target.files?.[0];
              e.target.value = "";
              if (arquivo) void gravar("enviar", arquivo);
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={ocupado !== null}
            carregando={ocupado === "enviar"}
            onClick={() => entrada.current?.click()}
          >
            {t(foto ? "Trocar foto" : "Enviar foto")}
          </Button>
          {foto && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={ocupado !== null}
              carregando={ocupado === "remover"}
              onClick={() => void gravar("remover")}
            >
              {t("Remover foto")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

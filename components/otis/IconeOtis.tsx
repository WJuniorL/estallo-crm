import Image from "next/image";

export const IMAGEM_DO_OTIS = "/otis/otis-cabeca.webp";
export const IMAGEM_DO_OTIS_TRISTE = "/otis/otis-cabeca-triste.webp";

/** A cabeça oficial do Otis. Decorativa: quem usa dá o rótulo no botão. */
export function IconeOtis({ size = 24, className }: { size?: number; className?: string }) {
  return <Image src={IMAGEM_DO_OTIS} alt="" width={size} height={size} className={className} unoptimized />;
}

export function IconeOtisComExpressao({ size, semCoins }: { size: number; semCoins: boolean }) {
  const camada = "col-start-1 row-start-1 size-full object-contain transition-opacity duration-200 ease-in-out motion-reduce:transition-none";

  return (
    <span
      className="group/rosto-otis inline-grid shrink-0"
      data-expressao={semCoins ? "triste" : "neutra"}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <IconeOtis size={size} className={`${camada} opacity-100 group-data-[expressao=triste]/rosto-otis:opacity-0`} />
      <Image
        src={IMAGEM_DO_OTIS_TRISTE}
        alt=""
        width={83}
        height={96}
        className={`${camada} opacity-0 group-data-[expressao=triste]/rosto-otis:opacity-100`}
        unoptimized
      />
    </span>
  );
}

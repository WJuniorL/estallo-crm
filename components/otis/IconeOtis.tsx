import Image from "next/image";

export const IMAGEM_DO_OTIS = "/otis/otis-cabeca.webp";

/** A cabeça oficial do Otis. Decorativa: quem usa dá o rótulo no botão. */
export function IconeOtis({ size = 24, className }: { size?: number; className?: string }) {
  return <Image src={IMAGEM_DO_OTIS} alt="" width={size} height={size} className={className} unoptimized />;
}

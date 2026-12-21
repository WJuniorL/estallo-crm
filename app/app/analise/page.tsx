import { redirect } from "next/navigation";

/** A antiga central virou uma aba de Configurações; o link salvo continua valendo. */
export default function Page() {
  redirect("/app/settings?aba=dados");
}

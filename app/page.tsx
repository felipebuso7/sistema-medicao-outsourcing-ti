import { redirect } from "next/navigation";

export default function Home() {
  // A página de login decide se uma sessão válida deve seguir ao dashboard.
  // Isso evita encaminhar visitantes anônimos por uma rota protegida.
  redirect("/login");
}

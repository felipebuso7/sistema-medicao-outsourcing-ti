import Link from "next/link";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { loadBmTemplate } from "@/services/email/load-bm-template";
import { AccessRequestReview, BmTemplateForm, EmailConfigurationTest, InviteUserForm, UserPasswordResetButton } from "@/components/admin/admin-forms";
import { getEmailConfiguration } from "@/features/email/email-provider";

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const actor = await getCurrentUser();
  if (!actor?.roles.includes("ADMIN")) return <p className="rounded-xl border bg-white p-6">Acesso exclusivo de administradores.</p>;
  const params = await searchParams;
  const page = /^\d+$/.test(params.page ?? "") ? Math.max(1, Math.min(10000, Number(params.page))) : 1;
  const admin = createAdminClient();
  const emailConfiguration = getEmailConfiguration();
  const [users, config, accessRequests] = await Promise.all([
    admin.auth.admin.listUsers({ page, perPage: 50 }),
    loadBmTemplate(await createClient()),
    admin.from("access_requests").select("id,full_name,email,requested_at").eq("status", "PENDING").order("requested_at", { ascending: true }).limit(100),
  ]);
  const ids = users.data?.users.map(user => user.id) ?? [];
  const [profiles, roles] = ids.length ? await Promise.all([
    admin.from("profiles").select("id,full_name,active").in("id", ids),
    admin.from("user_roles").select("user_id,role").in("user_id", ids),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  return <div className="mx-auto max-w-7xl space-y-6">
    <header><h2 className="text-2xl font-bold">Administração</h2><p className="mt-2 text-sm text-slate-600">Acesso à plataforma e configuração da comunicação dos boletins.</p></header>
    <section className={`rounded-xl border p-4 text-sm ${emailConfiguration.ready ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}><strong>Envio de BMs: </strong>{emailConfiguration.ready ? `${emailConfiguration.provider} configurado; execute o teste controlado abaixo.` : emailConfiguration.mode === "dry-run" ? "modo de simulação ativo: nenhum BM será entregue ou avançará para o Fiscal." : `configuração ${emailConfiguration.provider} incompleta: faltam ${emailConfiguration.missing.join(", ")}.`} <span className="block mt-1">Recuperação e convites utilizam o Supabase Auth separadamente.</span></section>
    <section className="overflow-x-auto rounded-xl border bg-white p-5"><h2 className="mb-1 text-lg font-bold">Solicitações de acesso</h2><p className="mb-4 text-sm text-slate-600">Nenhuma solicitação cria usuário automaticamente. Escolha o perfil e aprove para enviar o convite.</p>
      {accessRequests.error ? <p role="alert" className="text-red-800">Não foi possível carregar as solicitações. Confirme a migração de acesso.</p> : accessRequests.data?.length ? <table className="w-full text-left text-sm"><thead><tr>{["Solicitante", "E-mail", "Solicitado em", "Decisão"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{accessRequests.data.map(request => <tr className="border-t" key={request.id}><td className="p-3">{request.full_name}</td><td className="p-3">{request.email}</td><td className="p-3">{new Date(request.requested_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td className="p-3"><AccessRequestReview requestId={request.id}/></td></tr>)}</tbody></table> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Nenhuma solicitação pendente.</p>}
    </section>
    <section className="overflow-x-auto rounded-xl border bg-white p-5"><h2 className="mb-4 text-lg font-bold">Usuários da plataforma</h2>
      {users.error || profiles.error || roles.error ? <p role="alert" className="text-red-800">Não foi possível carregar todos os dados de usuários. Atualize a página.</p> : <table className="w-full text-left text-sm"><thead><tr>{["Nome", "E-mail", "Perfis", "Situação", "Último acesso", "Ações"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{(users.data?.users ?? []).map(user => {
        const profile = profiles.data?.find(row => row.id === user.id);
        return <tr className="border-t" key={user.id}><td className="p-3">{profile?.full_name ?? "Sem perfil"}</td><td className="p-3">{user.email}</td><td className="p-3">{roles.data?.filter(row => row.user_id === user.id).map(row => row.role).join(", ") || "Sem permissão atribuída"}</td><td className="p-3">{!profile ? "Cadastro incompleto" : !profile.active ? "Inativo" : !user.email_confirmed_at ? "Aguardando confirmação" : "Ativo"}</td><td className="p-3">{user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Nunca"}</td><td className="p-3">{user.email ? <UserPasswordResetButton userId={user.id} email={user.email}/> : "—"}</td></tr>;
      })}</tbody></table>}
      <div className="mt-4 flex gap-4 text-sm">{page > 1 && <Link className="underline" href={`/administracao?page=${page - 1}`}>Anterior</Link>}<span>Página {page}</span>{ids.length === 50 && <Link className="underline" href={`/administracao?page=${page + 1}`}>Próxima</Link>}</div>
    </section>
    <div className="grid items-start gap-6 xl:grid-cols-2"><InviteUserForm/><EmailConfigurationTest configuration={emailConfiguration}/><BmTemplateForm {...config}/></div>
  </div>;
}

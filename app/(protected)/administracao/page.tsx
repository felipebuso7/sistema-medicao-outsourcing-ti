import Link from "next/link";
import { getCurrentUser } from "@/services/auth/get-current-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { loadBmTemplate } from "@/services/email/load-bm-template";
import { AccessRequestReview, BmTemplateForm, DocumentLogoForm, EmailConfigurationTest, FiscalRecipientsForm, GoogleSheetsConnectionTest, InviteUserForm, PlatformSuspensionForm, PlatformUserActions } from "@/components/admin/admin-forms";
import { getEmailConfiguration } from "@/features/email/email-provider";
import { isGoogleOAuthConfigured } from "@/lib/google/oauth";
import { roleLabel, type AppRole } from "@/types/auth";

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<{ page?: string; google?: string }> }) {
  const actor = await getCurrentUser();
  if (!actor?.roles.some((role) => role === "ADMIN" || role === "OWNER")) return <p className="rounded-xl border bg-white p-6">Acesso exclusivo de administradores.</p>;
  const params = await searchParams;
  const page = /^\d+$/.test(params.page ?? "") ? Math.max(1, Math.min(10000, Number(params.page))) : 1;
  const admin = createAdminClient();
  const emailConfiguration = getEmailConfiguration();
  const [users, config, accessRequests, documentLogo, platformControl, fiscalRecipients] = await Promise.all([
    admin.auth.admin.listUsers({ page, perPage: 50 }),
    loadBmTemplate(await createClient()),
    admin.from("access_requests").select("id,full_name,email,requested_at").eq("status", "PENDING").order("requested_at", { ascending: true }).limit(100),
    admin.storage.from("branding-assets").list("", { limit: 10, search: "document-logo.png" }),
    admin.from("platform_control").select("suspended,suspension_reason").eq("singleton", true).maybeSingle(),
    admin.from("fiscal_email_settings").select("to_addresses,cc_addresses").eq("singleton", true).maybeSingle(),
  ]);
  const googleConnection = await admin.from("google_oauth_connections").select("account_email,connected_at").eq("provider", "GOOGLE_WORKSPACE").maybeSingle();
  const ids = users.data?.users.map(user => user.id) ?? [];
  const [profiles, roles] = ids.length ? await Promise.all([
    admin.from("profiles").select("id,full_name,active").in("id", ids),
    admin.from("user_roles").select("user_id,role").in("user_id", ids),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  return <div className="mx-auto max-w-7xl space-y-6">
    <header><h2 className="text-2xl font-bold">Administração</h2><p className="mt-2 text-sm text-slate-600">Acesso à plataforma e configuração da comunicação dos boletins.</p></header>
    <section className={`rounded-xl border p-4 text-sm ${emailConfiguration.ready ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}><strong>Envio de BMs: </strong>{emailConfiguration.ready ? `${emailConfiguration.provider} configurado; execute o teste controlado abaixo.` : emailConfiguration.mode === "dry-run" ? "modo de simulação ativo: nenhum BM será entregue ou avançará para o Fiscal." : `configuração ${emailConfiguration.provider} incompleta: faltam ${emailConfiguration.missing.join(", ")}.`} <span className="block mt-1">Recuperação e convites utilizam o Supabase Auth separadamente.</span></section>
    <section className="rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-lg font-bold">Google Sheets</h2><p className="mt-1 text-sm text-slate-600">Cada BM terá uma planilha privada, pertencente exclusivamente à conta Google conectada. O e-mail do BM seguirá com o PDF e o link restrito da planilha; somente a conta criadora conseguirá abri-la. O Fiscal receberá a planilha consolidada compartilhada.</p>{googleConnection.data?.account_email ? <p className="mt-2 text-sm font-semibold text-emerald-700">Conectado como {googleConnection.data.account_email}.</p> : <p className="mt-2 text-sm text-amber-700">{isGoogleOAuthConfigured() ? "Aguardando autorização da conta corporativa Google." : "Credenciais ainda não configuradas no ambiente de produção."}</p>}{params.google === "connected" ? <p className="mt-2 text-sm font-bold text-emerald-700">Conta Google conectada com sucesso.</p> : null}{params.google === "failed" ? <p className="mt-2 text-sm font-bold text-red-700">A autorização não foi concluída. Tente conectar novamente.</p> : null}</div><div className="flex flex-wrap gap-2">{googleConnection.data ? <GoogleSheetsConnectionTest/> : null}{isGoogleOAuthConfigured() ? <a className="rounded-lg bg-[#0b334f] px-4 py-2.5 text-sm font-bold text-white" href="/api/integrations/google/connect">{googleConnection.data ? "Reconectar Google" : "Conectar Google"}</a> : null}</div></div></section>
    <section className="overflow-x-auto rounded-xl border bg-white p-5"><h2 className="mb-1 text-lg font-bold">Solicitações de acesso</h2><p className="mb-4 text-sm text-slate-600">Nenhuma solicitação cria usuário automaticamente. Escolha o perfil e aprove para enviar o convite.</p>
      {accessRequests.error ? <p role="alert" className="text-red-800">Não foi possível carregar as solicitações. Confirme a migração de acesso.</p> : accessRequests.data?.length ? <table className="w-full text-left text-sm"><thead><tr>{["Solicitante", "E-mail", "Solicitado em", "Decisão"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{accessRequests.data.map(request => <tr className="border-t" key={request.id}><td className="p-3">{request.full_name}</td><td className="p-3">{request.email}</td><td className="p-3">{new Date(request.requested_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td><td className="p-3"><AccessRequestReview requestId={request.id}/></td></tr>)}</tbody></table> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Nenhuma solicitação pendente.</p>}
    </section>
    <section className="overflow-x-auto rounded-xl border bg-white p-5"><h2 className="mb-4 text-lg font-bold">Usuários da plataforma</h2>
      {users.error || profiles.error || roles.error ? <p role="alert" className="text-red-800">Não foi possível carregar todos os dados de usuários. Atualize a página.</p> : <table className="w-full text-left text-sm"><thead><tr>{["Nome", "E-mail", "Perfis", "Situação", "Último acesso", "Ações"].map(label => <th className="p-3" key={label}>{label}</th>)}</tr></thead><tbody>{(users.data?.users ?? []).map(user => {
        const profile = profiles.data?.find(row => row.id === user.id);
        const userRoles=roles.data?.filter(row => row.user_id === user.id).map(row => row.role as AppRole) ?? []; const role=userRoles.find(item=>item!=="OWNER")??"TI_VIEWER"; const isOwner=userRoles.includes("OWNER"); return <tr className="border-t" key={user.id}><td className="p-3">{profile?.full_name ?? "Sem perfil"}</td><td className="p-3">{user.email}</td><td className="p-3">{userRoles.map(roleLabel).join(", ") || "Sem permissão atribuída"}</td><td className="p-3">{!profile ? "Cadastro incompleto" : !profile.active ? "Inativo" : !user.email_confirmed_at ? "Aguardando confirmação" : "Ativo"}</td><td className="p-3">{user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "Nunca"}</td><td className="p-3">{user.email ? <PlatformUserActions userId={user.id} name={profile?.full_name??user.email} email={user.email} role={role} active={profile?.active??false} isOwner={isOwner}/> : "—"}</td></tr>;
      })}</tbody></table>}
      <div className="mt-4 flex gap-4 text-sm">{page > 1 && <Link className="underline" href={`/administracao?page=${page - 1}`}>Anterior</Link>}<span>Página {page}</span>{ids.length === 50 && <Link className="underline" href={`/administracao?page=${page + 1}`}>Próxima</Link>}</div>
    </section>
    <div className="grid items-start gap-6 xl:grid-cols-2">{actor.roles.includes("OWNER") ? <PlatformSuspensionForm suspended={Boolean(platformControl.data?.suspended)} reason={platformControl.data?.suspension_reason ?? null}/> : null}<InviteUserForm/><EmailConfigurationTest configuration={emailConfiguration}/><FiscalRecipientsForm to={fiscalRecipients.data?.to_addresses ?? []} cc={fiscalRecipients.data?.cc_addresses ?? []}/><DocumentLogoForm customized={Boolean(documentLogo.data?.some(file => file.name === "document-logo.png"))}/><BmTemplateForm {...config}/></div>
  </div>;
}

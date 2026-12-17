import { PageHeader } from "@/components/ui/page-header";
import { OrgNameForm } from "@/app/(app)/configuracion/org-name-form";
import { BusinessForm, type BusinessData } from "@/app/(app)/configuracion/business-form";
import { PermissionsMatrix, type PermissionRow } from "@/app/(app)/configuracion/permissions-matrix";
import { CalendarSyncForm } from "@/app/(app)/configuracion/calendar-sync-form";
import { WhatsAppForm, type WhatsAppSettingsData } from "@/app/(app)/configuracion/whatsapp-form";
import { headers } from "next/headers";
import { getServiceAccountEmail, isCalendarConfigured } from "@/lib/services/google-calendar";
import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationId } from "@/lib/supabase/organization";

export default async function ConfiguracionPage() {
  const supabase = await createClient();
  const organizationId = await getActiveOrganizationId(supabase);

  if (!organizationId) {
    return (
      <div className="flex flex-1 flex-col">
        <PageHeader title="Configuración" description="Ajustes de la aplicación" />
        <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 p-8 dark:border-zinc-800 dark:bg-zinc-900/30">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Tu usuario todavía no pertenece a ninguna organización.
          </p>
        </div>
      </div>
    );
  }

  const [
    { data: organization },
    { data: permissions },
    { data: calendarSettings },
    { data: canManageCalendar },
    { data: whatsappSettings },
    { data: recipients },
    { data: people },
    { data: canManageWhatsApp },
  ] = await Promise.all([
    supabase.from("organizations").select("id, name, legal_name, tax_id, address, contact_email, contact_phone, iban, deposit_percent, contract_terms").eq("id", organizationId).single(),
    supabase
      .from("role_permissions")
      .select("id, role, permission_key, allowed")
      .eq("organization_id", organizationId)
      .order("role", { ascending: true }),
    supabase
      .from("calendar_sync_settings")
      .select("google_calendar_id, sync_enabled, include_tentative, last_full_sync_at")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase.rpc("fn_user_has_permission", {
      p_organization_id: organizationId,
      p_permission_key: "calendar.manage_sync",
    }),
    supabase
      .from("whatsapp_settings")
      .select("phone_number_id, display_phone, bot_enabled, dossier_url, instagram_url, responsible_resource_id, availability_template")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase.from("availability_recipients").select("resource_id").eq("organization_id", organizationId),
    supabase
      .from("resources")
      .select("id, name, people_details(phone)")
      .eq("resource_type", "person")
      .order("name", { ascending: true }),
    supabase.rpc("fn_user_has_permission", {
      p_organization_id: organizationId,
      p_permission_key: "whatsapp.manage",
    }),
  ]);

  const host = (await headers()).get("host") ?? "calle-levante-app.vercel.app";
  const webhookUrl = `${host.startsWith("localhost") ? "http" : "https"}://${host}/api/whatsapp/webhook`;
  const serverStatus = [
    { label: "Token de acceso", ok: Boolean(process.env.WHATSAPP_ACCESS_TOKEN) },
    { label: "App secret", ok: Boolean(process.env.WHATSAPP_APP_SECRET) },
    { label: "Verify token", ok: Boolean(process.env.WHATSAPP_VERIFY_TOKEN) },
    { label: "Service role de Supabase", ok: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) },
  ];
  const peopleOptions = (people ?? []).map((p) => {
    const details = p.people_details as unknown as { phone: string | null } | { phone: string | null }[] | null;
    const phone = Array.isArray(details) ? details[0]?.phone : details?.phone;
    return { id: p.id as string, name: p.name as string, hasPhone: Boolean(phone) };
  });

  return (
    <div className="flex flex-1 flex-col gap-8">
      <PageHeader title="Configuración" description="Ajustes de la aplicación" />

      <section>
        <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">Organización</h2>
        {organization ? (
          <OrgNameForm organizationId={organization.id} name={organization.name} />
        ) : null}
      </section>

      <section>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50">Datos para presupuestos y contratos</h2>
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
          Salen en los documentos que se generan desde cada evento.
        </p>
        {organization ? (
          <BusinessForm organizationId={organization.id} data={organization as unknown as BusinessData} />
        ) : null}
      </section>

      <section>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50">WhatsApp</h2>
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
          El bot recoge los datos del cliente, crea la solicitud y pregunta a la banda. Nunca da precios ni confirma bolos.
        </p>
        <WhatsAppForm
          organizationId={organizationId}
          settings={whatsappSettings as WhatsAppSettingsData}
          people={peopleOptions}
          recipients={(recipients ?? []).map((r) => r.resource_id as string)}
          serverStatus={serverStatus}
          webhookUrl={webhookUrl}
          canManage={Boolean(canManageWhatsApp)}
        />
      </section>

      <section>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50">Google Calendar</h2>
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
          Los bolos confirmados aparecen en vuestro calendario compartido; los provisionales, marcados como tal.
        </p>
        <CalendarSyncForm
          organizationId={organizationId}
          settings={calendarSettings}
          serviceAccountEmail={getServiceAccountEmail()}
          serverConfigured={isCalendarConfigured()}
          canManage={Boolean(canManageCalendar)}
        />
      </section>

      <section>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          Permisos por rol
        </h2>
        <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
          Qué puede hacer cada rol dentro de la organización. Cambia al momento, sin tocar código.
        </p>
        <PermissionsMatrix permissions={(permissions ?? []) as PermissionRow[]} />
      </section>
    </div>
  );
}

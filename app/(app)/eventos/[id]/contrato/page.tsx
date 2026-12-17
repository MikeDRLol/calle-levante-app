import { notFound } from "next/navigation";
import { currencyFormatter } from "@/lib/utils/format";
import { renderTerms } from "@/lib/documents/contract";
import { docShortDate, loadDocData } from "@/lib/documents/load";
import { DocToolbar, EventBlock, MissingData, missingFor } from "@/components/documents/doc-parts";

const blank = "________________________";

export default async function ContratoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadDocData(id);
  if (!data) notFound();
  const { org, event, client } = data;
  const total = event.price;
  const deposit = total !== null ? Math.round(total * org.deposit_percent) / 100 : null;
  const terms = renderTerms(org.contract_terms, org.name, org.deposit_percent).split(/\n+/).filter(Boolean);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <DocToolbar eventId={event.id} />
      <MissingData items={missingFor(data, true)} />

      <article className="print-doc mx-auto w-full max-w-3xl rounded-xl border border-zinc-200 bg-white p-8 text-sm leading-relaxed text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50">
        <h1 className="mb-1 text-center text-lg font-semibold">Contrato de actuación musical</h1>
        <p className="mb-6 text-center text-zinc-500">En {blank}, a {docShortDate.format(new Date())}</p>

        <p className="mb-2 font-semibold">REUNIDOS</p>
        <p className="mb-2">
          De una parte, {org.legal_name ?? blank}, con NIF {org.tax_id ?? blank}
          {org.address ? ` y domicilio en ${org.address}` : ""}, en nombre del grupo musical <strong>{org.name}</strong> (en adelante, «la banda»).
        </p>
        <p className="mb-6">
          De otra parte, {client?.contact_name ?? client?.name ?? blank}, con DNI/NIF {client?.tax_id ?? blank}
          {client?.billing_address ? ` y domicilio en ${client.billing_address}` : ""}
          {client?.phone ? `, teléfono ${client.phone}` : ""}
          {client?.email ? ` y email ${client.email}` : ""} (en adelante, «el cliente»).
        </p>

        <p className="mb-2 font-semibold">DATOS DE LA ACTUACIÓN</p>
        <div className="mb-6 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <EventBlock event={event} />
          <p className="mt-2">
            Precio total: <strong>{total !== null ? currencyFormatter.format(total) : blank}</strong>
            {deposit !== null ? (
              <> · Señal ({String(org.deposit_percent).replace(".", ",")} %): <strong>{currencyFormatter.format(deposit)}</strong></>
            ) : null}
          </p>
          {org.iban ? <p>Pagos por transferencia a: {org.iban}</p> : null}
        </div>

        <p className="mb-2 font-semibold">CLÁUSULAS</p>
        <div className="mb-8 space-y-2">
          {terms.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>

        <p className="mb-10">Y en prueba de conformidad, ambas partes firman este contrato por duplicado.</p>

        <section className="grid grid-cols-2 gap-8">
          <div>
            <div className="h-16 border-b border-zinc-400" />
            <p className="mt-1 text-zinc-500">Por la banda</p>
          </div>
          <div>
            <div className="h-16 border-b border-zinc-400" />
            <p className="mt-1 text-zinc-500">El cliente</p>
          </div>
        </section>
      </article>
    </div>
  );
}

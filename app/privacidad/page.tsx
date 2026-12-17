export const metadata = {
  title: "Política de privacidad — Calle Levante",
};

export default function PrivacidadPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 text-sm leading-6 text-zinc-800 dark:text-zinc-200">
      <h1 className="mb-6 text-2xl font-semibold">Política de privacidad</h1>
      <p className="mb-4">
        Calle Levante es un grupo musical de Valencia (España). Esta página explica qué datos
        tratamos cuando nos escribes por WhatsApp, Instagram o correo electrónico para pedir
        información o contratar una actuación.
      </p>
      <h2 className="mb-2 mt-6 text-lg font-semibold">Qué datos tratamos</h2>
      <p className="mb-4">
        Tu número de teléfono o usuario, tu nombre, tu correo electrónico si nos lo das, el
        contenido de los mensajes y los datos del evento (tipo, fecha, lugar y horario).
      </p>
      <h2 className="mb-2 mt-6 text-lg font-semibold">Para qué los usamos</h2>
      <p className="mb-4">
        Solo para responder a tu consulta, comprobar nuestra disponibilidad, preparar el
        presupuesto y gestionar la actuación contratada. No vendemos ni cedemos tus datos a
        terceros. Usamos proveedores técnicos (Meta/WhatsApp, Supabase, Vercel y Google) que
        los tratan por cuenta nuestra.
      </p>
      <h2 className="mb-2 mt-6 text-lg font-semibold">Cuánto tiempo los guardamos</h2>
      <p className="mb-4">
        Mientras dure la relación y, después, el tiempo que exijan las obligaciones legales
        (por ejemplo, de facturación).
      </p>
      <h2 className="mb-2 mt-6 text-lg font-semibold">Tus derechos y eliminación de datos</h2>
      <p className="mb-4">
        Puedes pedir acceso, rectificación o eliminación de tus datos escribiendo a{" "}
        <a className="underline" href="mailto:callelevante@gmail.com">callelevante@gmail.com</a>{" "}
        o respondiendo &quot;borrar mis datos&quot; en el mismo chat. Los eliminaremos en un
        plazo máximo de 30 días.
      </p>
      <p className="mt-8 text-xs text-zinc-500">Última actualización: diciembre de 2026.</p>
    </main>
  );
}

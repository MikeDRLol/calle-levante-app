/**
 * Calle Levante · envía a la app los correos nuevos de esta cuenta de Gmail.
 *
 * Instalación (una sola vez, con la cuenta de Gmail de la banda):
 *   1. script.google.com → Nuevo proyecto → pega este código y guarda.
 *   2. Elige la función "instalar" arriba y pulsa Ejecutar. Acepta los permisos.
 * A partir de ahí revisa el correo cada 5 minutos. Solo LEE el correo: no
 * borra, no marca como leído y no envía nada desde la cuenta.
 */
const APP_URL = "https://calle-levante-app.vercel.app/api/email/inbound";
const DIAS_PRIMERA_VEZ = 2;

function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "enviarCorreosNuevos") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("enviarCorreosNuevos").timeBased().everyMinutes(5).create();
  enviarCorreosNuevos();
}

function enviarCorreosNuevos() {
  const props = PropertiesService.getScriptProperties();
  const ahora = Math.floor(Date.now() / 1000);
  const desde = Number(props.getProperty("ULTIMA_REVISION")) || ahora - DIAS_PRIMERA_VEZ * 86400;

  const hilos = GmailApp.search(
    "in:inbox after:" + desde + " -category:promotions -category:social -category:updates",
    0,
    50
  );
  const cuenta = Session.getEffectiveUser().getEmail();
  const mensajes = [];

  hilos.forEach(function (hilo) {
    hilo.getMessages().forEach(function (m) {
      if (m.getDate().getTime() / 1000 <= desde) return;
      mensajes.push({
        id: m.getId(),
        threadId: hilo.getId(),
        from: m.getFrom(),
        subject: m.getSubject(),
        date: m.getDate().toISOString(),
        body: m.getPlainBody().slice(0, 15000),
      });
    });
  });

  if (mensajes.length > 0) {
    const res = UrlFetchApp.fetch(APP_URL, {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + ScriptApp.getIdentityToken() },
      payload: JSON.stringify({ account: cuenta, messages: mensajes.slice(0, 50) }),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) {
      throw new Error("La app respondió " + res.getResponseCode() + ": " + res.getContentText().slice(0, 300));
    }
    console.log(res.getContentText());
  } else {
    console.log("Sin correos nuevos");
  }
  props.setProperty("ULTIMA_REVISION", String(ahora));
}

/* appsscript.json (Configuración del proyecto → Mostrar el archivo de manifiesto):
{
  "timeZone": "Europe/Madrid",
  "runtimeVersion": "V8",
  "exceptionLogging": "STACKDRIVER",
  "oauthScopes": [
    "https://mail.google.com/",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/script.scriptapp",
    "openid",
    "https://www.googleapis.com/auth/userinfo.email"
  ]
}
*/

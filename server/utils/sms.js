// Envío de SMS (recordatorio diario del recaudo al prestamista).
// El proveedor se elige con variables de entorno:
//
//   SMS_PROVEEDOR=twilio
//   TWILIO_ACCOUNT_SID=ACxxxxxxxx   TWILIO_AUTH_TOKEN=xxxxxxxx   TWILIO_FROM=+15005550006
//
// Twilio en modo de prueba solo envía a números verificados en su consola (suficiente para la demo).
// Si el proveedor no está configurado y no estamos en producción, el SMS se imprime en la consola
// del servidor (igual que el correo en utils/correo.js).

const ESPERA_MAXIMA_MS = 10000;

const twilioConfigurado = () =>
  Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);

// Convierte un teléfono a formato internacional E.164, que es el que exige Twilio.
// Acepta celulares colombianos de 10 dígitos (3001234567 -> +573001234567) y números que ya traen +indicativo.
// Devuelve null si no es válido.
export function normalizarTelefono(valor) {
  if (typeof valor !== 'string' && typeof valor !== 'number') return null;
  const texto = String(valor).replace(/[\s\-().]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(texto)) return texto;
  if (/^3\d{9}$/.test(texto)) return `+57${texto}`;
  if (/^573\d{9}$/.test(texto)) return `+${texto}`;
  return null;
}

// API REST de Twilio con fetch nativo (sin librerías extra)
async function enviarConTwilio({ para, texto }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const credenciales = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');

  const respuesta = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${credenciales}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: para, From: process.env.TWILIO_FROM, Body: texto }).toString(),
    // Si Twilio no responde a tiempo, se corta para no dejar la petición colgada
    signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
  });

  if (!respuesta.ok) {
    // Se registra el motivo (sin las credenciales) para revisarlo en los logs de Render
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`Twilio respondió ${respuesta.status}: ${detalle.slice(0, 300)}`);
  }
  const datos = await respuesta.json().catch(() => ({}));
  return { enviado: true, id: datos.sid ?? null };
}

// Envía un SMS. Devuelve { enviado: true, id } o, sin proveedor fuera de producción, { enviado: false, simulado: true }.
export async function enviarSMS({ para, texto }) {
  const proveedor = (process.env.SMS_PROVEEDOR || '').trim().toLowerCase();
  if (proveedor && proveedor !== 'twilio') throw new Error(`Proveedor de SMS no soportado: ${proveedor}`);

  if (proveedor === 'twilio' && twilioConfigurado()) return enviarConTwilio({ para, texto });

  if (process.env.NODE_ENV === 'production') {
    throw new Error('SMS no configurado (falta SMS_PROVEEDOR=twilio y TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM)');
  }
  if (process.env.NODE_ENV !== 'test') {
    console.log(`\n📱 [SMS de prueba, SMS no configurado]\nPara: ${para}\n\n${texto}\n`);
  }
  return { enviado: false, simulado: true };
}

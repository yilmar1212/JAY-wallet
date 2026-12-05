// Formatos y utilidades compartidas por las pantallas
import { localeActual, traducir } from '../i18n';

// La moneda siempre es el peso colombiano; el formato cambia con el idioma
// (es-CO: "$ 250.000" · en-US: "COP 250,000")
const formatos = {};
export const pesos = (valor) => {
  const locale = localeActual();
  formatos[locale] ??= new Intl.NumberFormat(locale, { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
  return formatos[locale].format(Number(valor) || 0);
};

// Pesos con hasta 2 decimales ("$ 4,5"), para cifras pequeñas como "por cada $100 ganas $4,5"
export const pesosDecimales = (valor) => new Intl.NumberFormat(localeActual(), {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(Number(valor) || 0);

// Pesos abreviados para etiquetas cortas, como el valor encima de una barra ("$ 16 mil" · "COP 16K")
export const pesosCortos = (valor) => new Intl.NumberFormat(localeActual(), {
  style: 'currency', currency: 'COP', notation: 'compact', maximumFractionDigits: 1,
}).format(Number(valor) || 0);

// 15.5 -> "15,5 %" (es) · "15.5%" (en)
export const porcentajeTexto = (n) => new Intl.NumberFormat(localeActual(), {
  style: 'percent', maximumFractionDigits: 2,
}).format((Number(n) || 0) / 100);

// '2026-11' -> "nov" (corto) o "noviembre de 2026" (largo)
export function nombreMes(mes, largo = false) {
  const [a, m] = mes.split('-').map(Number);
  const opciones = largo ? { month: 'long', year: 'numeric' } : { month: 'short' };
  return new Date(a, m - 1, 1).toLocaleDateString(localeActual(), opciones).replace(/\./g, '');
}

// 'YYYY-MM-DD' -> Date local (sin corrimiento por zona horaria)
export const aFecha = (iso) => {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
};

export const hoyISO = () => {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
};

// Fecha de hoy en Colombia ('AAAA-MM-DD'), la misma que usa el servidor para saber qué cuotas están vencidas,
// aunque el navegador esté en otra zona horaria. (en-CA escribe las fechas como AAAA-MM-DD.)
export const hoyColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

// '2026-12-15' -> '2026-12-16' (para el mínimo del campo "Vence": nunca el mismo día)
export function diaSiguiente(iso) {
  const f = aFecha(iso);
  f.setDate(f.getDate() + 1);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`;
}

// '2026-12-15' -> '15 dic' (con año solo si no es el actual)
export function fechaCorta(iso) {
  if (!iso) return '';
  const fecha = aFecha(iso);
  const opciones = { day: 'numeric', month: 'short' };
  if (fecha.getFullYear() !== new Date().getFullYear()) opciones.year = 'numeric';
  return fecha.toLocaleDateString(localeActual(), opciones).replace(/\./g, '').replace(' de ', ' ');
}

// '2026-12-15' -> '15 dic 2026'
export function fechaMedia(iso) {
  if (!iso) return '';
  return aFecha(iso).toLocaleDateString(localeActual(), { day: 'numeric', month: 'short', year: 'numeric' })
    .replace(/\./g, '').replace(/ de /g, ' ');
}

// '2026-12-15' -> '15 de diciembre de 2026' (para lectores de pantalla)
export const fechaLarga = (iso) =>
  aFecha(iso).toLocaleDateString(localeActual(), { day: 'numeric', month: 'long', year: 'numeric' });

// Quita tildes y mayúsculas para buscar ("andres" encuentra "Andrés")
export const normalizar = (texto = '') =>
  texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const iniciales = (nombre = '') =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

// "250.000" o "250000" -> 250000 ; "2,5" -> 2.5 ; vacío o inválido -> NaN
export function aNumero(texto) {
  if (texto === null || texto === undefined) return NaN;
  const limpio = String(texto).trim().replace(/\s|\$/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (limpio === '') return NaN;
  return Number(limpio);
}

// Cuota fija mensual (sistema francés): cuota = P·i / (1 − (1 + i)^−n)
export function calcularCuota(monto, tasaMensual, meses) {
  const i = tasaMensual / 100;
  const cuota = i === 0 ? monto / meses : (monto * i) / (1 - (1 + i) ** -meses);
  const redondeada = Math.round(cuota);
  return { cuota: redondeada, total: redondeada * meses, intereses: redondeada * meses - monto };
}

// Igual que en el backend: solo números, de 7 a 15 dígitos (se aceptan espacios, guiones, paréntesis, puntos y + inicial)
export function telefonoValido(texto = '') {
  const limpio = String(texto).trim();
  if (!/^\+?[\d\s().-]+$/.test(limpio)) return false;
  const digitos = limpio.replace(/\D/g, '').length;
  return digitos >= 7 && digitos <= 15;
}

export const correoValido = (texto = '') => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(texto).trim());

// Teléfono del deudor en formato internacional, solo dígitos (para wa.me y sms:).
// Celular colombiano de 10 dígitos -> 57 + número; si ya trae indicativo (+ o 57) se respeta. Si no sirve, null.
export function telefonoInternacional(telefono) {
  if (!telefono) return null;
  const texto = String(telefono).trim();
  const digitos = texto.replace(/\D/g, '');
  if (texto.startsWith('+') && digitos.length >= 8 && digitos.length <= 15) return digitos;
  if (/^3\d{9}$/.test(digitos)) return `57${digitos}`;
  if (/^573\d{9}$/.test(digitos)) return digitos;
  return null;
}

// Enlaces para avisarle al deudor con el mensaje ya escrito (el prestamista lo envía desde su celular).
// sms:?&body= funciona en Android y en iPhone.
export function enlacesAviso(telefono, mensaje) {
  const numero = telefonoInternacional(telefono);
  if (!numero) return null;
  const texto = encodeURIComponent(mensaje);
  return {
    whatsapp: `https://wa.me/${numero}?text=${texto}`,
    sms: `sms:+${numero}?&body=${texto}`,
  };
}

// Lleva el foco al primer campo con error dentro de un formulario (WCAG 3.3.1).
// Devuelve true si había errores.
export function enfocarPrimerError(form, errores) {
  const primero = Object.keys(errores).find((k) => errores[k]);
  if (primero) form?.querySelector(`[name="${primero}"]`)?.focus();
  return Boolean(primero);
}

// Cada estado se comunica con ícono + palabra + color (WCAG 1.4.1 Uso del color)
export const ESTADOS = {
  por_vencer: { texto: 'Por vencer', icono: 'reloj', clase: 'vencer' },
  en_mora: { texto: 'En mora', icono: 'alerta', clase: 'mora' },
  pagado: { texto: 'Pagado', icono: 'check', clase: 'pagado' },
  sin_prestamo: { texto: 'Sin préstamo', icono: 'menos', clase: 'neutro' },
  anulado: { texto: 'Anulado', icono: 'menos', clase: 'neutro' },
};

// Estado de un préstamo individual (activo puede estar por vencer o en mora)
export const estadoPrestamo = (p) =>
  p.estado === 'activo' ? (p.vencido ? 'en_mora' : 'por_vencer') : p.estado;

// Texto corto bajo el nombre de un deudor según su estado
export function detalleDeudor(d) {
  switch (d.estado) {
    case 'por_vencer': return traducir('fila.vence', { fecha: fechaCorta(d.proximo_vencimiento) });
    case 'en_mora': return traducir('fila.vencio', { fecha: fechaCorta(d.proximo_vencimiento) });
    case 'pagado': return d.ultimo_abono ? traducir('fila.pago', { fecha: fechaCorta(d.ultimo_abono) }) : traducir('fila.pagado');
    default: return d.telefono || traducir('fila.sinPrestamos');
  }
}

// Monto a mostrar: saldo si debe, monto prestado si ya pagó
export function montoDeudor(d) {
  if (d.estado === 'pagado') return Number(d.ultimo_monto);
  if (d.estado === 'sin_prestamo') return null;
  return Number(d.saldo_pendiente);
}

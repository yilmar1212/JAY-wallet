// Notificaciones de vencimiento (requisito 22).
// Usa la API de Notificaciones del navegador a través del service worker (public/sw.js),
// así funcionan en computador y en celular (Android, y iPhone con la app instalada en la pantalla de inicio).
import { aFecha, fechaCorta, hoyISO, pesos } from './formato';
import { traducir } from '../i18n';

const CLAVE_ULTIMO_AVISO = 'aviso_vencimientos_jaywallet';
export const DIAS_ANTICIPACION = 3;

export const avisosSoportados = () =>
  typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;

export const permisoAvisos = () => (avisosSoportados() ? Notification.permission : 'unsupported');

export function registrarServiceWorker() {
  if (!avisosSoportados()) return;
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker:', err.message));
}

// Debe llamarse desde un clic (los navegadores no dejan pedir permiso sin una acción de la persona)
export async function pedirPermisoAvisos() {
  if (!avisosSoportados()) return 'unsupported';
  return Notification.requestPermission();
}

const diasHasta = (iso) => Math.round((aFecha(iso) - aFecha(hoyISO())) / 86400000);

// Deudores con préstamos en mora o que vencen en los próximos días
export function cobrosPendientes(deudores = []) {
  return deudores
    .filter((d) => d.proximo_vencimiento && (d.estado === 'en_mora'
      || (d.estado === 'por_vencer' && diasHasta(d.proximo_vencimiento) <= DIAS_ANTICIPACION)))
    .sort((a, b) => a.proximo_vencimiento.localeCompare(b.proximo_vencimiento));
}

export function textoAviso(d) {
  const v = { nombre: d.nombre, monto: pesos(d.saldo_pendiente), fecha: fechaCorta(d.proximo_vencimiento) };
  if (d.estado === 'en_mora') return traducir('avisos.vencio', v);
  const dias = diasHasta(d.proximo_vencimiento);
  if (dias === 0) return traducir('avisos.venceHoy', v);
  if (dias === 1) return traducir('avisos.venceManana', v);
  return traducir('avisos.venceEn', { ...v, dias });
}

async function mostrar(titulo, cuerpo, url) {
  const registro = await navigator.serviceWorker.ready;
  await registro.showNotification(titulo, {
    body: cuerpo,
    icon: '/icono-192.png',
    badge: '/icono-192.png',
    data: { url },
    lang: document.documentElement.lang,
    tag: 'vencimientos', // un aviso nuevo reemplaza al anterior en vez de acumularse
  });
}

// Avisa una sola vez al día. Devuelve cuántos cobros se avisaron.
export async function avisarVencimientos(deudores, { forzar = false } = {}) {
  if (permisoAvisos() !== 'granted') return 0;
  const hoy = hoyISO();
  try { if (!forzar && localStorage.getItem(CLAVE_ULTIMO_AVISO) === hoy) return 0; } catch { /* sin almacenamiento */ }

  const pendientes = cobrosPendientes(deudores);
  if (pendientes.length === 0) return 0;

  const titulo = pendientes.length === 1
    ? traducir('avisos.unCobro')
    : traducir('avisos.variosCobros', { n: pendientes.length });
  const lineas = pendientes.slice(0, 3).map(textoAviso);
  if (pendientes.length > 3) lineas.push(traducir('avisos.yMas', { n: pendientes.length - 3 }));
  const url = pendientes.length === 1 ? `/deudores/${pendientes[0].id}` : '/deudores';
  await mostrar(titulo, lineas.join('\n'), url);

  try { localStorage.setItem(CLAVE_ULTIMO_AVISO, hoy); } catch { /* sin almacenamiento */ }
  return pendientes.length;
}

export async function avisoDePrueba() {
  await mostrar(traducir('avisos.activadosTitulo'), traducir('avisos.activadosCuerpo'), '/');
}

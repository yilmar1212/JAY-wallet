// Plan de cuotas de un préstamo: opciones, validación y datos que se envían al backend.
// (Pedido del profesor: tipo de cuota, frecuencia de cobro y amortización.)
import { aNumero, pesos, fechaMedia } from './formato';

export const TIPOS_CUOTA = ['interes_capital', 'solo_interes', 'solo_capital'];
export const FRECUENCIAS = ['diaria', 'semanal', 'quincenal', 'mensual'];
export const MAX_CUOTAS = 360;

// Valores iniciales de los campos del plan (se suman a los del formulario del préstamo)
export const PLAN_VACIO = {
  forma_pago: 'cuotas', // 'cuotas' (plan) | 'unico' (una sola fecha de vencimiento, como antes)
  tipo_cuota: 'interes_capital',
  frecuencia: 'mensual',
  numero_cuotas: '1',
  fecha_vencimiento: '',
};

const numeroCuotas = (v) => Number(String(v.numero_cuotas).trim());
const cuotasValidas = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_CUOTAS;

// Errores de los campos del plan. Monto, interés y fecha del préstamo se validan aparte.
export function erroresPlan(v, t) {
  const er = {};
  if (v.forma_pago === 'cuotas') {
    if (!cuotasValidas(numeroCuotas(v))) er.numero_cuotas = t('plan.errCuotas', { max: MAX_CUOTAS });
    const monto = aNumero(v.monto);
    // El plan se calcula en pesos enteros (el backend también lo exige)
    if (monto > 0 && !Number.isInteger(monto)) er.monto = t('plan.errMontoEntero');
  } else if (!v.fecha_vencimiento) {
    er.fecha_vencimiento = t('comun.errVence');
  } else if (v.fecha_inicio && v.fecha_vencimiento <= v.fecha_inicio) {
    er.fecha_vencimiento = t('comun.errVencePosterior');
  }
  return er;
}

// Campos del plan para POST /api/prestamos (o el préstamo dentro de POST /api/deudores)
export function datosPlan(v) {
  if (v.forma_pago === 'unico') return { fecha_vencimiento: v.fecha_vencimiento };
  return { tipo_cuota: v.tipo_cuota, frecuencia: v.frecuencia, numero_cuotas: numeroCuotas(v) };
}

// Datos para simular el plan (o el pago único), o null si todavía faltan datos o no son válidos (no se simula)
export function datosSimulacion(v) {
  const monto = aNumero(v.monto);
  const tasa = v.tasa_interes === '' ? 0 : aNumero(v.tasa_interes);
  if (v.forma_pago === 'unico') {
    // Pago único: el backend cobra el interés de los días entre el préstamo y el vencimiento
    if (!(monto > 0) || !(tasa >= 0 && tasa <= 100) || !v.fecha_inicio || !v.fecha_vencimiento) return null;
    if (v.fecha_vencimiento <= v.fecha_inicio) return null;
    return { monto, tasa_interes: tasa, fecha_inicio: v.fecha_inicio, fecha_vencimiento: v.fecha_vencimiento };
  }
  const n = numeroCuotas(v);
  if (!(monto > 0) || !Number.isInteger(monto) || !(tasa >= 0 && tasa <= 100) || !cuotasValidas(n) || !v.fecha_inicio) return null;
  const datos = { monto, tasa_interes: tasa, fecha_inicio: v.fecha_inicio, tipo_cuota: v.tipo_cuota, frecuencia: v.frecuencia, numero_cuotas: n };
  // "Cambiar plan": el interés vencido sin pagar se suma a la primera cuota nueva
  return v.interes_adicional > 0 ? { ...datos, interes_adicional: v.interes_adicional } : datos;
}

// Un préstamo sin abonos se puede corregir por completo; con abonos solo se le cambia el plan de pago
export const sePuedeEditar = (p) => Number(p.total_abonado) === 0 && (p.abonos?.length ?? 0) === 0;

// Estado de una cuota -> estilo de la etiqueta (ícono + palabra + color, como los estados de préstamo)
export const ESTADOS_CUOTA = {
  pagada: { icono: 'check', clase: 'pagado' },
  parcial: { icono: 'reloj', clase: 'vencer' },
  pendiente: { icono: 'menos', clase: 'neutro' },
  vencida: { icono: 'alerta', clase: 'mora' },
};

// --- Mensajes para avisar al deudor por WhatsApp o SMS (t = función de traducción) ---

const primerNombre = (nombre = '') => nombre.trim().split(/\s+/)[0] || '';

// Mensaje para recordar una cuota: { numero, numero_cuotas, pendiente, fecha_vencimiento, atrasada }
export function mensajeCuota(t, nombre, c) {
  return t(c.atrasada ? 'avisar.msjCuotaAtrasada' : 'avisar.msjCuota', {
    nombre: primerNombre(nombre),
    numero: c.numero,
    total: c.numero_cuotas,
    valor: pesos(c.pendiente),
    fecha: fechaMedia(c.fecha_vencimiento),
  });
}

// Mensaje con el saldo del deudor (detalle del deudor)
export function mensajeSaldo(t, deudor) {
  return t(deudor.estado === 'en_mora' ? 'avisar.msjSaldoMora' : 'avisar.msjSaldo', {
    nombre: primerNombre(deudor.nombre),
    saldo: pesos(deudor.saldo_pendiente),
    fecha: deudor.proximo_vencimiento ? fechaMedia(deudor.proximo_vencimiento) : '',
  });
}

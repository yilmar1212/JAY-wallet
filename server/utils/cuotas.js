// Cálculo del plan de cuotas de un préstamo. Funciones puras: no tocan la base de datos.
import { fechaValida } from './validaciones.js';

export const TIPOS_CUOTA = ['interes_capital', 'solo_interes', 'solo_capital'];
export const FRECUENCIAS = ['diaria', 'semanal', 'quincenal', 'mensual'];

// Tasa del periodo en % a partir de la tasa mensual en % (ej. 2 % mensual -> 1 % quincenal)
export function tasaPorPeriodo(tasaMensual, frecuencia) {
  switch (frecuencia) {
    case 'mensual': return tasaMensual;
    case 'quincenal': return tasaMensual / 2;
    case 'semanal': return (tasaMensual * 7) / 30;
    case 'diaria': return tasaMensual / 30;
    default: throw new Error(`Frecuencia no válida: ${frecuencia}`);
  }
}

const DIAS_POR_PERIODO = { diaria: 1, semanal: 7, quincenal: 15 };

const aISO = (fecha) => fecha.toISOString().slice(0, 10);

// Fecha de vencimiento de la cuota k (k = 1, 2, ...) contando desde fechaInicio.
// Mensual: mismo día del mes, o el último día si ese mes es más corto (siempre desde el día original).
function fechaCuota(fechaInicio, frecuencia, k) {
  const [a, m, d] = fechaInicio.split('-').map(Number);
  if (frecuencia === 'mensual') {
    const ultimoDia = new Date(Date.UTC(a, m - 1 + k + 1, 0)).getUTCDate();
    return aISO(new Date(Date.UTC(a, m - 1 + k, Math.min(d, ultimoDia))));
  }
  return aISO(new Date(Date.UTC(a, m - 1, d + DIAS_POR_PERIODO[frecuencia] * k)));
}

function validar({ monto, tasaMensual, tipoCuota, frecuencia, numeroCuotas, fechaInicio }) {
  if (typeof monto !== 'number' || !Number.isFinite(monto) || monto <= 0) {
    throw new Error('El monto debe ser un número mayor que 0');
  }
  if (!Number.isInteger(numeroCuotas) || numeroCuotas < 1 || numeroCuotas > 360) {
    throw new Error('El número de cuotas debe ser un entero entre 1 y 360');
  }
  if (typeof tasaMensual !== 'number' || !Number.isFinite(tasaMensual) || tasaMensual < 0) {
    throw new Error('La tasa de interés debe ser un número mayor o igual a 0');
  }
  if (!TIPOS_CUOTA.includes(tipoCuota)) {
    throw new Error(`Tipo de cuota no válido: ${tipoCuota}`);
  }
  if (!FRECUENCIAS.includes(frecuencia)) {
    throw new Error(`Frecuencia no válida: ${frecuencia}`);
  }
  if (!fechaValida(fechaInicio)) {
    throw new Error('La fecha de inicio no es válida (formato AAAA-MM-DD)');
  }
}

// Devuelve [{ numero, fecha_vencimiento, valor_cuota, interes, capital, saldo_capital_despues }]
// con valores en pesos enteros. La última cuota se ajusta para que el capital sume exactamente el monto.
//
// Tipos de cuota:
// - interes_capital: cuota fija (sistema francés); cada cuota paga el interés del periodo y una parte del capital.
// - solo_interes:    cada cuota paga el interés del periodo; el capital completo va en la última.
// - solo_capital:    el capital se paga en cuotas iguales (P/n). El interés de cada periodo se calcula sobre el
//                    saldo de capital al inicio del periodo, se acumula y se cobra completo en la última cuota
//                    (las demás tienen interés 0). Ej.: 900.000 al 5 % en 3 cuotas -> 300.000, 300.000 y 390.000.
//                    Se redondea a pesos una sola vez, sobre el total acumulado.
export function generarCuotas(datos) {
  validar(datos);
  const { tasaMensual, tipoCuota, frecuencia, numeroCuotas: n, fechaInicio } = datos;
  const monto = Math.round(datos.monto);
  const i = tasaPorPeriodo(tasaMensual, frecuencia) / 100;

  // Cuota fija del sistema francés (solo se usa en interes_capital)
  const cuotaFija = i === 0 ? monto / n : (monto * i) / (1 - (1 + i) ** -n);

  const cuotas = [];
  let saldo = monto;
  let interesAcumulado = 0; // solo_capital: interés que se cobra en la última cuota
  for (let k = 1; k <= n; k++) {
    let interes;
    if (tipoCuota === 'solo_capital') {
      interesAcumulado += saldo * i;
      interes = k === n ? Math.round(interesAcumulado) : 0;
    } else {
      interes = Math.round(saldo * i);
    }
    let capital;
    if (k === n) capital = saldo; // ajuste final: deja el saldo exactamente en 0
    else if (tipoCuota === 'interes_capital') capital = Math.round(cuotaFija) - interes;
    else if (tipoCuota === 'solo_interes') capital = 0;
    else capital = Math.round(monto / n);

    saldo -= capital;
    cuotas.push({
      numero: k,
      fecha_vencimiento: fechaCuota(fechaInicio, frecuencia, k),
      valor_cuota: interes + capital,
      interes,
      capital,
      saldo_capital_despues: saldo,
    });
  }
  return cuotas;
}

// Los valores llegan de la base como texto ('94560.00'): se pasan a centavos para sumar sin errores de redondeo
const centavos = (valor) => Math.round(Number(valor) * 100);

// Lo que falta por pagar de un grupo de cuotas
export const saldoCuotas = (cuotas) =>
  cuotas.reduce((s, c) => s + centavos(c.valor_cuota) - centavos(c.valor_pagado), 0) / 100;

// Reparte un abono entre las cuotas pendientes, de la más antigua a la más nueva.
// Devuelve [{ id, numero, aplicado }] solo con las cuotas que reciben dinero.
export function repartirAbono(cuotas, monto) {
  let restante = centavos(monto);
  const reparto = [];
  for (const c of [...cuotas].sort((a, b) => a.numero - b.numero)) {
    if (restante <= 0) break;
    const pendiente = centavos(c.valor_cuota) - centavos(c.valor_pagado);
    if (pendiente <= 0) continue;
    const aplicado = Math.min(pendiente, restante);
    reparto.push({ id: c.id, numero: c.numero, aplicado: aplicado / 100 });
    restante -= aplicado;
  }
  if (restante > 0) throw new Error('El abono excede el saldo pendiente');
  return reparto;
}

// Estado de una cuota, calculado (no se guarda). hoy = 'AAAA-MM-DD'.
// Una cuota con abono parcial y fecha pasada cuenta como vencida.
export function estadoCuota(cuota, hoy) {
  const pendiente = centavos(cuota.valor_cuota) - centavos(cuota.valor_pagado);
  if (pendiente <= 0) return 'pagada';
  if (cuota.fecha_vencimiento < hoy) return 'vencida';
  if (centavos(cuota.valor_pagado) > 0) return 'parcial';
  return 'pendiente';
}

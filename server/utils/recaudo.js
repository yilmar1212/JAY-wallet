// Recaudo del día (pedido del profesor): qué hay que cobrar y qué se cobró en una fecha.
// Función pura: recibe las filas ya consultadas y arma la respuesta con los totales.

const centavos = (valor) => Math.round(Number(valor) * 100);
const sumar = (filas, campo) => filas.reduce((s, f) => s + centavos(f[campo]), 0) / 100;

// porCobrar:  cuotas sin pagar completas que vencen en la fecha o antes (de préstamos activos)
// cobrado:    abonos recibidos en la fecha
// programado: { cuotas, total } de todas las cuotas que vencen en la fecha, pagadas o no
export function resumirRecaudo({ porCobrar = [], cobrado = [], programado = { cuotas: 0, total: 0 } }, fecha) {
  const cuotas = porCobrar.map((c) => ({
    ...c,
    valor_cuota: Number(c.valor_cuota),
    valor_pagado: Number(c.valor_pagado),
    pendiente: Number(c.pendiente),
    atrasada: c.fecha_vencimiento < fecha,
  }));
  const delDia = cuotas.filter((c) => !c.atrasada);
  const atrasadas = cuotas.filter((c) => c.atrasada);
  const abonos = cobrado.map((a) => ({ ...a, monto: Number(a.monto) }));

  return {
    fecha,
    resumen: {
      // Lo que vence ese día según el plan (sirve para medir cuánto se cumplió)
      programado_del_dia: { cuotas: Number(programado.cuotas), total: Number(programado.total) },
      // Lo que falta cobrar
      cuotas_del_dia: delDia.length,
      total_del_dia: sumar(delDia, 'pendiente'),
      cuotas_atrasadas: atrasadas.length,
      total_atrasado: sumar(atrasadas, 'pendiente'),
      total_por_cobrar: sumar(cuotas, 'pendiente'),
      deudores_por_cobrar: new Set(cuotas.map((c) => c.deudor_id)).size,
      // Lo que ya entró
      abonos_recibidos: abonos.length,
      total_cobrado: sumar(abonos, 'monto'),
    },
    por_cobrar: cuotas,
    cobrado: abonos,
  };
}

// --- Texto del SMS diario al prestamista ---
// Sin tildes ni ñ: así el SMS usa el alfabeto GSM-7 (160 caracteres por mensaje).
// Con tildes pasa a UCS-2 y cada mensaje admite solo 70, lo que en Twilio cuesta más segmentos.
const LARGO_MAXIMO_SMS = 160;
const sinTildes = (texto) => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const pesosSMS = (valor) => `$${String(Math.round(valor)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function listaNombres(nombres, maximo) {
  if (nombres.length <= maximo) {
    return nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
  }
  return `${nombres.slice(0, maximo).join(', ')} y ${nombres.length - maximo} mas`;
}

// Resumen del recaudo en un SMS: cuántas cuotas, total y a quién cobrar.
// Devuelve null si no hay nada por cobrar (ese día no se envía SMS).
export function textoSMSRecaudo(recaudo, { maxNombres = 3 } = {}) {
  const { resumen, por_cobrar: cuotas, fecha } = recaudo;
  if (!cuotas.length) return null;

  const [, mes, dia] = fecha.split('-');
  const nombres = [...new Set(cuotas.map((c) => sinTildes(c.nombre)))];
  let texto = `JAY-wallet ${dia}/${mes}: cobrar ${plural(cuotas.length, 'cuota', 'cuotas')} por ${pesosSMS(resumen.total_por_cobrar)}`;
  if (resumen.cuotas_atrasadas > 0) texto += ` (${plural(resumen.cuotas_atrasadas, 'atrasada', 'atrasadas')})`;
  texto += `. ${listaNombres(nombres, maxNombres)}.`;

  return texto.length > LARGO_MAXIMO_SMS ? `${texto.slice(0, LARGO_MAXIMO_SMS - 3)}...` : texto;
}

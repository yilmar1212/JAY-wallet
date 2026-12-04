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

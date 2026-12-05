// Rentabilidad de los préstamos (pantalla Estadística). Funciones puras: no tocan la base de datos.

// Los valores llegan de la base como texto ('94560.00'): se trabaja en centavos para no acumular errores
const centavos = (valor) => Math.round(Number(valor) * 100);

// parte / total × 100, con 2 decimales. Si el total es 0 (no hay capital) el porcentaje es 0: no se divide por cero.
export const porcentaje = (parte, total) => {
  const t = Number(total);
  if (!(t > 0)) return 0;
  return Math.round((Number(parte) / t) * 10000) / 100;
};

// Los últimos n meses ('AAAA-MM'), del más antiguo al actual. hoy = 'AAAA-MM-DD' (fecha de Colombia).
export function ultimosMeses(hoy, n = 6) {
  const [a, m] = hoy.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

// Interés efectivamente cobrado en cada mes, según la fecha de los abonos.
// Los abonos no guardan a qué cuota fueron, así que se vuelve a hacer el reparto, préstamo por préstamo, igual que
// al registrarlos: los abonos en orden (fecha, id) van llenando las cuotas de la más antigua a la más nueva, y dentro
// de cada cuota lo pagado cubre primero su interés y después el capital. La parte de interés que cubre cada abono
// se suma al mes de la fecha del abono. El total coincide con la "ganancia cobrada" de la vista v_prestamos_saldo.
// cuotas: [{ prestamo_id, numero, valor_cuota, interes }]   abonos: [{ id, prestamo_id, fecha, monto }]
// Devuelve { 'AAAA-MM': interés cobrado en pesos }.
export function interesCobradoPorMes(cuotas, abonos) {
  const porPrestamo = new Map();
  for (const c of cuotas) {
    if (!porPrestamo.has(c.prestamo_id)) porPrestamo.set(c.prestamo_id, []);
    porPrestamo.get(c.prestamo_id).push({ numero: c.numero, pendiente: centavos(c.valor_cuota), interes: centavos(c.interes) });
  }
  for (const lista of porPrestamo.values()) lista.sort((a, b) => a.numero - b.numero);

  const ordenados = [...abonos].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id));
  const meses = {};
  for (const abono of ordenados) {
    const lista = porPrestamo.get(abono.prestamo_id) ?? [];
    let restante = centavos(abono.monto);
    let interes = 0;
    for (const c of lista) {
      if (restante <= 0) break;
      if (c.pendiente <= 0) continue;
      const aplicado = Math.min(c.pendiente, restante);
      const cubreInteres = Math.min(aplicado, c.interes);
      c.interes -= cubreInteres;
      c.pendiente -= aplicado;
      restante -= aplicado;
      interes += cubreInteres;
    }
    const mes = String(abono.fecha).slice(0, 7);
    meses[mes] = (meses[mes] ?? 0) + interes;
  }
  return Object.fromEntries(Object.entries(meses).map(([mes, c]) => [mes, c / 100]));
}

// Ganancia de cada uno de los meses pedidos; los meses sin cobro quedan en 0
export const gananciaPorMes = (porMes, meses) => meses.map((mes) => ({ mes, ganancia: porMes[mes] ?? 0 }));

// Indicadores de rentabilidad.
// capitalTotal = capital prestado + disponible. El disponible no puede ser negativo: si no hay proveedores
// registrados (o no alcanzan), el capital total es al menos lo que está prestado.
export function calcularRentabilidad({ capitalColocado, gananciaEsperada, gananciaCobrada, capitalPrestado, disponible }) {
  const capitalTotal = (centavos(capitalPrestado) + Math.max(centavos(disponible), 0)) / 100;
  return {
    capital_colocado: Number(capitalColocado),
    capital_total: capitalTotal,
    rentabilidad_esperada_pct: porcentaje(gananciaEsperada, capitalColocado),
    rentabilidad_cobrada_pct: porcentaje(gananciaCobrada, capitalColocado),
    rentabilidad_capital_total_pct: porcentaje(gananciaCobrada, capitalTotal),
  };
}

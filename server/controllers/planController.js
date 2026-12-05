// Cambiar el plan de pago de un préstamo activo y corregir un préstamo que todavía no tiene abonos.
// Caso real: el cliente pactó cuotas mensuales y luego pide pagar cada 8 días o en otro número de cuotas.
import pool from '../db/db.js';
import { fechaValida, idValido, limpiar, hoyISO, tasaValida } from '../utils/validaciones.js';
import { separarCuotas, describirPlan, sumarInteresPrimera } from '../utils/cuotas.js';
import {
  ErrorNegocio, responderError, tieneValor, pidePlan, calcularPlan, calcularPagoUnico, resolverCodeudor, insertarCuotas,
} from './prestamoController.js';

const MAX_CUOTAS = 360;

// 'AAAA-MM-DD' -> 'DD/MM/AAAA' para la nota del préstamo
const fechaTexto = (iso) => iso.split('-').reverse().join('/');

// Bloquea el préstamo (FOR UPDATE: un abono simultáneo espera) y comprueba que sea del usuario y esté activo
async function prestamoActivo(db, prestamoId, usuarioId) {
  const { rows } = await db.query(
    `SELECT id, deudor_id, codeudor_id, monto, tasa_interes, fecha_inicio, fecha_vencimiento, estado,
            tipo_cuota, frecuencia, numero_cuotas, notas
     FROM prestamos WHERE id = $1 AND usuario_id = $2 FOR UPDATE`,
    [prestamoId, usuarioId]
  );
  if (rows.length === 0) throw new ErrorNegocio('El préstamo no existe', 404);
  const p = rows[0];
  if (p.estado !== 'activo') {
    throw new ErrorNegocio(`Este préstamo está ${p.estado}: solo se pueden cambiar préstamos activos`, 409);
  }
  return p;
}

// Ejecuta fn(cliente) en una transacción y responde; los errores de negocio salen con su código
async function enTransaccion(res, mensajeError, fn) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const respuesta = await fn(cliente);
    await cliente.query('COMMIT');
    res.json({ ok: true, ...respuesta });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    responderError(res, error, mensajeError);
  } finally {
    cliente.release();
  }
}

// PUT /api/prestamos/:id/plan  { tipo_cuota, frecuencia, numero_cuotas, fecha_inicio, tasa_interes (opcional) }
// - Las cuotas pagadas completas se conservan intactas.
// - Una cuota pagada a medias se conserva "cerrada" por lo pagado: lo abonado cubre primero su interés y el resto
//   baja capital (ver separarCuotas en utils/cuotas.js).
// - Las cuotas sin pagos se borran y el capital pendiente se reparte en las cuotas nuevas (generarCuotas),
//   numeradas a continuación de las conservadas. fecha_inicio es desde cuándo corre el plan nuevo (por defecto hoy).
// - El interés no pagado de las cuotas ya vencidas se suma a la primera cuota nueva; el de las futuras se descarta.
export const cambiarPlan = (req, res) => enTransaccion(res, 'Error al cambiar el plan de pago', async (db) => {
  const prestamoId = idValido(req.params.id);
  if (!prestamoId) throw new ErrorNegocio('Préstamo no válido');
  const body = req.body ?? {};

  const p = await prestamoActivo(db, prestamoId, req.usuario.id);

  const fechaInicio = tieneValor(body.fecha_inicio) ? body.fecha_inicio : hoyISO();
  if (!fechaValida(fechaInicio)) throw new ErrorNegocio('La fecha de inicio del plan no es válida');
  if (fechaInicio < p.fecha_inicio) {
    throw new ErrorNegocio('El plan nuevo no puede empezar antes de la fecha del préstamo');
  }
  const tasa = tieneValor(body.tasa_interes) ? tasaValida(body.tasa_interes) : Number(p.tasa_interes);
  if (tasa === null) throw new ErrorNegocio('El interés debe estar entre 0 y 100 %');

  const { rows: cuotas } = await db.query(
    'SELECT id, numero, fecha_vencimiento, valor_cuota, interes, capital, valor_pagado FROM cuotas WHERE prestamo_id = $1 ORDER BY numero',
    [prestamoId]
  );
  const s = separarCuotas(cuotas, p.monto, hoyISO());
  if (s.capitalPendiente <= 0) {
    throw new ErrorNegocio('Este préstamo ya no tiene capital pendiente: no hay cuotas que reprogramar', 409);
  }

  // El plan se calcula en pesos enteros; si el capital pendiente tiene centavos (abonos con centavos),
  // la diferencia se suma al capital de la última cuota para que todo cuadre exacto
  const enteros = Math.max(1, Math.round(s.capitalPendiente));
  const plan = calcularPlan({
    monto: enteros, tasa_interes: tasa, fecha_inicio: fechaInicio,
    tipo_cuota: body.tipo_cuota, frecuencia: body.frecuencia, numero_cuotas: body.numero_cuotas,
  });
  const ajuste = Math.round((s.capitalPendiente - enteros) * 100) / 100;
  const nuevas = sumarInteresPrimera(plan.cuotas.map((c, i) => {
    const ultima = i === plan.cuotas.length - 1;
    const capital = ultima ? Math.round((c.capital + ajuste) * 100) / 100 : c.capital;
    return {
      ...c,
      numero: s.ultimoNumero + c.numero,
      capital,
      valor_cuota: Math.round((c.interes + capital) * 100) / 100,
      saldo_capital_despues: ultima ? 0 : Math.round((c.saldo_capital_despues + ajuste) * 100) / 100,
    };
  }), s.interesVencido);

  const totalCuotas = s.conservadas + nuevas.length;
  if (totalCuotas > MAX_CUOTAS) {
    throw new ErrorNegocio(`El préstamo quedaría con ${totalCuotas} cuotas; el máximo es ${MAX_CUOTAS}`);
  }

  // Cuotas pagadas a medias: quedan cerradas por lo que se pagó
  if (s.cerradas.length > 0) {
    const c = s.cerradas;
    await db.query(
      `UPDATE cuotas q SET valor_cuota = r.valor, interes = r.interes, capital = r.capital, saldo_capital_despues = r.saldo
       FROM unnest($1::int[], $2::numeric[], $3::numeric[], $4::numeric[], $5::numeric[]) AS r(id, valor, interes, capital, saldo)
       WHERE q.id = r.id AND q.prestamo_id = $6`,
      [c.map((x) => x.id), c.map((x) => x.valor_cuota), c.map((x) => x.interes), c.map((x) => x.capital),
        c.map((x) => x.saldo_capital_despues), prestamoId]
    );
  }
  await db.query('DELETE FROM cuotas WHERE prestamo_id = $1 AND valor_pagado = 0', [prestamoId]);
  await insertarCuotas(db, prestamoId, nuevas);

  const anterior = describirPlan(p);
  const nuevo = describirPlan({ tipo_cuota: plan.tipoCuota, frecuencia: plan.frecuencia, numero_cuotas: plan.numeroCuotas, tasa_interes: tasa });
  const conVencido = s.interesVencido > 0 ? ` (incluye $${s.interesVencido.toLocaleString('es-CO')} de interés vencido)` : '';
  const linea = `Plan cambiado el ${fechaTexto(hoyISO())}: ${anterior} -> ${nuevo}${conVencido}`;
  const fechaVencimiento = nuevas[nuevas.length - 1].fecha_vencimiento;

  const { rows } = await db.query(
    `UPDATE prestamos
     SET tipo_cuota = $2, frecuencia = $3, numero_cuotas = $4, fecha_vencimiento = $5, tasa_interes = $6, notas = $7
     WHERE id = $1
     RETURNING *`,
    [prestamoId, plan.tipoCuota, plan.frecuencia, totalCuotas, fechaVencimiento, tasa, p.notas ? `${p.notas}\n${linea}` : linea]
  );

  return {
    mensaje: 'Plan de pago cambiado',
    prestamo: rows[0],
    capital_pendiente: s.capitalPendiente,
    interes_vencido: s.interesVencido,
    cuotas_conservadas: s.conservadas,
    cuotas_cerradas: s.cerradas.map(({ numero, valor_cuota, interes, capital }) => ({ numero, valor_cuota, interes, capital })),
    cuotas: nuevas,
  };
});

// PUT /api/prestamos/:id  — corregir un préstamo que todavía NO tiene abonos (regenera todas sus cuotas).
// { monto, tasa_interes, fecha_inicio, codeudor_id o codeudor_nuevo, notas,
//   y el plan: tipo_cuota, frecuencia, numero_cuotas  o  fecha_vencimiento (pago único) }
// Lo que no llega se mantiene (el codeudor también); el plan sí es obligatorio.
// Con abonos: 409 (para cambiar las cuotas está PUT /api/prestamos/:id/plan).
export const editarPrestamo = (req, res) => enTransaccion(res, 'Error al editar el préstamo', async (db) => {
  const prestamoId = idValido(req.params.id);
  if (!prestamoId) throw new ErrorNegocio('Préstamo no válido');
  const body = req.body ?? {};

  const p = await prestamoActivo(db, prestamoId, req.usuario.id);
  const abonos = await db.query('SELECT 1 FROM abonos WHERE prestamo_id = $1 LIMIT 1', [prestamoId]);
  if (abonos.rowCount > 0) {
    throw new ErrorNegocio(
      'Este préstamo ya tiene abonos: el monto, el interés, la fecha y el codeudor ya no se pueden cambiar. Para cambiar las cuotas usa "Cambiar plan".',
      409
    );
  }

  const conPlan = pidePlan(body);
  if (!conPlan && !tieneValor(body.fecha_vencimiento)) {
    throw new ErrorNegocio('Indica el plan de pago: cuotas (tipo, frecuencia y número de cuotas) o pago único (fecha de vencimiento)');
  }
  const datos = {
    ...body,
    monto: tieneValor(body.monto) ? body.monto : Number(p.monto),
    tasa_interes: tieneValor(body.tasa_interes) ? body.tasa_interes : Number(p.tasa_interes),
    fecha_inicio: tieneValor(body.fecha_inicio) ? body.fecha_inicio : p.fecha_inicio,
  };
  const plan = conPlan ? calcularPlan(datos) : calcularPagoUnico(datos);

  // El codeudor solo cambia si llega uno (registrado o nuevo); si no, se conserva
  const cambiaCodeudor = tieneValor(body.codeudor_id) || (body.codeudor_nuevo !== undefined && body.codeudor_nuevo !== null);
  const codeudorId = cambiaCodeudor ? await resolverCodeudor(db, req.usuario.id, p.deudor_id, body) : p.codeudor_id;

  await db.query('DELETE FROM cuotas WHERE prestamo_id = $1', [prestamoId]);
  await insertarCuotas(db, prestamoId, plan.cuotas);
  const { rows } = await db.query(
    `UPDATE prestamos
     SET codeudor_id = $2, monto = $3, tasa_interes = $4, fecha_inicio = $5, fecha_vencimiento = $6,
         tipo_cuota = $7, frecuencia = $8, numero_cuotas = $9, notas = $10
     WHERE id = $1
     RETURNING *`,
    [prestamoId, codeudorId, plan.monto, plan.tasa, plan.fechaInicio, plan.fechaVencimiento,
      plan.tipoCuota, plan.frecuencia, plan.numeroCuotas, body.notas !== undefined ? limpiar(body.notas) : p.notas]
  );
  return { mensaje: 'Préstamo actualizado', prestamo: { ...rows[0], cuotas: plan.cuotas } };
});

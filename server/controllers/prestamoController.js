import pool from '../db/db.js';
import { dineroValido, tasaValida, fechaValida, idValido, limpiar, hoyISO, telefonoValido } from '../utils/validaciones.js';
import { generarCuotas, saldoCuotas, repartirAbono, estadoCuota, separarCuotas, sumarInteresPrimera } from '../utils/cuotas.js';

// Error con mensaje para el usuario y código HTTP
export class ErrorNegocio extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

export const tieneValor = (v) => v !== undefined && v !== null && v !== '';

// ¿El cliente pidió un plan de cuotas? Si no manda ninguno de estos campos, el préstamo
// se paga en una sola cuota en la fecha de vencimiento (como funcionaba antes de las cuotas).
export const pidePlan = (datos) => ['tipo_cuota', 'frecuencia', 'numero_cuotas'].some((k) => tieneValor(datos[k]));

// Valida monto, tasa y fecha de inicio (comunes a los dos modos)
function datosBase(datos) {
  const monto = dineroValido(datos.monto);
  if (!monto) throw new ErrorNegocio('El monto debe ser un número mayor que 0');

  const tasa = tasaValida(datos.tasa_interes);
  if (tasa === null) throw new ErrorNegocio('El interés debe estar entre 0 y 100 %');

  const fechaInicio = datos.fecha_inicio || hoyISO();
  if (!fechaValida(fechaInicio)) throw new ErrorNegocio('La fecha del préstamo no es válida');
  return { monto, tasa, fechaInicio };
}

// Préstamo con plan de cuotas: la fecha de vencimiento es la de la última cuota
export function calcularPlan(datos) {
  const { monto, tasa, fechaInicio } = datosBase(datos);
  if (!Number.isInteger(monto)) throw new ErrorNegocio('Con plan de cuotas el monto debe ser en pesos enteros');

  const tipoCuota = tieneValor(datos.tipo_cuota) ? datos.tipo_cuota : 'interes_capital';
  const frecuencia = tieneValor(datos.frecuencia) ? datos.frecuencia : 'mensual';
  const numeroCuotas = tieneValor(datos.numero_cuotas) ? Number(datos.numero_cuotas) : 1;

  let cuotas;
  try {
    cuotas = generarCuotas({ monto, tasaMensual: tasa, tipoCuota, frecuencia, numeroCuotas, fechaInicio });
  } catch (error) {
    throw new ErrorNegocio(error.message); // entrada inválida: 400 con el mensaje en español
  }
  return {
    monto, tasa, fechaInicio, tipoCuota, frecuencia, numeroCuotas, cuotas,
    fechaVencimiento: cuotas[cuotas.length - 1].fecha_vencimiento,
  };
}

// Días entre dos fechas 'AAAA-MM-DD' (en UTC, sin problemas de horario)
const diasEntre = (desde, hasta) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000);

// Préstamo sin plan: una sola cuota en la fecha de vencimiento que elige el usuario.
// Cobra el interés de los días del préstamo: monto × tasa mensual × días / 30, redondeado a pesos.
// Ej.: 800.000 al 10 % mensual por 30 días -> 880.000 (interés 80.000). Con tasa 0 es solo el monto.
export function calcularPagoUnico(datos) {
  const { monto, tasa, fechaInicio } = datosBase(datos);
  if (!fechaValida(datos.fecha_vencimiento)) throw new ErrorNegocio('La fecha de vencimiento no es válida');
  // Regla de negocio 2 (PROPUESTA.md): el vencimiento debe ser estrictamente posterior al inicio
  if (datos.fecha_vencimiento < fechaInicio) {
    throw new ErrorNegocio('La fecha de vencimiento no puede ser anterior a la fecha de inicio');
  }
  if (datos.fecha_vencimiento === fechaInicio) {
    throw new ErrorNegocio('La fecha de vencimiento debe ser posterior a la fecha de inicio, no pueden ser el mismo día');
  }
  const dias = diasEntre(fechaInicio, datos.fecha_vencimiento);
  const interes = Math.round((monto * tasa * dias) / (100 * 30));
  return {
    monto, tasa, fechaInicio, tipoCuota: 'solo_capital', frecuencia: 'mensual', numeroCuotas: 1, dias,
    fechaVencimiento: datos.fecha_vencimiento,
    cuotas: [{
      numero: 1, fecha_vencimiento: datos.fecha_vencimiento,
      valor_cuota: monto + interes, interes, capital: monto, saldo_capital_despues: 0,
    }],
  };
}

// Valida nombre, teléfono, documento y dirección de una persona (deudor o codeudor).
// "quien" completa el mensaje: 'del deudor', 'del codeudor'. Los largos máximos son los de la tabla deudores.
export function validarContacto(datos, quien) {
  if (!datos.nombre) throw new ErrorNegocio(`El nombre ${quien} es obligatorio`);
  if (datos.nombre.length > 120) throw new ErrorNegocio(`El nombre ${quien} es demasiado largo (máximo 120 caracteres)`);
  if (!datos.telefono) throw new ErrorNegocio(`El teléfono ${quien} es obligatorio`);
  if (!telefonoValido(datos.telefono)) {
    throw new ErrorNegocio(`El teléfono ${quien} debe tener solo números, de 7 a 15 dígitos`);
  }
  if (!datos.documento) throw new ErrorNegocio(`El documento ${quien} es obligatorio`);
  if (datos.documento.length > 30) throw new ErrorNegocio(`El documento ${quien} es demasiado largo (máximo 30 caracteres)`);
  if (!datos.direccion) throw new ErrorNegocio(`La dirección ${quien} es obligatoria`);
  if (datos.direccion.length > 255) throw new ErrorNegocio(`La dirección ${quien} es demasiado larga (máximo 255 caracteres)`);
}

const MENSAJE_CODEUDOR_INCOMPLETO = 'Este codeudor no tiene teléfono o dirección. Complétalos o registra uno nuevo.';

// Todo préstamo nuevo necesita codeudor: uno ya registrado (codeudor_id) o uno nuevo (codeudor_nuevo),
// que se crea aquí en la tabla deudores, dentro de la misma transacción del préstamo. Devuelve el id del codeudor.
export async function resolverCodeudor(db, usuarioId, deudorId, datos) {
  const conId = tieneValor(datos.codeudor_id);
  const conNuevo = datos.codeudor_nuevo !== undefined && datos.codeudor_nuevo !== null;
  if (conId && conNuevo) throw new ErrorNegocio('Elige un codeudor registrado o registra uno nuevo, no los dos');
  if (!conId && !conNuevo) throw new ErrorNegocio('El préstamo necesita un codeudor');

  if (conId) {
    const codeudorId = idValido(datos.codeudor_id);
    if (!codeudorId) throw new ErrorNegocio('El codeudor no es válido');
    if (codeudorId === deudorId) throw new ErrorNegocio('El codeudor debe ser una persona distinta al deudor');
    const { rows } = await db.query(
      'SELECT id, telefono, direccion FROM deudores WHERE id = $1 AND usuario_id = $2',
      [codeudorId, usuarioId]
    );
    if (rows.length === 0) throw new ErrorNegocio('El codeudor no existe', 404);
    if (!rows[0].telefono?.trim() || !rows[0].direccion?.trim()) throw new ErrorNegocio(MENSAJE_CODEUDOR_INCOMPLETO);
    return codeudorId;
  }

  if (typeof datos.codeudor_nuevo !== 'object' || Array.isArray(datos.codeudor_nuevo)) {
    throw new ErrorNegocio('Los datos del codeudor nuevo no son válidos');
  }
  const c = datos.codeudor_nuevo;
  const nuevo = {
    nombre: limpiar(c.nombre), telefono: limpiar(c.telefono), direccion: limpiar(c.direccion), documento: limpiar(c.documento),
  };
  validarContacto(nuevo, 'del codeudor');
  try {
    const { rows } = await db.query(
      `INSERT INTO deudores (usuario_id, nombre, documento, telefono, direccion)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [usuarioId, nuevo.nombre, nuevo.documento, nuevo.telefono, nuevo.direccion]
    );
    return rows[0].id;
  } catch (error) {
    // 23505 = UNIQUE (usuario_id, documento): esa persona ya está registrada
    if (error.code === '23505') {
      throw new ErrorNegocio('Ya tienes una persona registrada con el documento del codeudor: elígela en "Elegir uno registrado"', 409);
    }
    throw error;
  }
}

// Valida e inserta un préstamo con sus cuotas (y su codeudor, si es nuevo) usando la conexión recibida.
// Debe llamarse dentro de una transacción: son varios INSERT que van juntos.
export async function insertarPrestamo(db, usuarioId, deudorId, datos = {}) {
  const plan = pidePlan(datos) ? calcularPlan(datos) : calcularPagoUnico(datos);
  const codeudorId = await resolverCodeudor(db, usuarioId, deudorId, datos);

  const resultado = await db.query(
    `INSERT INTO prestamos (usuario_id, deudor_id, codeudor_id, monto, tasa_interes, fecha_inicio, fecha_vencimiento, notas,
                            tipo_cuota, frecuencia, numero_cuotas)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [usuarioId, deudorId, codeudorId, plan.monto, plan.tasa, plan.fechaInicio, plan.fechaVencimiento, limpiar(datos.notas),
      plan.tipoCuota, plan.frecuencia, plan.numeroCuotas]
  );
  const prestamo = resultado.rows[0];
  await insertarCuotas(db, prestamo.id, plan.cuotas);
  return { ...prestamo, cuotas: plan.cuotas };
}

// Todas las cuotas en un solo INSERT (unnest convierte los arreglos en filas)
export async function insertarCuotas(db, prestamoId, c) {
  await db.query(
    `INSERT INTO cuotas (prestamo_id, numero, fecha_vencimiento, valor_cuota, interes, capital, saldo_capital_despues)
     SELECT $1, * FROM unnest($2::int[], $3::date[], $4::numeric[], $5::numeric[], $6::numeric[], $7::numeric[])`,
    [prestamoId, c.map((x) => x.numero), c.map((x) => x.fecha_vencimiento), c.map((x) => x.valor_cuota),
      c.map((x) => x.interes), c.map((x) => x.capital), c.map((x) => x.saldo_capital_despues)]
  );
}

// Responde según el tipo de error
export function responderError(res, error, mensajeGenerico) {
  if (error instanceof ErrorNegocio) {
    return res.status(error.status).json({ ok: false, mensaje: error.message });
  }
  console.error(error);
  return res.status(500).json({ ok: false, mensaje: mensajeGenerico });
}

// POST /api/prestamos
// { deudor_id, monto, tasa_interes, fecha_inicio, notas,
//   codeudor_id  o  codeudor_nuevo: { nombre, telefono, direccion, documento }  (obligatorio uno de los dos),
//   y además: fecha_vencimiento (pago único)  o  tipo_cuota, frecuencia, numero_cuotas (plan de cuotas) }
export const crearPrestamo = async (req, res) => {
  const cliente = await pool.connect();
  try {
    const usuarioId = req.usuario.id;
    const deudorId = idValido(req.body.deudor_id);
    if (!deudorId) throw new ErrorNegocio('Falta el deudor');

    const deudor = await cliente.query('SELECT 1 FROM deudores WHERE id = $1 AND usuario_id = $2', [deudorId, usuarioId]);
    if (deudor.rowCount === 0) throw new ErrorNegocio('El deudor no existe', 404);

    // Transacción: el préstamo y sus cuotas se guardan juntos o no se guarda nada
    await cliente.query('BEGIN');
    const prestamo = await insertarPrestamo(cliente, usuarioId, deudorId, req.body);
    await cliente.query('COMMIT');
    res.status(201).json({ ok: true, mensaje: 'Préstamo registrado', prestamo });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    responderError(res, error, 'Error al registrar el préstamo');
  } finally {
    cliente.release();
  }
};

// POST /api/prestamos/simular-cuotas
//   plan de cuotas: { monto, tasa_interes, tipo_cuota, frecuencia, numero_cuotas, fecha_inicio }
//   pago único:     { monto, tasa_interes, fecha_inicio, fecha_vencimiento }  (sin campos de plan; el resumen trae "dias")
//   interes_adicional (opcional, plan de cuotas): se suma a la primera cuota. Lo usa "Cambiar plan" para mostrar
//   el interés vencido que pasa al plan nuevo.
// Calcula el plan sin guardar nada, para mostrarlo antes de confirmar el préstamo.
export const simularCuotas = (req, res) => {
  try {
    const unico = !pidePlan(req.body) && tieneValor(req.body.fecha_vencimiento);
    const plan = unico ? calcularPagoUnico(req.body) : calcularPlan(req.body);
    if (!unico && tieneValor(req.body.interes_adicional)) {
      const extra = Number(req.body.interes_adicional);
      if (!Number.isFinite(extra) || extra < 0) throw new ErrorNegocio('El interés adicional no es válido');
      plan.cuotas = sumarInteresPrimera(plan.cuotas, Math.round(extra * 100) / 100);
    }
    const total = plan.cuotas.reduce((s, c) => s + c.valor_cuota, 0);
    res.json({
      ok: true,
      cuotas: plan.cuotas,
      resumen: {
        monto: plan.monto,
        total_a_pagar: total,
        total_interes: total - plan.monto,
        fecha_vencimiento: plan.fechaVencimiento,
        ...(unico ? { dias: plan.dias } : {}),
      },
    });
  } catch (error) {
    responderError(res, error, 'Error al calcular las cuotas');
  }
};

// GET /api/prestamos/:id/cuotas -> el préstamo con su resumen y sus cuotas (con el estado de cada una)
export const obtenerCuotas = async (req, res) => {
  try {
    const usuarioId = req.usuario.id;
    const prestamoId = idValido(req.params.id);
    if (!prestamoId) throw new ErrorNegocio('Préstamo no válido');

    const prestamo = await pool.query(
      `SELECT id, deudor_id, monto, tasa_interes, tipo_cuota, frecuencia, numero_cuotas, fecha_inicio, fecha_vencimiento,
              estado, total_abonado, total_a_pagar, saldo_pendiente, saldo_capital, proximo_vencimiento,
              cuotas_vencidas, vencido, ganancia_esperada, ganancia_cobrada
       FROM v_prestamos_saldo WHERE id = $1 AND usuario_id = $2`,
      [prestamoId, usuarioId]
    );
    if (prestamo.rowCount === 0) throw new ErrorNegocio('El préstamo no existe', 404);

    const { rows } = await pool.query(
      `SELECT id, numero, fecha_vencimiento, valor_cuota, interes, capital, saldo_capital_despues, valor_pagado
       FROM cuotas WHERE prestamo_id = $1 ORDER BY numero`,
      [prestamoId]
    );
    const hoy = hoyISO();
    const cuotas = rows.map((c) => {
      const n = {
        ...c,
        valor_cuota: Number(c.valor_cuota),
        interes: Number(c.interes),
        capital: Number(c.capital),
        saldo_capital_despues: Number(c.saldo_capital_despues),
        valor_pagado: Number(c.valor_pagado),
      };
      return { ...n, saldo: saldoCuotas([n]), estado: estadoCuota(n, hoy) };
    });

    // Lo que pasaría al cambiar el plan: capital pendiente e interés vencido sin pagar (para el diálogo "Cambiar plan")
    const s = separarCuotas(rows, prestamo.rows[0].monto, hoy);
    res.json({
      ok: true, prestamo: prestamo.rows[0], cuotas,
      cambio_plan: { capital_pendiente: s.capitalPendiente, interes_vencido: s.interesVencido },
    });
  } catch (error) {
    responderError(res, error, 'Error al obtener las cuotas');
  }
};

// POST /api/prestamos/:id/abonos  { monto, fecha, nota }
// El abono se reparte entre las cuotas pendientes, de la más antigua a la más nueva.
// Si deja todas las cuotas pagadas, el préstamo pasa a "pagado".
export const registrarAbono = async (req, res) => {
  const cliente = await pool.connect();
  try {
    const usuarioId = req.usuario.id;
    const prestamoId = idValido(req.params.id);
    if (!prestamoId) throw new ErrorNegocio('Préstamo no válido');

    const monto = dineroValido(req.body.monto);
    if (!monto) throw new ErrorNegocio('El abono debe ser un número mayor que 0');
    const fecha = req.body.fecha || hoyISO();
    if (!fechaValida(fecha)) throw new ErrorNegocio('La fecha del abono no es válida');

    await cliente.query('BEGIN');
    // FOR UPDATE bloquea el préstamo: dos abonos simultáneos al mismo préstamo esperan su turno,
    // así que también sus cuotas se leen y actualizan de a uno
    const prestamo = await cliente.query(
      'SELECT id, estado, fecha_inicio FROM prestamos WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
      [prestamoId, usuarioId]
    );
    if (prestamo.rowCount === 0) throw new ErrorNegocio('El préstamo no existe', 404);
    if (prestamo.rows[0].estado !== 'activo') throw new ErrorNegocio('Solo se pueden registrar abonos a préstamos activos');
    if (fecha < prestamo.rows[0].fecha_inicio) throw new ErrorNegocio('El abono no puede ser anterior a la fecha del préstamo');

    const { rows: cuotas } = await cliente.query(
      'SELECT id, numero, valor_cuota, valor_pagado FROM cuotas WHERE prestamo_id = $1 ORDER BY numero',
      [prestamoId]
    );
    if (cuotas.length === 0) throw new Error(`El préstamo ${prestamoId} no tiene cuotas (¿falta correr la migración 002?)`);

    // Regla de negocio 1 (PROPUESTA.md): no se permiten abonos mayores al saldo pendiente
    // (con cuotas, el saldo incluye los intereses de las cuotas que faltan)
    const saldo = saldoCuotas(cuotas);
    if (monto > saldo) {
      throw new ErrorNegocio(`El abono excede el saldo pendiente actual ($ ${saldo.toLocaleString('es-CO')})`);
    }
    const reparto = repartirAbono(cuotas, monto);

    const abono = await cliente.query(
      'INSERT INTO abonos (prestamo_id, monto, fecha, nota) VALUES ($1, $2, $3, $4) RETURNING *',
      [prestamoId, monto, fecha, limpiar(req.body.nota)]
    );
    await cliente.query(
      `UPDATE cuotas c SET valor_pagado = c.valor_pagado + r.aplicado
       FROM unnest($1::int[], $2::numeric[]) AS r(id, aplicado)
       WHERE c.id = r.id`,
      [reparto.map((r) => r.id), reparto.map((r) => r.aplicado)]
    );

    const quedaPagado = Math.round(saldo * 100) - Math.round(monto * 100) <= 0;
    if (quedaPagado) {
      await cliente.query("UPDATE prestamos SET estado = 'pagado' WHERE id = $1", [prestamoId]);
    }
    await cliente.query('COMMIT');

    res.status(201).json({
      ok: true,
      mensaje: quedaPagado ? 'Abono registrado. El préstamo quedó pagado.' : 'Abono registrado',
      abono: abono.rows[0],
      prestamo_pagado: quedaPagado,
      cuotas_abonadas: reparto.map(({ numero, aplicado }) => ({ numero, aplicado })),
    });
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    responderError(res, error, 'Error al registrar el abono');
  } finally {
    cliente.release();
  }
};

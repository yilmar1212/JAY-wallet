import { useEffect, useId, useState } from 'react';
import Icono from './Icono';
import { Campo, ErrorCarga, Esqueleto } from './Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import { pesos, fechaMedia, diaSiguiente, enlacesAviso, hoyColombia } from '../utils/formato';
import { TIPOS_CUOTA, FRECUENCIAS, MAX_CUOTAS, ESTADOS_CUOTA, datosSimulacion, mensajeCuota } from '../utils/plan';
import { useT } from '../i18n';

// Campos del plan de pago: forma de pago y, según ella, tipo de cuota + frecuencia + número de cuotas,
// o la fecha de vencimiento (pago único). Van dentro del formulario del préstamo.
// soloCuotas: sin la elección de forma de pago (al cambiar el plan de un préstamo con abonos solo se reparte en cuotas).
export function CamposPlan({ valores, cambiar, errores, soloCuotas = false }) {
  const t = useT();
  const idForma = useId();
  return (
    <>
      {!soloCuotas && <fieldset className="opciones-forma">
        <legend>{t('plan.formaPago')}</legend>
        <div className="opciones-forma-lista">
          {['cuotas', 'unico'].map((forma) => (
            <label key={forma} className="opcion-forma">
              <input type="radio" name="forma_pago" value={forma} checked={valores.forma_pago === forma} onChange={cambiar}
                aria-describedby={`${idForma}-${forma}`} />
              <span>
                <span className="opcion-titulo">{t(`plan.forma.${forma}`)}</span>
                <span id={`${idForma}-${forma}`} className="opcion-desc">{t(`plan.forma.${forma}Desc`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>}

      {soloCuotas || valores.forma_pago === 'cuotas' ? (
        <>
          <Campo as="select" etiqueta={t('plan.tipo')} name="tipo_cuota" value={valores.tipo_cuota} onChange={cambiar}
            ayuda={t(`plan.tipo.${valores.tipo_cuota}Desc`)}>
            {TIPOS_CUOTA.map((tipo) => <option key={tipo} value={tipo}>{t(`plan.tipo.${tipo}`)}</option>)}
          </Campo>
          <div className="fila-campos">
            <Campo as="select" etiqueta={t('plan.frecuencia')} name="frecuencia" value={valores.frecuencia} onChange={cambiar}>
              {FRECUENCIAS.map((f) => <option key={f} value={f}>{t(`plan.frec.${f}`)}</option>)}
            </Campo>
            <Campo etiqueta={t('plan.numeroCuotas')} name="numero_cuotas" type="number" inputMode="numeric" min={1} max={MAX_CUOTAS} step={1}
              value={valores.numero_cuotas} onChange={cambiar} error={errores.numero_cuotas} autoComplete="off" required />
          </div>
        </>
      ) : (
        <Campo etiqueta={t('comun.vence')} name="fecha_vencimiento" type="date" value={valores.fecha_vencimiento}
          min={valores.fecha_inicio ? diaSiguiente(valores.fecha_inicio) : undefined} onChange={cambiar}
          error={errores.fecha_vencimiento} required />
      )}
    </>
  );
}

// Vista previa del plan: se calcula en el backend (POST /api/prestamos/simular-cuotas) mientras la persona escribe.
// No guarda nada. Se espera medio segundo sin cambios antes de pedirlo, para no consultar en cada tecla.
// avisarVencidas: avisa si alguna cuota simulada vencería antes de hoy (Cambiar plan / Editar préstamo con fecha pasada).
export function SimulacionPlan({ valores, avisarVencidas = false }) {
  const api = useApi();
  const t = useT();
  const datos = datosSimulacion(valores);
  const clave = datos ? JSON.stringify(datos) : null;
  const [resultado, setResultado] = useState({ clave: null, plan: null, error: '' });

  useEffect(() => {
    if (!clave) return undefined;
    let vigente = true;
    const espera = setTimeout(() => {
      api('/api/prestamos/simular-cuotas', { method: 'POST', body: JSON.parse(clave) })
        .then((r) => vigente && setResultado({ clave, plan: r, error: '' }))
        .catch((err) => vigente && !err.silencioso && setResultado({ clave, plan: null, error: err.message }));
    }, 500);
    return () => { vigente = false; clearTimeout(espera); };
  }, [api, clave]);

  const unico = valores.forma_pago === 'unico';
  if (!clave) return <p className="texto-debil simulacion-ayuda">{t(unico ? 'plan.completaDatosUnico' : 'plan.completaDatos')}</p>;
  const actual = resultado.clave === clave;
  // Cuotas que quedarían vencidas apenas se guarde (vencimiento anterior a hoy en Colombia)
  const hoy = hoyColombia();
  const vencidas = avisarVencidas && actual && resultado.plan
    ? resultado.plan.cuotas.filter((c) => c.fecha_vencimiento < hoy).length : 0;
  const aviso = vencidas > 0 ? t(vencidas === 1 ? 'plan.avisoVencidasUna' : 'plan.avisoVencidas', { n: vencidas }) : '';

  return (
    <section className="simulacion" aria-labelledby="titulo-simulacion">
      <h3 id="titulo-simulacion" className="sr-only">{t('plan.simulacion')}</h3>
      {/* Anuncia el resultado al lector de pantalla cuando cambia */}
      <p className="sr-only" role="status">{actual && resultado.plan ? `${textoResumen(resultado.plan, valores, t)} ${aviso}` : ''}</p>
      {aviso && <p className="aviso-vencidas" aria-hidden="true"><Icono nombre="alerta" /> <span>{aviso}</span></p>}
      {!actual && <p className="texto-debil simulacion-ayuda" aria-hidden="true">{t('plan.calculando')}</p>}
      {actual && resultado.error && <p className="error-general"><Icono nombre="alerta" /> {resultado.error}</p>}
      {actual && resultado.plan && (unico
        ? <ResumenPagoUnico resumen={resultado.plan.resumen} />
        : <ResumenPlan plan={resultado.plan} valores={valores} />)}
    </section>
  );
}

const cuotasIguales = (cuotas) => cuotas.every((c) => c.valor_cuota === cuotas[0].valor_cuota);

function textoResumen({ cuotas, resumen }, valores, t) {
  if (valores.forma_pago === 'unico') {
    return t('plan.resumenUnicoSr', {
      total: pesos(resumen.total_a_pagar), fecha: fechaMedia(resumen.fecha_vencimiento),
      ganancia: pesos(resumen.total_interes), dias: resumen.dias,
    });
  }
  return t('plan.resumenSr', {
    n: cuotas.length,
    frecuencia: t(`plan.frecPlural.${valores.frecuencia}`),
    cuota: pesos(cuotas[0].valor_cuota),
    total: pesos(resumen.total_a_pagar),
    ganancia: pesos(resumen.total_interes),
  });
}

function ResumenPlan({ plan: { cuotas, resumen }, valores }) {
  const t = useT();
  const iguales = cuotasIguales(cuotas);
  const ultima = cuotas[cuotas.length - 1];
  return (
    <>
      <div className="resultado-cuota resumen-plan">
        <p className="resumen-etiqueta">{iguales ? t('plan.valorCuota') : t('plan.primeraCuota')}</p>
        <p className="resumen-cifra">{pesos(cuotas[0].valor_cuota)}</p>
        <p className="resumen-pie">
          {t(cuotas.length === 1 ? 'plan.unaCuota' : 'plan.nCuotas', { n: cuotas.length, frecuencia: t(`plan.frecPlural.${valores.frecuencia}`) })}
          {!iguales && ` · ${t('plan.ultimaCuota', { valor: pesos(ultima.valor_cuota) })}`}
        </p>
        <dl className="resumen-plan-datos">
          <div><dt>{t('plan.totalPagar')}</dt><dd>{pesos(resumen.total_a_pagar)}</dd></div>
          <div><dt>{t('plan.ganancia')}</dt><dd>{pesos(resumen.total_interes)}</dd></div>
          <div><dt>{t('plan.terminaEl')}</dt><dd>{fechaMedia(resumen.fecha_vencimiento)}</dd></div>
        </dl>
      </div>
      <details className="abonos">
        <summary>{t('plan.verTabla')}</summary>
        <TablaAmortizacion cuotas={cuotas} />
      </details>
    </>
  );
}

// Resumen del pago único: total a pagar (monto + interés de los días) en la fecha de vencimiento
function ResumenPagoUnico({ resumen }) {
  const t = useT();
  return (
    <div className="resultado-cuota resumen-plan">
      <p className="resumen-etiqueta">{t('plan.unicoTotal', { fecha: fechaMedia(resumen.fecha_vencimiento) })}</p>
      <p className="resumen-cifra">{pesos(resumen.total_a_pagar)}</p>
      <p className="resumen-pie">{t(resumen.dias === 1 ? 'plan.unicoUnDia' : 'plan.unicoDias', { dias: resumen.dias })}</p>
      <dl className="resumen-plan-datos">
        <div><dt>{t('plan.unicoCapital')}</dt><dd>{pesos(resumen.monto)}</dd></div>
        <div><dt>{t('plan.ganancia')}</dt><dd>{pesos(resumen.total_interes)}</dd></div>
      </dl>
    </div>
  );
}

// Etiqueta del estado de una cuota (pendiente, parcial, pagada, vencida)
export function EstadoCuota({ estado }) {
  const t = useT();
  const e = ESTADOS_CUOTA[estado] ?? ESTADOS_CUOTA.pendiente;
  return <span className={`estado ${e.clase}`}><Icono nombre={e.icono} /> {t(`cuota.${estado}`)}</span>;
}

// Tabla de amortización. Con conEstado muestra además lo pagado, el estado y el botón para avisar al deudor.
// En celular la tabla se desplaza de lado; la región tiene foco para poder moverla con el teclado (WCAG 2.1.1).
export function TablaAmortizacion({ cuotas, conEstado = false, deudor, numeroCuotas }) {
  const t = useT();
  const idTitulo = useId();
  return (
    <div className="tabla-scroll" role="region" aria-labelledby={idTitulo} tabIndex={0}>
      <table className="tabla-amortizacion">
        <caption id={idTitulo}>{t('plan.tablaTitulo')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('plan.col.numero')}</th>
            <th scope="col">{t('plan.col.vence')}</th>
            <th scope="col" className="num">{t('plan.col.cuota')}</th>
            <th scope="col" className="num">{t('plan.col.interes')}</th>
            <th scope="col" className="num">{t('plan.col.capital')}</th>
            <th scope="col" className="num">{t('plan.col.saldo')}</th>
            {conEstado && <th scope="col" className="num">{t('plan.col.pagado')}</th>}
            {conEstado && <th scope="col">{t('plan.col.estado')}</th>}
            {conEstado && deudor?.telefono && <th scope="col"><span className="sr-only">{t('avisar.titulo')}</span></th>}
          </tr>
        </thead>
        <tbody>
          {cuotas.map((c) => (
            <tr key={c.numero}>
              <th scope="row">{c.numero}</th>
              <td>{fechaMedia(c.fecha_vencimiento)}</td>
              <td className="num">{pesos(c.valor_cuota)}</td>
              <td className="num">{pesos(c.interes)}</td>
              <td className="num">{pesos(c.capital)}</td>
              <td className="num">{pesos(c.saldo_capital_despues)}</td>
              {conEstado && <td className="num">{pesos(c.valor_pagado)}</td>}
              {conEstado && <td><EstadoCuota estado={c.estado} /></td>}
              {conEstado && deudor?.telefono && (
                <td>
                  {c.estado !== 'pagada' && (
                    <AvisarDeudor telefono={deudor.telefono} compacto
                      mensaje={mensajeCuota(t, deudor.nombre, { ...c, numero_cuotas: numeroCuotas, pendiente: c.saldo, atrasada: c.estado === 'vencida' })} />
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Cuotas guardadas de un préstamo, con su estado (GET /api/prestamos/:id/cuotas)
export function CuotasPrestamo({ prestamoId, deudor }) {
  const { datos, cargando, error, recargar } = useDatos(`/api/prestamos/${prestamoId}/cuotas`);
  if (cargando) return <Esqueleto filas={2} alto={44} />;
  if (error) return <ErrorCarga error={error} onReintentar={recargar} />;
  return <TablaAmortizacion cuotas={datos.cuotas} conEstado deudor={deudor} numeroCuotas={datos.prestamo.numero_cuotas} />;
}

// --- Avisar al deudor por WhatsApp o SMS ---

// Botón "Avisar por WhatsApp / SMS": al abrirlo muestra los dos enlaces con el mensaje ya escrito.
// Usa details/summary: funciona con teclado y lector de pantalla sin JavaScript extra.
// Si el teléfono no sirve, no se muestra.
export function AvisarDeudor({ telefono, mensaje, compacto = false }) {
  const t = useT();
  const enlaces = enlacesAviso(telefono, mensaje);
  if (!enlaces) return null;
  return (
    <details className={`avisar ${compacto ? 'compacto' : ''}`}>
      <summary className="btn btn-secundario">
        <Icono nombre="mensaje" /> <span className={compacto ? 'sr-only' : undefined}>{t('avisar.titulo')}</span>
        {compacto && <span aria-hidden="true">{t('avisar.corto')}</span>}
      </summary>
      <div className="avisar-opciones">
        <p className="avisar-vista">{mensaje}</p>
        <a className="btn btn-primario" href={enlaces.whatsapp} target="_blank" rel="noopener noreferrer">
          WhatsApp <span className="sr-only">{t('comun.abreOtraPestana')}</span>
        </a>
        <a className="btn btn-secundario" href={enlaces.sms}>SMS</a>
      </div>
    </details>
  );
}

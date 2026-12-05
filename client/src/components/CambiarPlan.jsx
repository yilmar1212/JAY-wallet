import { useRef, useState } from 'react';
import Icono from './Icono';
import { Campo, Dialogo, ErrorCarga, Esqueleto } from './Comunes';
import { CamposPlan, SimulacionPlan } from './Cuotas';
import { CamposCodeudor } from './Codeudor';
import { useApi, useDatos } from '../hooks/useApi';
import { pesos, aNumero, hoyISO, enfocarPrimerError } from '../utils/formato';
import { erroresPlan, datosPlan, sePuedeEditar } from '../utils/plan';
import { CODEUDOR_VACIO, erroresCodeudor, datosCodeudor } from '../utils/codeudor';
import { useT } from '../i18n';

// Valores iniciales del diálogo a partir del préstamo
function valoresIniciales(p, editar) {
  const comunes = {
    tasa_interes: String(Number(p.tasa_interes)),
    tipo_cuota: p.tipo_cuota || 'interes_capital',
    frecuencia: p.frecuencia || 'mensual',
    numero_cuotas: String(p.numero_cuotas ?? 1),
    fecha_vencimiento: p.fecha_vencimiento,
  };
  if (!editar) {
    // Cambiar plan: el plan nuevo reparte el capital pendiente y empieza hoy
    return { ...comunes, forma_pago: 'cuotas', monto: String(Math.round(Number(p.saldo_capital))), fecha_inicio: hoyISO() };
  }
  // Un pago único se guarda como una sola cuota "solo capital": se abre en esa forma
  const unico = p.tipo_cuota === 'solo_capital' && Number(p.numero_cuotas) === 1;
  return {
    ...comunes, ...CODEUDOR_VACIO,
    forma_pago: unico ? 'unico' : 'cuotas',
    monto: String(Number(p.monto)),
    fecha_inicio: p.fecha_inicio,
    codeudor_id: p.codeudor_id ? String(p.codeudor_id) : '',
  };
}

// Diálogo "Cambiar plan" (préstamo con abonos) o "Editar préstamo" (sin abonos).
// Muestra la simulación de las cuotas nuevas antes de confirmar (POST /api/prestamos/simular-cuotas).
export function DialogoPlan({ prestamo: p, deudorId, onCerrar, onListo }) {
  const api = useApi();
  const t = useT();
  const cuerpoRef = useRef(null);
  const editar = sePuedeEditar(p);
  const [valores, setValores] = useState(() => valoresIniciales(p, editar));
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);
  // Al editar se puede cambiar el codeudor: personas registradas menos el propio deudor
  const registrados = useDatos(editar ? '/api/deudores' : null);
  const candidatos = (registrados.datos?.deudores ?? []).filter((x) => x.id !== deudorId);
  // Al cambiar el plan, el servidor dice el capital pendiente y el interés vencido sin pagar que pasa al plan nuevo
  const cambio = useDatos(editar ? null : `/api/prestamos/${p.id}/cuotas`);
  const capital = cambio.datos?.cambio_plan.capital_pendiente ?? Number(p.saldo_capital);
  const interesVencido = cambio.datos?.cambio_plan.interes_vencido ?? 0;
  // Para la simulación: el capital pendiente (en pesos enteros) y el interés vencido en la primera cuota
  const valoresSimulacion = editar ? valores : { ...valores, monto: String(Math.round(capital)), interes_adicional: interesVencido };

  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (editar ? registrados.cargando : !cambio.datos) return;
    const monto = aNumero(valores.monto);
    const tasa = valores.tasa_interes === '' ? 0 : aNumero(valores.tasa_interes);
    const er = { ...erroresPlan(editar ? valores : { ...valores, forma_pago: 'cuotas' }, t) };
    if (!(tasa >= 0 && tasa <= 100)) er.tasa_interes = t('comun.errTasa');
    if (!valores.fecha_inicio) er.fecha_inicio = t('comun.errFechaInicio');
    if (editar) {
      Object.assign(er, erroresCodeudor(valores, candidatos, t));
      if (!(monto > 0)) er.monto = t('comun.errMonto');
    } else {
      delete er.monto; // el capital pendiente no se escribe
      if (valores.fecha_inicio && valores.fecha_inicio < p.fecha_inicio) er.fecha_inicio = t('plan.errInicioNuevo');
    }
    setErrores(er);
    if (enfocarPrimerError(cuerpoRef.current?.closest('form'), er)) return;

    setGuardando(true);
    setErrorGeneral('');
    try {
      if (editar) {
        await api(`/api/prestamos/${p.id}`, {
          method: 'PUT',
          body: {
            monto, tasa_interes: tasa, fecha_inicio: valores.fecha_inicio,
            ...datosPlan(valores), ...datosCodeudor(valores, candidatos),
          },
        });
        onListo(t('plan.editado'));
      } else {
        await api(`/api/prestamos/${p.id}/plan`, {
          method: 'PUT',
          body: {
            tipo_cuota: valores.tipo_cuota, frecuencia: valores.frecuencia, numero_cuotas: Number(valores.numero_cuotas),
            fecha_inicio: valores.fecha_inicio, tasa_interes: tasa,
          },
        });
        onListo(t('plan.cambiado'));
      }
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
      setGuardando(false);
    }
  };

  return (
    <Dialogo
      titulo={editar ? t('plan.editarPrestamo') : t('plan.cambiar')}
      onCerrar={onCerrar}
      onSubmit={guardar}
      pie={<>
        <button type="button" className="btn btn-secundario" onClick={onCerrar}>{t('comun.cancelar')}</button>
        <button type="submit" className="btn btn-primario" disabled={guardando}>
          {guardando ? t('comun.guardando') : editar ? t('plan.guardarEdicion') : t('plan.confirmarCambio')}
        </button>
      </>}
    >
      <div ref={cuerpoRef} className="formulario">
        {errorGeneral && <p className="error-general" role="alert"><Icono nombre="alerta" /> {errorGeneral}</p>}

        {editar ? (
          <>
            <p className="texto-debil">{t('plan.editarExplica')}</p>
            <div className="fila-campos">
              <Campo etiqueta={t('comun.monto')} name="monto" inputMode="numeric" prefijo="$" value={valores.monto} onChange={cambiar}
                error={errores.monto} autoComplete="off" required />
              <Campo etiqueta={t('comun.interesMensual')} opcional name="tasa_interes" inputMode="decimal" sufijo="%"
                value={valores.tasa_interes} onChange={cambiar} error={errores.tasa_interes} autoComplete="off" />
            </div>
            <Campo etiqueta={t('comun.fechaPrestamo')} name="fecha_inicio" type="date" value={valores.fecha_inicio} onChange={cambiar}
              error={errores.fecha_inicio} required />
            <CamposPlan valores={valores} cambiar={cambiar} errores={errores} />
            <SimulacionPlan valores={valores} avisarVencidas />
            <CamposCodeudor valores={valores} cambiar={cambiar} errores={errores} candidatos={candidatos} cargando={registrados.cargando} />
          </>
        ) : (
          <>
            {cambio.cargando && <Esqueleto filas={1} alto={72} />}
            {cambio.error && <ErrorCarga error={cambio.error} onReintentar={cambio.recargar} />}
            {cambio.datos && (
              <dl className="capital-pendiente">
                <div>
                  <dt className="resumen-etiqueta">{t('plan.capitalPendiente')}</dt>
                  <dd className="resumen-cifra monto">{pesos(capital)}</dd>
                </div>
                {interesVencido > 0 && (
                  <div>
                    <dt className="resumen-etiqueta">{t('plan.interesVencido')}</dt>
                    <dd className="resumen-cifra monto">{pesos(interesVencido)}</dd>
                  </div>
                )}
              </dl>
            )}
            {interesVencido > 0 && <p className="texto-debil">{t('plan.interesVencidoAyuda')}</p>}
            <p className="texto-debil">{t('plan.cambiarExplica')}</p>
            <div className="fila-campos">
              <Campo etiqueta={t('plan.inicioNuevo')} name="fecha_inicio" type="date" value={valores.fecha_inicio} min={p.fecha_inicio}
                onChange={cambiar} error={errores.fecha_inicio} ayuda={t('plan.inicioNuevoAyuda')} required />
              <Campo etiqueta={t('comun.interesMensual')} opcional name="tasa_interes" inputMode="decimal" sufijo="%"
                value={valores.tasa_interes} onChange={cambiar} error={errores.tasa_interes} autoComplete="off" />
            </div>
            <CamposPlan valores={valores} cambiar={cambiar} errores={errores} soloCuotas />
            {cambio.datos && <SimulacionPlan valores={valoresSimulacion} avisarVencidas />}
          </>
        )}
      </div>
    </Dialogo>
  );
}

export default DialogoPlan;

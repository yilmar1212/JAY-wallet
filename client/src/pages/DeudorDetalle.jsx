import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icono from '../components/Icono';
import { Encabezado, Estado, ErrorCarga, Esqueleto, AvisoExito, Campo, Dialogo, Mensaje } from '../components/Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import { CamposPlan, SimulacionPlan, CuotasPrestamo, AvisarDeudor } from '../components/Cuotas';
import { CamposCodeudor } from '../components/Codeudor';
import { DialogoPlan } from '../components/CambiarPlan';
import {
  pesos, fechaMedia, iniciales, estadoPrestamo, aNumero, hoyISO, enfocarPrimerError, telefonoInternacional,
} from '../utils/formato';
import { PLAN_VACIO, erroresPlan, datosPlan, mensajeSaldo, sePuedeEditar } from '../utils/plan';
import { CODEUDOR_VACIO, erroresCodeudor, datosCodeudor } from '../utils/codeudor';
import { localeActual, useT } from '../i18n';

// Pantalla 4 · Info deudor
function DeudorDetalle() {
  const { id } = useParams();
  const location = useLocation();
  const { datos, cargando, error, recargar } = useDatos(`/api/deudores/${id}`);
  const [aviso, setAviso] = useState(location.state?.aviso || '');
  const [dialogo, setDialogo] = useState(null); // 'abono' | 'prestamo' | 'eliminar' | null
  const [planDe, setPlanDe] = useState(null); // préstamo al que se le cambia el plan (o se edita)
  const t = useT();

  // Mientras carga, o si hay un error, se muestra el encabezado con el estado correspondiente
  if (cargando) return (<><Encabezado titulo={t('det.titulo')} volver="/deudores" /><div className="contenido"><Esqueleto filas={3} alto={120} /></div></>);
  if (error) return (<><Encabezado titulo={t('det.titulo')} volver="/deudores" /><div className="contenido"><ErrorCarga error={error} onReintentar={recargar} /></div></>);

  const { deudor: d, prestamos } = datos;
  // Solo se puede abonar a préstamos activos
  const activos = prestamos.filter((p) => p.estado === 'activo');
  // Con préstamos registrados no se puede eliminar (el backend también lo impide)
  const puedeEliminar = prestamos.length === 0;

  // Al guardar un abono o un préstamo: cierra el diálogo, muestra el aviso y recarga sin parpadeo
  const alTerminar = (mensaje) => {
    setDialogo(null);
    setPlanDe(null);
    setAviso(mensaje);
    recargar({ silencioso: true });
  };

  return (
    <>
      <Encabezado titulo={t('det.titulo')} volver="/deudores" />

      <div className="contenido detalle">
        <p className="sr-only" role="status">{aviso}</p>
        <AvisoExito texto={aviso} onCerrar={() => setAviso('')} />

        {/* Datos de contacto del deudor y acciones */}
        <section className="tarjeta-caja perfil" aria-labelledby="nombre-deudor">
          <div className="perfil-cabecera">
            <span className="avatar grande" aria-hidden="true">{iniciales(d.nombre)}</span>
            <div>
              <h2 id="nombre-deudor" className="perfil-nombre">{d.nombre}</h2>
              <Estado estado={d.estado} />
            </div>
          </div>

          <ul className="contactos">
            <Contacto icono="telefono" etiqueta={t('det.telefono')} valor={d.telefono} href={d.telefono && `tel:${d.telefono.replace(/\s/g, '')}`} />
            <Contacto icono="correo" etiqueta={t('det.correo')} valor={d.correo} href={d.correo && `mailto:${d.correo}`} />
            <Contacto icono="ubicacion" etiqueta={t('det.direccion')} valor={d.direccion} />
            <Contacto icono="documento" etiqueta={t('det.documento')} valor={d.documento} />
          </ul>

          {/* Avisarle por WhatsApp o SMS lo que debe (mensaje ya escrito) */}
          {Number(d.saldo_pendiente) > 0 && (telefonoInternacional(d.telefono)
            ? <AvisarDeudor telefono={d.telefono} mensaje={mensajeSaldo(t, d)} />
            : <p className="texto-debil avisar-sin-telefono">{t('avisar.sinTelefono')}</p>)}

          {/* Si tiene préstamos activos el botón principal es Abonar; si no, Nuevo préstamo */}
          <div className="acciones-perfil">
            <Link to={`/deudores/${d.id}/editar`} className="btn btn-secundario">
              <Icono nombre="editar" /> {t('det.editar')}
            </Link>
            {activos.length > 0 ? (
              <button type="button" className="btn btn-primario" onClick={() => setDialogo('abono')}>
                <Icono nombre="dinero" /> {t('det.abonar')}
              </button>
            ) : (
              <button type="button" className="btn btn-primario" onClick={() => setDialogo('prestamo')}>
                <Icono nombre="mas" /> {t('det.nuevoPrestamo')}
              </button>
            )}
            <button type="button" className="btn btn-peligro" onClick={() => setDialogo('eliminar')}
              disabled={!puedeEliminar} aria-describedby={puedeEliminar ? undefined : 'ayuda-eliminar'}>
              <Icono nombre="basura" /> {t('comun.eliminar')}
            </button>
            {!puedeEliminar && <p id="ayuda-eliminar" className="campo-ayuda ayuda-eliminar">{t('det.noEliminar')}</p>}
          </div>
        </section>

        {/* Préstamos del deudor */}
        <section className="prestamos" aria-labelledby="titulo-prestamos">
          <div className="seccion-titulo">
            <h2 id="titulo-prestamos">{prestamos.length === 1 ? t('det.prestamo') : t('det.prestamos')}</h2>
            {activos.length > 0 && (
              <button type="button" className="btn btn-secundario" onClick={() => setDialogo('prestamo')}>
                <Icono nombre="mas" /> {t('det.nuevoPrestamo')}
              </button>
            )}
          </div>
          {prestamos.length === 0 && (
            <Mensaje icono="dinero" titulo={t('det.sinPrestamos')}>
              <p>{t('det.sinPrestamosDesc', { nombre: d.nombre })}</p>
            </Mensaje>
          )}
          <div className="lista-prestamos">
            {prestamos.map((p) => <TarjetaPrestamo key={p.id} prestamo={p} deudor={d} onCambiarPlan={() => setPlanDe(p)} />)}
          </div>
        </section>
      </div>

      {/* Diálogos para registrar un abono o un préstamo */}
      {dialogo === 'abono' && <DialogoAbono prestamos={activos} onCerrar={() => setDialogo(null)} onListo={alTerminar} />}
      {dialogo === 'prestamo' && <DialogoPrestamo deudorId={d.id} onCerrar={() => setDialogo(null)} onListo={alTerminar} />}
      {dialogo === 'eliminar' && <DialogoEliminar deudor={d} onCerrar={() => setDialogo(null)} />}
      {planDe && <DialogoPlan prestamo={planDe} deudorId={d.id} onCerrar={() => setPlanDe(null)} onListo={alTerminar} />}
    </>
  );
}

// Confirmación para eliminar al deudor (diálogo de la app, no window.confirm).
// Si el servidor no lo permite (409, por ejemplo porque es codeudor de un préstamo activo), el motivo se muestra aquí.
function DialogoEliminar({ deudor, onCerrar }) {
  const api = useApi();
  const navigate = useNavigate();
  const t = useT();
  const [error, setError] = useState('');
  const [eliminando, setEliminando] = useState(false);

  const eliminar = async (e) => {
    e.preventDefault();
    setEliminando(true);
    setError('');
    try {
      await api(`/api/deudores/${deudor.id}`, { method: 'DELETE' });
      navigate('/deudores', { state: { aviso: t('det.eliminado', { nombre: deudor.nombre }) } });
    } catch (err) {
      if (!err.silencioso) setError(err.message);
      setEliminando(false);
    }
  };

  return (
    <Dialogo
      titulo={t('det.eliminarTitulo', { nombre: deudor.nombre })}
      onCerrar={onCerrar}
      onSubmit={eliminar}
      pie={<>
        <button type="button" className="btn btn-secundario" onClick={onCerrar}>{t('comun.cancelar')}</button>
        {!error && (
          <button type="submit" className="btn btn-peligro" disabled={eliminando}>
            <Icono nombre="basura" /> {eliminando ? t('det.eliminando') : t('comun.siEliminar')}
          </button>
        )}
      </>}
    >
      {error
        ? <p className="error-general" role="alert"><Icono nombre="alerta" /> {error}</p>
        : <p>{t('det.eliminarTexto')}</p>}
    </Dialogo>
  );
}

// Una fila de contacto; si no hay dato no se muestra. Teléfono y correo son enlaces (llamar / escribir).
function Contacto({ icono, etiqueta, valor, href }) {
  if (!valor) return null;
  return (
    <li className="contacto">
      <span className="contacto-icono" aria-hidden="true"><Icono nombre={icono} /></span>
      <span>
        <span className="contacto-etiqueta">{etiqueta}</span>
        {href ? <a href={href}>{valor}</a> : <span>{valor}</span>}
      </span>
    </li>
  );
}

// Tarjeta con los datos de un préstamo, su plan de cuotas, la ganancia, la barra de progreso y sus abonos
function TarjetaPrestamo({ prestamo: p, deudor, onCambiarPlan }) {
  const monto = Number(p.monto);
  const abonado = Number(p.total_abonado);
  // Con cuotas, lo que hay que pagar incluye los intereses: el avance se mide contra ese total
  const totalPagar = Number(p.total_a_pagar ?? monto);
  const pagado = totalPagar - Number(p.saldo_pendiente);
  const porcentaje = totalPagar ? Math.round((pagado / totalPagar) * 100) : 0;
  const [verCuotas, setVerCuotas] = useState(false);
  const t = useT();
  const numeroCuotas = Number(p.numero_cuotas ?? 1);
  return (
    <article className="tarjeta-prestamo" aria-label={t('det.tarjeta', { monto: pesos(monto), fecha: fechaMedia(p.fecha_inicio) })}>
      <div className="prestamo-cabecera">
        <h3 className="monto">{pesos(monto)}</h3>
        <Estado estado={estadoPrestamo(p)} />
      </div>
      <dl className="datos-prestamo">
        <div><dt>{t('det.interes')}</dt><dd>{t('comun.porcentajeMensual', { n: Number(p.tasa_interes).toLocaleString(localeActual()) })}</dd></div>
        <div><dt>{t('comun.fecha')}</dt><dd>{fechaMedia(p.fecha_inicio)}</dd></div>
        <div><dt>{t('comun.vence')}</dt><dd>{fechaMedia(p.fecha_vencimiento)}</dd></div>
        {p.tipo_cuota && (
          <div><dt>{t('plan.plan')}</dt><dd>{t(numeroCuotas === 1 ? 'plan.unaCuota' : 'plan.nCuotas', { n: numeroCuotas, frecuencia: t(`plan.frecPlural.${p.frecuencia}`) })} · {t(`plan.tipo.${p.tipo_cuota}`)}</dd></div>
        )}
        {p.estado === 'activo' && p.proximo_vencimiento && (
          <div><dt>{t('plan.proximaCuota')}</dt><dd>{fechaMedia(p.proximo_vencimiento)}</dd></div>
        )}
        <div><dt>{t('det.codeudor')}</dt><dd>{p.codeudor_nombre || t('det.sinCodeudor')}</dd></div>
        <div><dt>{t('plan.totalPagar')}</dt><dd>{pesos(totalPagar)}</dd></div>
        <div><dt>{t('plan.gananciaEsperada')}</dt><dd>{pesos(p.ganancia_esperada)}</dd></div>
        <div><dt>{t('plan.gananciaCobrada')}</dt><dd>{pesos(p.ganancia_cobrada)}</dd></div>
        <div><dt>{t('det.abonado')}</dt><dd>{pesos(abonado)}</dd></div>
        <div className="saldo"><dt>{t('det.saldo')}</dt><dd>{pesos(p.saldo_pendiente)}</dd></div>
      </dl>
      <div className="progreso">
        <span className="progreso-texto">{t('det.pagadoPct', { n: porcentaje })}</span>
        <div className="progreso-barra" role="progressbar" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label={t('det.pctPagado')}>
          <span style={{ width: `${Math.min(porcentaje, 100)}%` }} />
        </div>
      </div>
      {/* Préstamo activo: cambiar el plan de pago (con abonos) o corregir todos sus datos (sin abonos) */}
      {p.estado === 'activo' && (
        <button type="button" className="btn btn-secundario btn-plan" onClick={onCambiarPlan}>
          <Icono nombre="editar" /> {sePuedeEditar(p) ? t('plan.editarPrestamo') : t('plan.cambiar')}
        </button>
      )}
      {/* Tabla de amortización: se pide al backend solo cuando se abre.
          La key la vuelve a pedir tras un abono o un cambio de plan. */}
      <details className="abonos" onToggle={(e) => setVerCuotas(e.currentTarget.open)}>
        <summary>{t('plan.verAmortizacion')}</summary>
        {verCuotas && (
          <CuotasPrestamo
            key={[p.saldo_pendiente, p.total_a_pagar, p.numero_cuotas, p.frecuencia, p.tipo_cuota, p.fecha_vencimiento, p.monto].join('|')}
            prestamoId={p.id} deudor={deudor} />
        )}
      </details>
      {/* Los abonos se despliegan al tocar (details/summary funciona con teclado y lector de pantalla) */}
      {p.abonos.length > 0 && (
        <details className="abonos">
          <summary>{p.abonos.length === 1 ? t('det.verAbono') : t('det.verAbonos', { n: p.abonos.length })}</summary>
          <ul>
            {p.abonos.map((a) => (
              <li key={a.id}>
                <span>{fechaMedia(a.fecha)}{a.nota ? ` · ${a.nota}` : ''}</span>
                <span className="monto positivo">+ {pesos(a.monto)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

// Registrar un abono (si hay varios préstamos activos, se elige a cuál)
function DialogoAbono({ prestamos, onCerrar, onListo }) {
  const api = useApi();
  const cuerpoRef = useRef(null);
  const [valores, setValores] = useState({ prestamo: String(prestamos[0].id), monto: '', fecha: hoyISO(), nota: '' });
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);
  // Préstamo al que se abona y su saldo (para validar la regla de negocio 1 antes de enviar)
  const elegido = prestamos.find((p) => String(p.id) === valores.prestamo);
  const saldo = Number(elegido.saldo_pendiente);
  const t = useT();

  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  // Valida el monto (mayor que 0 y no mayor que el saldo) y la fecha, y envía el abono. El backend vuelve a validar.
  const guardar = async (e) => {
    e.preventDefault();
    const monto = aNumero(valores.monto);
    const er = {};
    if (!(monto > 0)) er.monto = t('ab.errMonto');
    else if (monto > saldo) er.monto = t('ab.errMayor', { saldo: pesos(saldo) });
    if (!valores.fecha) er.fecha = t('ab.errFecha');
    setErrores(er);
    if (enfocarPrimerError(cuerpoRef.current?.closest('form'), er)) return;

    setGuardando(true);
    setErrorGeneral('');
    try {
      const r = await api(`/api/prestamos/${elegido.id}/abonos`, { method: 'POST', body: { monto, fecha: valores.fecha, nota: valores.nota } });
      onListo(r.prestamo_pagado ? t('ab.pagado') : t('ab.registrado'));
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
      setGuardando(false);
    }
  };

  return (
    <Dialogo
      titulo={t('ab.titulo')}
      onCerrar={onCerrar}
      onSubmit={guardar}
      pie={<>
        <button type="button" className="btn btn-secundario" onClick={onCerrar}>{t('comun.cancelar')}</button>
        <button type="submit" className="btn btn-primario" disabled={guardando}>{guardando ? t('comun.guardando') : t('ab.guardar')}</button>
      </>}
    >
      <div ref={cuerpoRef} className="formulario">
        {errorGeneral && <p className="error-general" role="alert"><Icono nombre="alerta" /> {errorGeneral}</p>}
        {prestamos.length > 1 && (
          <Campo as="select" etiqueta={t('det.prestamo')} name="prestamo" value={valores.prestamo} onChange={cambiar}>
            {prestamos.map((p) => (
              <option key={p.id} value={p.id}>{t('ab.opcion', { monto: pesos(p.monto), fecha: fechaMedia(p.fecha_vencimiento) })}</option>
            ))}
          </Campo>
        )}
        <p className="saldo-dialogo">{t('ab.saldo')} <strong className="monto">{pesos(saldo)}</strong></p>
        <p className="texto-debil">{t('ab.reparto')}</p>
        <Campo etiqueta={t('ab.monto')} name="monto" inputMode="numeric" prefijo="$" value={valores.monto}
          onChange={cambiar} error={errores.monto} autoComplete="off" autoFocus required />
        {/* Atajo: llena el monto con el saldo completo */}
        <button type="button" className="btn-texto" onClick={() => setValores((v) => ({ ...v, monto: String(saldo) }))}>
          {t('ab.completo')}
        </button>
        <Campo etiqueta={t('comun.fecha')} name="fecha" type="date" value={valores.fecha} max={hoyISO()} onChange={cambiar} error={errores.fecha} required />
        <Campo etiqueta={t('ab.nota')} opcional name="nota" value={valores.nota} onChange={cambiar} placeholder={t('ab.notaPh')} autoComplete="off" />
      </div>
    </Dialogo>
  );
}

// Registrar otro préstamo al mismo deudor (con codeudor obligatorio)
function DialogoPrestamo({ deudorId, onCerrar, onListo }) {
  const api = useApi();
  const cuerpoRef = useRef(null);
  const [valores, setValores] = useState({ monto: '', tasa_interes: '', fecha_inicio: hoyISO(), ...PLAN_VACIO, ...CODEUDOR_VACIO });
  // Personas registradas que pueden ser codeudor: todas menos el propio deudor
  const registrados = useDatos('/api/deudores');
  const candidatos = (registrados.datos?.deudores ?? []).filter((x) => x.id !== deudorId);
  const t = useT();
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  // Valida monto, interés, fecha y el plan de pago (con pago único aplica la regla de negocio 2)
  const guardar = async (e) => {
    e.preventDefault();
    const monto = aNumero(valores.monto);
    const tasa = valores.tasa_interes === '' ? 0 : aNumero(valores.tasa_interes);
    if (registrados.cargando) return; // todavía no se sabe a quién se puede elegir como codeudor
    const er = { ...erroresPlan(valores, t), ...erroresCodeudor(valores, candidatos, t) };
    if (!(monto > 0)) er.monto = t('comun.errMonto');
    if (!(tasa >= 0 && tasa <= 100)) er.tasa_interes = t('comun.errTasa');
    if (!valores.fecha_inicio) er.fecha_inicio = t('comun.errFechaInicio');
    setErrores(er);
    if (enfocarPrimerError(cuerpoRef.current?.closest('form'), er)) return;

    setGuardando(true);
    setErrorGeneral('');
    try {
      await api('/api/prestamos', {
        method: 'POST',
        body: {
          deudor_id: deudorId, monto, tasa_interes: tasa, fecha_inicio: valores.fecha_inicio,
          ...datosPlan(valores), ...datosCodeudor(valores, candidatos),
        },
      });
      onListo(t('pr.registrado'));
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
      setGuardando(false);
    }
  };

  return (
    <Dialogo
      titulo={t('det.nuevoPrestamo')}
      onCerrar={onCerrar}
      onSubmit={guardar}
      pie={<>
        <button type="button" className="btn btn-secundario" onClick={onCerrar}>{t('comun.cancelar')}</button>
        <button type="submit" className="btn btn-primario" disabled={guardando}>{guardando ? t('comun.guardando') : t('pr.guardar')}</button>
      </>}
    >
      <div ref={cuerpoRef} className="formulario">
        {errorGeneral && <p className="error-general" role="alert"><Icono nombre="alerta" /> {errorGeneral}</p>}
        <div className="fila-campos">
          <Campo etiqueta={t('comun.monto')} name="monto" inputMode="numeric" prefijo="$" value={valores.monto} onChange={cambiar}
            error={errores.monto} autoComplete="off" autoFocus required />
          <Campo etiqueta={t('comun.interesMensual')} opcional name="tasa_interes" inputMode="decimal" sufijo="%" value={valores.tasa_interes}
            onChange={cambiar} error={errores.tasa_interes} autoComplete="off" />
        </div>
        <Campo etiqueta={t('comun.fechaPrestamo')} name="fecha_inicio" type="date" value={valores.fecha_inicio} onChange={cambiar}
          error={errores.fecha_inicio} required />
        <CamposPlan valores={valores} cambiar={cambiar} errores={errores} />
        <SimulacionPlan valores={valores} />
        <CamposCodeudor valores={valores} cambiar={cambiar} errores={errores} candidatos={candidatos} cargando={registrados.cargando} />
      </div>
    </Dialogo>
  );
}

export default DeudorDetalle;

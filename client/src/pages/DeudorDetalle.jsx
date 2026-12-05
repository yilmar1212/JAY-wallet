import { useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import Icono from '../components/Icono';
import { Encabezado, Estado, ErrorCarga, Esqueleto, AvisoExito, Campo, Dialogo, Mensaje } from '../components/Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import {
  pesos, fechaMedia, iniciales, estadoPrestamo, aNumero, hoyISO, enfocarPrimerError, diaSiguiente,
} from '../utils/formato';
import { localeActual, useT } from '../i18n';

// Pantalla 4 · Info deudor
function DeudorDetalle() {
  const { id } = useParams();
  const location = useLocation();
  const { datos, cargando, error, recargar } = useDatos(`/api/deudores/${id}`);
  const [aviso, setAviso] = useState(location.state?.aviso || '');
  const [dialogo, setDialogo] = useState(null); // 'abono' | 'prestamo' | null
  const t = useT();

  // Mientras carga, o si hay un error, se muestra el encabezado con el estado correspondiente
  if (cargando) return (<><Encabezado titulo={t('det.titulo')} volver="/deudores" /><div className="contenido"><Esqueleto filas={3} alto={120} /></div></>);
  if (error) return (<><Encabezado titulo={t('det.titulo')} volver="/deudores" /><div className="contenido"><ErrorCarga error={error} onReintentar={recargar} /></div></>);

  const { deudor: d, prestamos } = datos;
  // Solo se puede abonar a préstamos activos
  const activos = prestamos.filter((p) => p.estado === 'activo');

  // Al guardar un abono o un préstamo: cierra el diálogo, muestra el aviso y recarga sin parpadeo
  const alTerminar = (mensaje) => {
    setDialogo(null);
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
            {prestamos.map((p) => <TarjetaPrestamo key={p.id} prestamo={p} />)}
          </div>
        </section>
      </div>

      {/* Diálogos para registrar un abono o un préstamo */}
      {dialogo === 'abono' && <DialogoAbono prestamos={activos} onCerrar={() => setDialogo(null)} onListo={alTerminar} />}
      {dialogo === 'prestamo' && <DialogoPrestamo deudorId={d.id} onCerrar={() => setDialogo(null)} onListo={alTerminar} />}
    </>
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

// Tarjeta con los datos de un préstamo, la barra de progreso de pago y sus abonos
function TarjetaPrestamo({ prestamo: p }) {
  const monto = Number(p.monto);
  const abonado = Number(p.total_abonado);
  // Porcentaje pagado, para la barra de progreso
  const porcentaje = monto ? Math.round((abonado / monto) * 100) : 0;
  const t = useT();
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
        <div><dt>{t('det.codeudor')}</dt><dd>{p.codeudor_nombre || t('det.sinCodeudor')}</dd></div>
        <div><dt>{t('det.abonado')}</dt><dd>{pesos(abonado)}</dd></div>
        <div className="saldo"><dt>{t('det.saldo')}</dt><dd>{pesos(p.saldo_pendiente)}</dd></div>
      </dl>
      <div className="progreso">
        <span className="progreso-texto">{t('det.pagadoPct', { n: porcentaje })}</span>
        <div className="progreso-barra" role="progressbar" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label={t('det.pctPagado')}>
          <span style={{ width: `${Math.min(porcentaje, 100)}%` }} />
        </div>
      </div>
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

// Registrar otro préstamo al mismo deudor
function DialogoPrestamo({ deudorId, onCerrar, onListo }) {
  const api = useApi();
  const cuerpoRef = useRef(null);
  const [valores, setValores] = useState({ monto: '', tasa_interes: '', fecha_inicio: hoyISO(), fecha_vencimiento: '' });
  const t = useT();
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
  };

  // Valida monto, interés y fechas (regla de negocio 2: el vencimiento debe ser posterior al inicio)
  const guardar = async (e) => {
    e.preventDefault();
    const monto = aNumero(valores.monto);
    const tasa = valores.tasa_interes === '' ? 0 : aNumero(valores.tasa_interes);
    const er = {};
    if (!(monto > 0)) er.monto = t('comun.errMonto');
    if (!(tasa >= 0 && tasa <= 100)) er.tasa_interes = t('comun.errTasa');
    if (!valores.fecha_inicio) er.fecha_inicio = t('comun.errFechaInicio');
    if (!valores.fecha_vencimiento) er.fecha_vencimiento = t('comun.errVence');
    else if (valores.fecha_vencimiento <= valores.fecha_inicio) er.fecha_vencimiento = t('comun.errVencePosterior');
    setErrores(er);
    if (enfocarPrimerError(cuerpoRef.current?.closest('form'), er)) return;

    setGuardando(true);
    setErrorGeneral('');
    try {
      await api('/api/prestamos', {
        method: 'POST',
        body: { deudor_id: deudorId, monto, tasa_interes: tasa, fecha_inicio: valores.fecha_inicio, fecha_vencimiento: valores.fecha_vencimiento },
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
        <div className="fila-campos">
          <Campo etiqueta={t('comun.fechaPrestamo')} name="fecha_inicio" type="date" value={valores.fecha_inicio} onChange={cambiar}
            error={errores.fecha_inicio} required />
          <Campo etiqueta={t('comun.vence')} name="fecha_vencimiento" type="date" min={valores.fecha_inicio ? diaSiguiente(valores.fecha_inicio) : undefined} value={valores.fecha_vencimiento}
            onChange={cambiar} error={errores.fecha_vencimiento} required />
        </div>
      </div>
    </Dialogo>
  );
}

export default DeudorDetalle;

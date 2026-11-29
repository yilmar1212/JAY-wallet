import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icono from '../components/Icono';
import { Encabezado, Campo, Dialogo, ErrorCarga, Esqueleto } from '../components/Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import { aNumero, hoyISO, enfocarPrimerError, diaSiguiente } from '../utils/formato';
import { useT } from '../i18n';

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Valores iniciales del formulario
const VACIO = {
  nombre: '', documento: '', telefono: '', correo: '', direccion: '',
  monto: '', tasa_interes: '', fecha_inicio: hoyISO(), fecha_vencimiento: '', codeudor_id: '',
};

// Pantalla 5 · Crear deudor (también sirve para editar sus datos personales)
function DeudorForm() {
  const { id } = useParams();
  const edicion = Boolean(id);
  const api = useApi();
  const navigate = useNavigate();
  const formRef = useRef(null);
  const t = useT();

  // Para crear: lista de deudores (para elegir codeudor). Para editar: el deudor.
  const { datos, cargando, error, recargar } = useDatos(edicion ? `/api/deudores/${id}` : '/api/deudores');

  const [valores, setValores] = useState(VACIO);
  const [conPrestamo, setConPrestamo] = useState(true);
  const [errores, setErrores] = useState({});
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);

  // Al editar, llenamos el formulario cuando llegan los datos
  const [cargadoId, setCargadoId] = useState(null);
  if (edicion && datos?.deudor && cargadoId !== datos.deudor.id) {
    const d = datos.deudor;
    setCargadoId(d.id);
    setValores({ ...VACIO, nombre: d.nombre, documento: d.documento || '', telefono: d.telefono || '', correo: d.correo || '', direccion: d.direccion || '' });
  }

  const cambiar = (e) => {
    const { name, value } = e.target;
    setValores((v) => ({ ...v, [name]: value }));
    if (errores[name]) setErrores((er) => ({ ...er, [name]: '' }));
  };

  // Validación en el navegador; devuelve un objeto { campo: mensaje } con los errores
  const validar = () => {
    const er = {};
    if (!valores.nombre.trim()) er.nombre = t('form.errNombre');
    if (valores.telefono.trim() && !/^[\d\s+()-]{7,}$/.test(valores.telefono.trim())) {
      er.telefono = t('form.errTelefono');
    }
    if (valores.correo.trim() && !CORREO.test(valores.correo.trim())) er.correo = t('form.errCorreo');
    if (!edicion && conPrestamo) {
      const monto = aNumero(valores.monto);
      if (!(monto > 0)) er.monto = t('comun.errMonto');
      const tasa = valores.tasa_interes === '' ? 0 : aNumero(valores.tasa_interes);
      if (!(tasa >= 0 && tasa <= 100)) er.tasa_interes = t('comun.errTasa');
      if (!valores.fecha_inicio) er.fecha_inicio = t('comun.errFechaInicio');
      if (!valores.fecha_vencimiento) er.fecha_vencimiento = t('comun.errVence');
      else if (valores.fecha_inicio && valores.fecha_vencimiento <= valores.fecha_inicio) {
        er.fecha_vencimiento = t('comun.errVencePosterior');
      }
    }
    return er;
  };

  // Guardar: al editar actualiza los datos (PUT); al crear envía el deudor y, si se marcó, su préstamo (POST)
  const guardar = async (e) => {
    e.preventDefault();
    setErrorGeneral('');
    const er = validar();
    setErrores(er);
    if (enfocarPrimerError(formRef.current, er)) return;

    const personales = {
      nombre: valores.nombre, documento: valores.documento, telefono: valores.telefono,
      correo: valores.correo, direccion: valores.direccion,
    };
    setGuardando(true);
    try {
      if (edicion) {
        await api(`/api/deudores/${id}`, { method: 'PUT', body: personales });
        navigate(`/deudores/${id}`, { state: { aviso: t('form.actualizado') } });
      } else {
        const body = { ...personales };
        if (conPrestamo) {
          body.prestamo = {
            monto: aNumero(valores.monto),
            tasa_interes: valores.tasa_interes === '' ? 0 : aNumero(valores.tasa_interes),
            fecha_inicio: valores.fecha_inicio,
            fecha_vencimiento: valores.fecha_vencimiento,
            codeudor_id: valores.codeudor_id || null,
          };
        }
        const r = await api('/api/deudores', { method: 'POST', body });
        navigate(`/deudores/${r.deudor.id}`, { state: { aviso: t('form.guardado', { nombre: r.deudor.nombre }) } });
      }
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
    } finally {
      setGuardando(false);
    }
  };

  // Elimina el deudor (el backend lo impide si tiene préstamos)
  const eliminar = async () => {
    try {
      await api(`/api/deudores/${id}`, { method: 'DELETE' });
      navigate('/deudores', { state: { aviso: t('form.eliminado') } });
    } catch (err) {
      setConfirmarEliminar(false);
      if (!err.silencioso) setErrorGeneral(err.message);
    }
  };

  // Si hay un error general, lo enfocamos para que se lea de inmediato
  const errorRef = useRef(null);
  useEffect(() => { if (errorGeneral) errorRef.current?.focus(); }, [errorGeneral]);

  const titulo = edicion ? t('form.editar') : t('nav.crearDeudor');
  const volver = edicion ? `/deudores/${id}` : '/deudores';

  if (cargando) return (<><Encabezado titulo={titulo} volver={volver} /><div className="contenido"><Esqueleto filas={4} alto={60} /></div></>);
  if (error) return (<><Encabezado titulo={titulo} volver={volver} /><div className="contenido"><ErrorCarga error={error} onReintentar={recargar} /></div></>);

  // Para elegir codeudor se usan los demás deudores ya registrados
  const posiblesCodeudores = edicion ? [] : datos.deudores;

  return (
    <>
      <Encabezado titulo={titulo} volver={volver} />
      <div className="contenido estrecho">
        <form ref={formRef} className="formulario" onSubmit={guardar} noValidate>
          {errorGeneral && (
            <p className="error-general" role="alert" tabIndex={-1} ref={errorRef}>
              <Icono nombre="alerta" /> {errorGeneral}
            </p>
          )}

          {/* Datos personales */}
          <fieldset className="grupo">
            <legend>{t('form.datos')}</legend>
            <Campo etiqueta={t('form.nombre')} name="nombre" value={valores.nombre} onChange={cambiar} error={errores.nombre}
              placeholder={t('form.nombrePh')} autoComplete="off" required />
            <div className="fila-campos">
              <Campo etiqueta={t('det.telefono')} opcional name="telefono" type="tel" inputMode="tel" value={valores.telefono}
                onChange={cambiar} error={errores.telefono} placeholder="300 000 0000" autoComplete="off" />
              <Campo etiqueta={t('det.documento')} opcional name="documento" inputMode="numeric" value={valores.documento}
                onChange={cambiar} error={errores.documento} autoComplete="off" />
            </div>
            <Campo etiqueta={t('det.direccion')} opcional name="direccion" value={valores.direccion} onChange={cambiar}
              placeholder={t('form.direccionPh')} autoComplete="off" />
            <Campo etiqueta={t('det.correo')} opcional name="correo" type="email" value={valores.correo} onChange={cambiar}
              error={errores.correo} placeholder="correo@ejemplo.com" autoComplete="off" />
          </fieldset>

          {/* Préstamo inicial: solo al crear */}
          {!edicion && (
            <fieldset className="grupo">
              <legend>{t('det.prestamo')}</legend>
              <label className="casilla">
                <input type="checkbox" checked={conPrestamo} onChange={(e) => setConPrestamo(e.target.checked)} />
                {t('form.registrarAhora')}
              </label>
              {conPrestamo && (
                <>
                  <div className="fila-campos">
                    <Campo etiqueta={t('comun.monto')} name="monto" inputMode="numeric" prefijo="$" value={valores.monto}
                      onChange={cambiar} error={errores.monto} placeholder="0" autoComplete="off" required />
                    <Campo etiqueta={t('comun.interesMensual')} opcional name="tasa_interes" inputMode="decimal" sufijo="%"
                      value={valores.tasa_interes} onChange={cambiar} error={errores.tasa_interes} placeholder="0" autoComplete="off" />
                  </div>
                  <div className="fila-campos">
                    <Campo etiqueta={t('comun.fechaPrestamo')} name="fecha_inicio" type="date" value={valores.fecha_inicio}
                      onChange={cambiar} error={errores.fecha_inicio} required />
                    <Campo etiqueta={t('comun.vence')} name="fecha_vencimiento" type="date" value={valores.fecha_vencimiento}
                      min={valores.fecha_inicio ? diaSiguiente(valores.fecha_inicio) : undefined} onChange={cambiar} error={errores.fecha_vencimiento} required />
                  </div>
                  <Campo as="select" etiqueta={t('det.codeudor')} opcional name="codeudor_id" value={valores.codeudor_id} onChange={cambiar}
                    ayuda={posiblesCodeudores.length ? t('form.codeudorAyuda') : t('form.codeudorSin')}
                    disabled={!posiblesCodeudores.length}>
                    <option value="">{t('det.sinCodeudor')}</option>
                    {posiblesCodeudores.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </Campo>
                </>
              )}
            </fieldset>
          )}

          {/* Botones: eliminar (solo al editar), cancelar y guardar */}
          <div className="acciones-form">
            {edicion && (
              <button type="button" className="btn btn-peligro" onClick={() => setConfirmarEliminar(true)}>
                <Icono nombre="basura" /> {t('comun.eliminar')}
              </button>
            )}
            <button type="button" className="btn btn-secundario" onClick={() => navigate(volver)}>{t('comun.cancelar')}</button>
            <button type="submit" className="btn btn-primario" disabled={guardando}>
              {guardando ? t('comun.guardando') : edicion ? t('form.guardarCambios') : t('form.guardarDeudor')}
            </button>
          </div>
        </form>
      </div>

      {/* Confirmación antes de eliminar */}
      {confirmarEliminar && (
        <Dialogo
          titulo={t('form.confirmarTitulo')}
          onCerrar={() => setConfirmarEliminar(false)}
          onSubmit={(e) => { e.preventDefault(); eliminar(); }}
          pie={<>
            <button type="button" className="btn btn-secundario" onClick={() => setConfirmarEliminar(false)}>{t('comun.cancelar')}</button>
            <button type="submit" className="btn btn-peligro">{t('comun.siEliminar')}</button>
          </>}
        >
          <p>{t('form.confirmarA')} <strong>{valores.nombre}</strong>. {t('form.confirmarB')}</p>
          <p>{t('form.confirmar2')}</p>
        </Dialogo>
      )}
    </>
  );
}

export default DeudorForm;

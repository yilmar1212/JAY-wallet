import { useRef, useState } from 'react';
import Icono from '../components/Icono';
import { Encabezado, Campo, AvisoExito, Esqueleto, ErrorCarga, Dialogo } from '../components/Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import { pesos, aNumero, hoyISO, fechaMedia, enfocarPrimerError, calcularCuota } from '../utils/formato';
import { localeActual, traducir, useT } from '../i18n';

// En la base se guarda el nombre en español (value); en pantalla se muestra traducido
const ENTIDADES = ['banco', 'cooperativa', 'fintech', 'fondo', 'familiar', 'propios']
  .map((clave) => ({ clave, valor: traducir(`prov.ent.${clave}`, {}, 'es') }));
const claveEntidad = (valor) => ENTIDADES.find((e) => e.valor === valor)?.clave;
// Plazos que se pueden elegir, en meses
const PLAZOS = [1, 3, 6, 12, 18, 24, 36, 48, 60];

// Pantalla 8 · Proveedor: simula un préstamo con una entidad y, si quieres, lo guarda como fuente de capital
function Proveedor() {
  const api = useApi();
  const formRef = useRef(null);
  const t = useT();
  // Nombre de la entidad en el idioma actual (si es una de la lista)
  const nombreEntidad = (valor) => (claveEntidad(valor) ? t(`prov.ent.${claveEntidad(valor)}`) : valor);
  const lista = useDatos('/api/proveedores');
  const [valores, setValores] = useState({ entidad: '', monto: '', tasa_interes: '2', plazo_meses: '12', fecha_inicio: hoyISO() });
  const [errores, setErrores] = useState({});
  const [resultado, setResultado] = useState(null);
  const [aviso, setAviso] = useState('');
  const [errorGeneral, setErrorGeneral] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [aEliminar, setAEliminar] = useState(null);

  // Actualiza el campo y borra su error
  const cambiar = (e) => {
    setValores((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrores((er) => ({ ...er, [e.target.name]: '' }));
    setResultado(null); // si cambian los datos, el cálculo anterior ya no aplica
  };

  // Validación de la simulación
  const validar = () => {
    const er = {};
    if (!valores.entidad) er.entidad = t('prov.errEntidad');
    if (!(aNumero(valores.monto) > 0)) er.monto = t('prov.errMonto');
    const tasa = aNumero(valores.tasa_interes);
    if (!(tasa >= 0 && tasa <= 100)) er.tasa_interes = t('comun.errTasa');
    if (!valores.fecha_inicio) er.fecha_inicio = t('prov.errFecha');
    return er;
  };

  // Calcula la cuota con el sistema francés (cuota fija), sin guardar nada
  const calcular = (e) => {
    e.preventDefault();
    const er = validar();
    setErrores(er);
    if (enfocarPrimerError(formRef.current, er)) return;
    setResultado({
      ...calcularCuota(aNumero(valores.monto), aNumero(valores.tasa_interes), Number(valores.plazo_meses)),
      meses: Number(valores.plazo_meses),
    });
  };

  // 'Lo tomé': guarda la simulación como fuente de capital (POST /api/proveedores)
  const guardar = async () => {
    setGuardando(true);
    setErrorGeneral('');
    try {
      await api('/api/proveedores', {
        method: 'POST',
        body: {
          entidad: valores.entidad, monto: aNumero(valores.monto), tasa_interes: aNumero(valores.tasa_interes),
          plazo_meses: Number(valores.plazo_meses), fecha_inicio: valores.fecha_inicio,
        },
      });
      setAviso(t('prov.guardado', { monto: pesos(aNumero(valores.monto)), entidad: nombreEntidad(valores.entidad) }));
      setResultado(null);
      setValores((v) => ({ ...v, entidad: '', monto: '' }));
      lista.recargar({ silencioso: true });
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
    } finally {
      setGuardando(false);
    }
  };

  // Elimina la fuente de capital elegida, después de confirmar
  const eliminar = async () => {
    try {
      await api(`/api/proveedores/${aEliminar.id}`, { method: 'DELETE' });
      setAviso(t('prov.eliminado', { entidad: nombreEntidad(aEliminar.entidad) }));
      lista.recargar({ silencioso: true });
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
    } finally {
      setAEliminar(null);
    }
  };

  // Lista de fuentes y capital total
  const proveedores = lista.datos?.proveedores ?? [];
  const capital = proveedores.reduce((s, p) => s + Number(p.monto), 0);

  return (
    <>
      <Encabezado titulo={t('nav.proveedor')} volver="/" />
      <div className="contenido estrecho">
        <p className="sr-only" role="status">{aviso}</p>
        <AvisoExito texto={aviso} onCerrar={() => setAviso('')} />
        <p>{t('prov.intro')}</p>

        {/* Formulario de simulación */}
        <form ref={formRef} className="formulario" onSubmit={calcular} noValidate>
          <Campo as="select" etiqueta={t('prov.entidad')} name="entidad" value={valores.entidad} onChange={cambiar} error={errores.entidad} required>
            <option value="">{t('prov.selecciona')}</option>
            {ENTIDADES.map((e) => <option key={e.clave} value={e.valor}>{t(`prov.ent.${e.clave}`)}</option>)}
          </Campo>
          <Campo etiqueta={t('comun.monto')} name="monto" inputMode="numeric" prefijo="$" value={valores.monto} onChange={cambiar}
            error={errores.monto} placeholder="1.000.000" autoComplete="off" required />
          <div className="fila-campos">
            <Campo etiqueta={t('comun.interesMensual')} name="tasa_interes" inputMode="decimal" sufijo="%" value={valores.tasa_interes}
              onChange={cambiar} error={errores.tasa_interes} autoComplete="off" required />
            <Campo as="select" etiqueta={t('prov.plazo')} name="plazo_meses" value={valores.plazo_meses} onChange={cambiar}>
              {PLAZOS.map((p) => <option key={p} value={p}>{p === 1 ? t('prov.mes') : t('prov.meses', { n: p })}</option>)}
            </Campo>
          </div>
          <Campo etiqueta={t('prov.fechaInicio')} name="fecha_inicio" type="date" value={valores.fecha_inicio} onChange={cambiar}
            error={errores.fecha_inicio} required />
          <button type="submit" className="btn btn-primario btn-ancho">{t('prov.calcular')}</button>
        </form>

        {/* Resultado: aria-live hace que el lector de pantalla lo anuncie al calcular */}
        <div aria-live="polite">
          {resultado && (
            <section className="resultado-cuota" aria-label={t('prov.resultado')}>
              <p className="resumen-etiqueta">{t('prov.cuota')}</p>
              <p className="resumen-cifra">{pesos(resultado.cuota)}</p>
              <p className="resumen-pie">{t(resultado.meses === 1 ? 'prov.total1' : 'prov.totalN', { total: pesos(resultado.total), n: resultado.meses, intereses: pesos(resultado.intereses) })}</p>
            </section>
          )}
        </div>
        {resultado && (
          <>
            {errorGeneral && <p className="error-general" role="alert"><Icono nombre="alerta" /> {errorGeneral}</p>}
            <button type="button" className="btn btn-secundario btn-ancho" onClick={guardar} disabled={guardando}>
              {guardando ? t('comun.guardando') : t('prov.tomar')}
            </button>
          </>
        )}

        {/* Fuentes de capital guardadas */}
        <section aria-labelledby="titulo-capital">
          <div className="seccion-titulo">
            <h2 id="titulo-capital" className="seccion-h">{t('prov.miCapital')}</h2>
            {proveedores.length > 0 && <span className="monto">{pesos(capital)}</span>}
          </div>
          {lista.cargando && <Esqueleto filas={2} alto={60} />}
          {lista.error && <ErrorCarga error={lista.error} onReintentar={lista.recargar} />}
          {lista.datos && proveedores.length === 0 && <p className="texto-debil">{t('prov.sinCapital')}</p>}
          {proveedores.length > 0 && (
            <ul className="lista-proveedores">
              {proveedores.map((p) => (
                <li key={p.id} className="fila-proveedor">
                  <span className="acceso-icono" aria-hidden="true"><Icono nombre="proveedor" /></span>
                  <span className="fila-datos">
                    <span className="fila-nombre">{nombreEntidad(p.entidad)}</span>
                    <span className="fila-detalle">
                      {t('prov.detalle', { tasa: Number(p.tasa_interes).toLocaleString(localeActual()), plazo: p.plazo_meses, fecha: fechaMedia(p.fecha_fin) })}
                    </span>
                  </span>
                  <span className="monto">{pesos(p.monto)}</span>
                  <button type="button" className="icono-btn" onClick={() => setAEliminar(p)}>
                    <Icono nombre="basura" /><span className="sr-only">{t('prov.eliminarSr', { entidad: nombreEntidad(p.entidad), monto: pesos(p.monto) })}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {aEliminar && (
        <Dialogo
          titulo={t('prov.confirmarTitulo')}
          onCerrar={() => setAEliminar(null)}
          onSubmit={(e) => { e.preventDefault(); eliminar(); }}
          pie={<>
            <button type="button" className="btn btn-secundario" onClick={() => setAEliminar(null)}>{t('comun.cancelar')}</button>
            <button type="submit" className="btn btn-peligro">{t('comun.siEliminar')}</button>
          </>}
        >
          <p>{t('prov.confirmar', { entidad: nombreEntidad(aEliminar.entidad), monto: pesos(aEliminar.monto) })}</p>
        </Dialogo>
      )}
    </>
  );
}

export default Proveedor;

import { useId } from 'react';
import { Campo, Esqueleto } from './Comunes';
import { modoCodeudor, codeudorElegido, codeudorIncompleto } from '../utils/codeudor';
import { useT } from '../i18n';

// Sección "Codeudor" del préstamo (obligatoria): elegir una persona registrada o registrar una nueva.
// candidatos = deudores registrados que pueden ser codeudor (sin el deudor del préstamo).
export function CamposCodeudor({ valores, cambiar, errores, candidatos, cargando = false }) {
  const t = useT();
  const idBase = useId();
  const modo = modoCodeudor(valores, candidatos);
  const elegido = codeudorElegido(valores, candidatos);
  // El aviso aparece apenas se elige un codeudor sin teléfono o dirección (y el guardado lo vuelve a frenar)
  const errorElegido = errores.codeudor_id || (elegido && codeudorIncompleto(elegido) ? t('cod.errSinDatos') : '');
  const elegirModo = (valor) => cambiar({ target: { name: 'codeudor_modo', value: valor } });

  return (
    <fieldset className="grupo-codeudor">
      <legend>{t('cod.titulo')}</legend>
      <p className="campo-ayuda">{t('cod.desc')}</p>

      {cargando ? <Esqueleto filas={1} alto={56} /> : (
        <>
          <div className="opciones-forma-lista">
            {['existente', 'nuevo'].map((m) => {
              const deshabilitada = m === 'existente' && candidatos.length === 0;
              return (
                <label key={m} className={`opcion-forma ${deshabilitada ? 'deshabilitada' : ''}`}>
                  <input type="radio" name="codeudor_modo" value={m} checked={modo === m} onChange={cambiar}
                    disabled={deshabilitada} aria-describedby={`${idBase}-${m}`} />
                  <span>
                    <span className="opcion-titulo">{t(`cod.modo.${m}`)}</span>
                    <span id={`${idBase}-${m}`} className="opcion-desc">
                      {deshabilitada ? t('cod.sinRegistrados') : t(`cod.modo.${m}Desc`)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>

          {modo === 'existente' ? (
            <>
              <Campo as="select" etiqueta={t('cod.elegir')} name="codeudor_id" value={valores.codeudor_id} onChange={cambiar}
                error={errorElegido} required>
                <option value="">{t('cod.selecciona')}</option>
                {candidatos.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}{codeudorIncompleto(c) ? t('cod.incompleto') : ''}</option>
                ))}
              </Campo>
              {elegido && codeudorIncompleto(elegido) && (
                <button type="button" className="btn-texto" onClick={() => elegirModo('nuevo')}>{t('cod.registrarNuevo')}</button>
              )}
            </>
          ) : (
            <>
              <Campo etiqueta={t('cod.nombre')} name="cod_nombre" value={valores.cod_nombre} onChange={cambiar}
                error={errores.cod_nombre} placeholder={t('form.nombrePh')} autoComplete="off" required />
              <div className="fila-campos">
                <Campo etiqueta={t('cod.telefono')} name="cod_telefono" type="tel" inputMode="tel" value={valores.cod_telefono}
                  onChange={cambiar} error={errores.cod_telefono} placeholder="300 000 0000" autoComplete="off" required />
                <Campo etiqueta={t('cod.documento')} name="cod_documento" inputMode="numeric" value={valores.cod_documento}
                  onChange={cambiar} error={errores.cod_documento} autoComplete="off" required />
              </div>
              <Campo etiqueta={t('cod.direccion')} name="cod_direccion" value={valores.cod_direccion} onChange={cambiar}
                error={errores.cod_direccion} placeholder={t('form.direccionPh')} autoComplete="off" required />
            </>
          )}
        </>
      )}
    </fieldset>
  );
}

export default CamposCodeudor;

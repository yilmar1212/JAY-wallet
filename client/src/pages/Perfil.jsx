import { useRef, useState } from 'react';
import Icono from '../components/Icono';
import { Encabezado, ErrorCarga, Esqueleto, Campo, AvisoExito } from '../components/Comunes';
import { useApi, useDatos } from '../hooks/useApi';
import { telefonoInternacional } from '../utils/formato';
import { useT } from '../i18n';

// Perfil del prestamista: su teléfono para recibir cada mañana un SMS con el recaudo del día
function Perfil() {
  const t = useT();
  const { datos, cargando, error, recargar } = useDatos('/api/perfil');

  return (
    <>
      <Encabezado titulo={t('perfil.titulo')} />
      <div className="contenido estrecho">
        {cargando && <Esqueleto filas={2} alto={80} />}
        {error && <ErrorCarga error={error} onReintentar={recargar} />}
        {/* key: si cambia el usuario, el formulario empieza de nuevo con su teléfono */}
        {datos && <FormularioPerfil key={datos.usuario.id} usuario={datos.usuario} />}
      </div>
    </>
  );
}

function FormularioPerfil({ usuario }) {
  const t = useT();
  const api = useApi();
  const inputRef = useRef(null);
  const [telefono, setTelefono] = useState(usuario.telefono || '');
  const [guardado, setGuardado] = useState(usuario.telefono || '');
  const [errorCampo, setErrorCampo] = useState('');
  const [errorGeneral, setErrorGeneral] = useState('');
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async (e) => {
    e.preventDefault();
    setAviso('');
    setErrorGeneral('');
    // Vacío = dejar de recibir el SMS. Si tiene algo, debe ser un celular válido (el backend lo vuelve a validar).
    if (telefono.trim() && !telefonoInternacional(telefono)) {
      setErrorCampo(t('perfil.errTelefono'));
      inputRef.current?.focus();
      return;
    }
    setErrorCampo('');
    setGuardando(true);
    try {
      const r = await api('/api/perfil', { method: 'PUT', body: { telefono: telefono.trim() } });
      setTelefono(r.usuario.telefono || '');
      setGuardado(r.usuario.telefono || '');
      setAviso(r.usuario.telefono ? t('perfil.guardado') : t('perfil.quitado'));
    } catch (err) {
      if (!err.silencioso) setErrorGeneral(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <p className="sr-only" role="status">{aviso}</p>
      <AvisoExito texto={aviso} onCerrar={() => setAviso('')} />

      <section className="tarjeta-caja perfil" aria-labelledby="titulo-cuenta">
        <h2 id="titulo-cuenta">{t('perfil.cuenta')}</h2>
        <dl className="datos-prestamo">
          <div><dt>{t('registro.nombre')}</dt><dd>{usuario.nombre}</dd></div>
          <div><dt>{t('registro.correo')}</dt><dd>{usuario.correo}</dd></div>
        </dl>
      </section>

      <form className="tarjeta-caja formulario" onSubmit={guardar} noValidate aria-labelledby="titulo-sms">
        <h2 id="titulo-sms">{t('perfil.smsTitulo')}</h2>
        <p className="texto-debil">{t('perfil.smsDesc')}</p>
        {errorGeneral && <p className="error-general" role="alert"><Icono nombre="alerta" /> {errorGeneral}</p>}
        <Campo ref={inputRef} etiqueta={t('perfil.telefono')} opcional name="telefono" type="tel" inputMode="tel" autoComplete="tel"
          value={telefono} onChange={(e) => { setTelefono(e.target.value); setErrorCampo(''); }}
          placeholder="300 000 0000" ayuda={t('perfil.telefonoAyuda')} error={errorCampo} />
        <p className="estado-sms">
          {guardado
            ? <><Icono nombre="check" /> {t('perfil.smsActivo', { telefono: guardado })}</>
            : <><Icono nombre="menos" /> {t('perfil.smsInactivo')}</>}
        </p>
        <div className="acciones-form">
          <button type="submit" className="btn btn-primario" disabled={guardando}>
            {guardando ? t('comun.guardando') : t('perfil.guardar')}
          </button>
        </div>
      </form>
    </>
  );
}

export default Perfil;

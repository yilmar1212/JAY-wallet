import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icono from '../components/Icono';
import { Encabezado, ErrorCarga, Esqueleto, Estado, Mensaje } from '../components/Comunes';
import { useDatos } from '../hooks/useApi';
import { pesos, fechaCorta, fechaLarga, hoyISO } from '../utils/formato';
import { localeActual, useT } from '../i18n';

// 5 -> '05' (para armar fechas AAAA-MM-DD)
const dos = (n) => String(n).padStart(2, '0');

// Pantalla 6 · Historial: calendario del mes + movimientos
function Historial() {
  const hoy = hoyISO();
  const t = useT();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [diaSel, setDiaSel] = useState(null);
  const { datos, cargando, error, recargar } = useDatos(`/api/historial?mes=${mes}`);
  const movimientos = useMemo(() => datos?.movimientos ?? [], [datos]);
  // Mientras llega el mes nuevo se siguen viendo los datos anteriores; no los mezclamos
  const vigente = datos?.mes === mes;

  // Movimientos agrupados por fecha, para marcar los días en el calendario
  const porDia = useMemo(() => {
    const m = {};
    if (vigente) for (const mov of movimientos) (m[mov.fecha] ||= []).push(mov);
    return m;
  }, [movimientos, vigente]);

  // Nombre del mes en el idioma actual, por ejemplo 'Noviembre 2026'
  const [a, mm] = mes.split('-').map(Number);
  const soloMes = new Date(a, mm - 1, 1).toLocaleDateString(localeActual(), { month: 'long' });
  const nombreMes = `${soloMes[0].toUpperCase()}${soloMes.slice(1)} ${a}`;
  // Avanza o retrocede un mes y quita el día seleccionado
  const cambiarMes = (delta) => {
    const f = new Date(a, mm - 1 + delta, 1);
    setMes(`${f.getFullYear()}-${dos(f.getMonth() + 1)}`);
    setDiaSel(null);
  };

  // Movimientos a mostrar: los del día elegido o los de todo el mes
  const lista = diaSel ? (porDia[diaSel] || []) : (vigente ? movimientos : []);

  return (
    <>
      <Encabezado titulo={t('nav.historial')} />
      <div className="contenido historial">
        {/* Calendario con flechas para cambiar de mes */}
        <section className="tarjeta-caja calendario" aria-labelledby="titulo-mes">
          <div className="calendario-cabecera">
            <button type="button" className="icono-btn borde" onClick={() => cambiarMes(-1)}>
              <Icono nombre="atras" /><span className="sr-only">{t('hist.mesAnterior')}</span>
            </button>
            <h2 id="titulo-mes" aria-live="polite" className="mes-titulo">{nombreMes}</h2>
            <button type="button" className="icono-btn borde" onClick={() => cambiarMes(1)}>
              <Icono nombre="adelante" /><span className="sr-only">{t('hist.mesSiguiente')}</span>
            </button>
          </div>
          <Calendario anio={a} mes={mm} hoy={hoy} porDia={porDia} seleccionado={diaSel}
            onElegir={(iso) => setDiaSel((actual) => (actual === iso ? null : iso))} />
          <p className="calendario-ayuda">{t('hist.ayuda')}</p>
        </section>

        {/* Lista de movimientos */}
        <section aria-labelledby="titulo-mov" className="movimientos">
          <div className="seccion-titulo">
            <h2 id="titulo-mov" className="seccion-h">
              {diaSel ? t('hist.movDia', { fecha: fechaCorta(diaSel) }) : t('hist.movMes', { mes: soloMes })}
            </h2>
            {diaSel && <button type="button" className="btn-texto" onClick={() => setDiaSel(null)}>{t('hist.verMes')}</button>}
          </div>
          <p className="sr-only" role="status">{vigente ? t('hist.nMov', { n: lista.length }) : ''}</p>
          {cargando && <Esqueleto filas={3} alto={64} />}
          {error && <ErrorCarga error={error} onReintentar={recargar} />}
          {!cargando && !error && vigente && lista.length === 0 && (
            <Mensaje icono="historial" titulo={t('hist.sinMov')}>
              <p>{diaSel ? t('hist.sinMovDia') : t('hist.sinMovMes')}</p>
            </Mensaje>
          )}
          {vigente && lista.length > 0 && (
            <ul className="lista-mov">
              {lista.map((m) => <Movimiento key={`${m.tipo}-${m.prestamo_id}-${m.fecha}-${m.monto}`} m={m} />)}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

// Una fila del historial: abono (entrada), préstamo (salida) o vencimiento (con su estado)
function Movimiento({ m }) {
  const t = useT();
  const textos = {
    abono: { titulo: t('hist.abono', { nombre: m.nombre }), signo: '+', clase: 'positivo', estado: null },
    prestamo: { titulo: t('hist.prestamo', { nombre: m.nombre }), signo: '−', clase: '', estado: null },
    vencimiento: { titulo: t('hist.vencimiento', { nombre: m.nombre }), signo: '', clase: '', estado: m.vencido ? 'en_mora' : 'por_vencer' },
  }[m.tipo];
  return (
    <li>
      <Link to={`/deudores/${m.deudor_id}`} className="fila-mov">
        <span className="mov-fecha">{fechaCorta(m.fecha)}</span>
        <span className="mov-datos">
          <span className="mov-titulo">{textos.titulo}</span>
          {textos.estado && <Estado estado={textos.estado} />}
        </span>
        <span className={`monto ${textos.clase}`}>
          {m.tipo === 'vencimiento' && <span className="sr-only">{t('hist.saldo')}</span>}
          {textos.signo && <span aria-hidden="true">{textos.signo} </span>}
          {m.tipo === 'abono' && <span className="sr-only">{t('hist.entrada')}</span>}
          {m.tipo === 'prestamo' && <span className="sr-only">{t('hist.salida')}</span>}
          {pesos(m.monto)}
        </span>
      </Link>
    </li>
  );
}

// Calendario accesible: tabla con encabezados de días; un solo día recibe Tab y las flechas mueven el foco
function Calendario({ anio, mes, hoy, porDia, seleccionado, onElegir }) {
  const tablaRef = useRef(null);
  const t = useT();
  const cortos = t('hist.dias').split(',');
  const DIAS = t('hist.diasLargos').split(',').map((largo, i) => [cortos[i], largo]);
  // Días del mes y en qué columna cae el día 1 (la semana empieza el lunes)
  const diasMes = new Date(anio, mes, 0).getDate();
  const desfase = (new Date(anio, mes - 1, 1).getDay() + 6) % 7; // lunes = 0
  const iso = (d) => `${anio}-${dos(mes)}-${dos(d)}`;

  // Día que recibe el Tab: el seleccionado, hoy (si es de este mes) o el 1
  const [foco, setFoco] = useState(null);
  const enMes = (f) => f && f.startsWith(`${anio}-${dos(mes)}`);
  const diaFoco = enMes(foco) ? foco : enMes(seleccionado) ? seleccionado : enMes(hoy) ? hoy : iso(1);

  // Teclado: flechas (día y semana), Inicio y Fin (principio y final de la semana)
  const mover = (e, dia) => {
    const pasos = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -((dia - 1 + desfase) % 7), End: 6 - ((dia - 1 + desfase) % 7) }[e.key];
    if (pasos === undefined) return;
    e.preventDefault();
    const nuevo = Math.min(diasMes, Math.max(1, dia + pasos));
    setFoco(iso(nuevo));
    tablaRef.current?.querySelector(`[data-dia="${nuevo}"]`)?.focus();
  };

  // Celdas vacías antes del día 1 y al final, para completar semanas de 7 días
  const celdas = [...Array(desfase).fill(null), ...Array.from({ length: diasMes }, (_, i) => i + 1)];
  while (celdas.length % 7) celdas.push(null);
  const semanas = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));

  return (
    <table className="tabla-calendario" ref={tablaRef}>
      <thead>
        <tr>{DIAS.map(([c, largo]) => <th key={largo} scope="col"><abbr title={largo}>{c}</abbr></th>)}</tr>
      </thead>
      <tbody>
        {semanas.map((semana, i) => (
          <tr key={i}>
            {semana.map((dia, j) => {
              if (!dia) return <td key={j} />;
              const f = iso(dia);
              const movs = porDia[f]?.length || 0;
              const etiqueta = `${fechaLarga(f)}${f === hoy ? t('hist.hoy') : ''}: ${movs ? (movs === 1 ? t('hist.unMov') : t('hist.nMov', { n: movs })) : t('hist.sinMovMin')}`;
              return (
                <td key={j}>
                  <button
                    type="button"
                    data-dia={dia}
                    className={`dia ${movs ? 'con-mov' : ''} ${f === hoy ? 'hoy' : ''}`}
                    aria-pressed={seleccionado === f}
                    aria-label={etiqueta}
                    tabIndex={f === diaFoco ? 0 : -1}
                    onClick={() => { setFoco(f); onElegir(f); }}
                    onKeyDown={(e) => mover(e, dia)}
                  >
                    {dia}
                    {/* Punto que indica que el día tiene movimientos */}
                    {movs > 0 && <span className="punto" aria-hidden="true" />}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default Historial;

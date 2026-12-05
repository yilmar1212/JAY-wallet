import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icono from '../components/Icono';
import { Encabezado, ErrorCarga, Esqueleto, Mensaje, Campo } from '../components/Comunes';
import { AvisarDeudor, EstadoCuota } from '../components/Cuotas';
import { useDatos } from '../hooks/useApi';
import { pesos, fechaMedia, hoyISO } from '../utils/formato';
import { mensajeCuota } from '../utils/plan';
import { useT } from '../i18n';

// Recaudo del día (pedido del profesor): qué falta cobrar hoy, qué está atrasado y qué se cobró.
// Lo que falta cobrar siempre es el estado de hoy; la fecha elegida solo cambia la lista de lo cobrado.
function Recaudo() {
  const t = useT();
  const hoy = hoyISO();
  const [fecha, setFecha] = useState(hoy);
  const esHoy = fecha === hoy;

  // Hoy: una sola consulta. Otro día: la de hoy (por cobrar) y la del día elegido (cobrado).
  const deHoy = useDatos(`/api/recaudo?fecha=${hoy}`);
  const delDia = useDatos(esHoy ? null : `/api/recaudo?fecha=${fecha}`);
  const cobrado = esHoy ? deHoy : delDia;
  // Mientras llega la fecha nueva no se muestran los abonos de la anterior
  const abonos = cobrado.datos?.fecha === fecha ? cobrado.datos.cobrado : null;

  const porCobrar = deHoy.datos?.por_cobrar ?? [];
  const cuotasHoy = porCobrar.filter((c) => !c.atrasada);
  const atrasadas = porCobrar.filter((c) => c.atrasada);
  const r = deHoy.datos?.resumen;
  const rc = abonos ? cobrado.datos.resumen : null;

  return (
    <>
      <Encabezado titulo={t('rec.titulo')} />
      <div className="contenido recaudo">
        {/* Tres cifras: por cobrar hoy, atrasado y cobrado en la fecha elegida */}
        <section aria-label={t('rec.resumen')}>
          {deHoy.cargando && <Esqueleto filas={1} alto={110} />}
          {deHoy.error && <ErrorCarga error={deHoy.error} onReintentar={deHoy.recargar} />}
          {r && (
            <div className="cifras">
              <div className="tarjeta-caja cifra">
                <p className="cifra-etiqueta">{t('rec.porCobrarHoy')}</p>
                <p className="cifra-valor">{pesos(r.total_del_dia)}</p>
                <p className="cifra-pie">{t(r.cuotas_del_dia === 1 ? 'rec.unaCuota' : 'rec.nCuotas', { n: r.cuotas_del_dia })}</p>
              </div>
              <div className="tarjeta-caja cifra">
                <p className="cifra-etiqueta">{t('rec.atrasado')}</p>
                <p className="cifra-valor">{pesos(r.total_atrasado)}</p>
                <p className={`cifra-pie ${r.cuotas_atrasadas ? 'alerta-texto' : ''}`}>
                  {r.cuotas_atrasadas > 0 && <Icono nombre="alerta" />}
                  {t(r.cuotas_atrasadas === 1 ? 'rec.unaCuota' : 'rec.nCuotas', { n: r.cuotas_atrasadas })}
                </p>
              </div>
              <div className="tarjeta-caja cifra">
                <p className="cifra-etiqueta">{esHoy ? t('rec.cobradoHoy') : t('rec.cobradoEl', { fecha: fechaMedia(fecha) })}</p>
                <p className="cifra-valor">{rc ? pesos(rc.total_cobrado) : '—'}</p>
                <p className="cifra-pie">
                  {rc ? t(rc.abonos_recibidos === 1 ? 'rec.unAbono' : 'rec.nAbonos', { n: rc.abonos_recibidos }) : t('rec.cargando')}
                  {esHoy && r.programado_del_dia.cuotas > 0 && ` · ${t('rec.programado', { total: pesos(r.programado_del_dia.total) })}`}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Por cobrar hoy */}
        <section aria-labelledby="titulo-hoy" className="seccion-recaudo">
          <h2 id="titulo-hoy" className="seccion-h">{t('rec.porCobrarHoy')}</h2>
          {deHoy.datos && cuotasHoy.length === 0 && (
            <Mensaje icono="check" titulo={t('rec.sinHoy')}><p>{t('rec.sinHoyDesc')}</p></Mensaje>
          )}
          {cuotasHoy.length > 0 && <ListaCuotas cuotas={cuotasHoy} />}
        </section>

        {/* Atrasado */}
        <section aria-labelledby="titulo-atrasado" className="seccion-recaudo">
          <h2 id="titulo-atrasado" className="seccion-h">{t('rec.atrasado')}</h2>
          {deHoy.datos && atrasadas.length === 0 && (
            <Mensaje icono="check" titulo={t('rec.sinAtrasos')}><p>{t('rec.sinAtrasosDesc')}</p></Mensaje>
          )}
          {atrasadas.length > 0 && <ListaCuotas cuotas={atrasadas} />}
        </section>

        {/* Cobrado: aquí sí aplica la fecha */}
        <section aria-labelledby="titulo-cobrado" className="seccion-recaudo">
          <h2 id="titulo-cobrado" className="seccion-h">{t('rec.cobrado')}</h2>
          <div className="filtro-fecha">
            <Campo etiqueta={t('rec.fechaCobrado')} name="fecha" type="date" value={fecha} max={hoy}
              onChange={(e) => setFecha(e.target.value || hoy)} ayuda={t('rec.notaFecha')} />
            {!esHoy && <button type="button" className="btn-texto" onClick={() => setFecha(hoy)}>{t('rec.volverHoy')}</button>}
          </div>
          {!abonos && !cobrado.error && <Esqueleto filas={2} alto={64} />}
          {cobrado.error && <ErrorCarga error={cobrado.error} onReintentar={cobrado.recargar} />}
          {abonos && abonos.length === 0 && (
            <Mensaje icono="dinero" titulo={t('rec.sinCobrado')}><p>{esHoy ? t('rec.sinCobradoHoy') : t('rec.sinCobradoDia')}</p></Mensaje>
          )}
          {abonos?.length > 0 && (
            <ul className="lista-mov">
              {abonos.map((a) => (
                <li key={a.id}>
                  <Link to={`/deudores/${a.deudor_id}`} className="fila-mov">
                    <span className="mov-fecha">{fechaMedia(a.fecha)}</span>
                    <span className="mov-datos">
                      <span className="mov-titulo">{t('hist.abono', { nombre: a.nombre })}</span>
                      {a.nota && <span className="texto-debil">{a.nota}</span>}
                    </span>
                    <span className="monto positivo"><span aria-hidden="true">+ </span><span className="sr-only">{t('hist.entrada')}</span>{pesos(a.monto)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* El mismo resumen puede llegar por SMS cada mañana */}
        <p className="texto-debil nota-sms">
          <Icono nombre="mensaje" /> <span>{t('rec.notaSms')} <Link to="/perfil">{t('rec.configurarSms')}</Link></span>
        </p>
      </div>
    </>
  );
}

// Cuotas por cobrar: deudor, cuota, vencimiento, lo que falta, estado y avisar por WhatsApp / SMS
function ListaCuotas({ cuotas }) {
  const t = useT();
  return (
    <ul className="lista-cobros">
      {cuotas.map((c) => (
        <li key={c.cuota_id} className="cobro">
          <div className="cobro-datos">
            <Link to={`/deudores/${c.deudor_id}`} className="cobro-nombre">{c.nombre}</Link>
            <span className="cobro-detalle">
              {t('rec.cuotaDe', { numero: c.numero, total: c.numero_cuotas })} · {c.atrasada ? t('rec.vencio', { fecha: fechaMedia(c.fecha_vencimiento) }) : t('rec.venceHoy')}
            </span>
          </div>
          <div className="cobro-lado">
            <span className="monto"><span className="sr-only">{t('rec.falta')} </span>{pesos(c.pendiente)}</span>
            <EstadoCuota estado={c.atrasada ? 'vencida' : c.valor_pagado > 0 ? 'parcial' : 'pendiente'} />
          </div>
          {c.telefono
            ? <AvisarDeudor telefono={c.telefono} mensaje={mensajeCuota(t, c.nombre, c)} />
            : <p className="texto-debil avisar-sin-telefono">{t('avisar.sinTelefono')}</p>}
        </li>
      ))}
    </ul>
  );
}

export default Recaudo;

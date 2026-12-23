'use client';
import { useStore } from '@/lib/store';
import { esAndreani, fDate, fT, plural, segsDe } from '@/lib/utils';
import { Items, Modal, TBadge } from './ui';

export default function Detalle({ irA, soloVer = false }: { irA: (v: string) => void; soloVer?: boolean }) {
  const { detalle, setDetalle, ords, actualizar, borrar, confirmar, setEditar } = useStore();
  const o = detalle ? ords.get(detalle) : undefined;
  const cerrar = () => setDetalle(null);
  if (!o) return null;

  const paso = (ok: boolean, l: string, t: string | null, p: string | null) => (
    <li><i className={`dot ${ok ? 'y' : ''}`} /><b>{l}</b><span>{ok ? fT(t) + (p ? ' · ' + p : '') : 'pendiente'}</span></li>
  );

  return (
    <Modal open onClose={cerrar} wide>
      <h3>{o.cliente}</h3>
      <div className="sub" style={{ margin: 0 }}>{fDate(o.fecha)} · {o.vendedora} · {o.envio} · {plural(o.bultos, 'bulto', 'bultos')}</div>
      <TBadge o={o} />
      <Items o={o} />
      {o.notas && <p className="sub">Nota: {o.notas}</p>}
      <ul className="tl">
        {paso(true, 'Cargado por logística', o.creado_at, o.creado_por)}
        {paso(!!o.pagado_at, 'Pagado', o.pagado_at ?? null, o.pagado_por ?? null)}
        {paso(!!o.impreso_at, 'Impreso', o.impreso_at ?? null, o.impreso_por ?? null)}
        {paso(!!o.preparando_at || o.estado !== 'pendiente', 'Empezó a prepararlo', o.preparando_at ?? null, o.preparando_por ?? null)}
        {paso(o.estado !== 'pendiente', 'Preparado en depósito', o.preparado_at, o.preparado_por)}
        {paso(o.estado === 'despachado', esAndreani(o.envio) ? 'Enviado a Andreani' : 'Entregado', o.despachado_at, o.despachado_por)}
        {segsDe(o).length > 0 && paso(!!o.seg_pasado_at, 'Seguimiento pasado al cliente', o.seg_pasado_at ?? null, o.seg_pasado_por ?? null)}
      </ul>
      {segsDe(o).length > 0 && (
        <div className="codes">
          {segsDe(o).map((c) => (
            <span key={c} className={`code ${o.segs[c].retiradoAt ? 'r' : ''}`}>{c}
              {!soloVer && <button type="button" aria-label={'Quitar ' + c} onClick={() => confirmar(`¿Quitar la etiqueta ${c} de este pedido?`, async () => {
                const segs = { ...o.segs }; delete segs[c];
                await actualizar(o.id, { segs });
              })}>✕</button>}
            </span>
          ))}
        </div>
      )}
      <div className="row" style={{ marginTop: 14 }}>
        {!soloVer && <button type="button" onClick={() => { setEditar(o); cerrar(); irA('logistica'); }}>Editar</button>}
        {!soloVer && o.impreso_at && (
          <button type="button" onClick={() => actualizar(o.id, { impreso_at: null, impreso_por: null })}>Marcar como no impreso</button>
        )}
        {!soloVer && o.estado !== 'pendiente' && (
          <button type="button" onClick={async () => {
            await actualizar(o.id, { estado: 'pendiente', preparando_at: null, preparando_por: null, preparado_at: null, preparado_por: null, despachado_at: null, despachado_por: null });
          }}>Volver a “por preparar”</button>
        )}
        {!soloVer && <button type="button" className="dan" onClick={() => confirmar(`¿Borrar el pedido de ${o.cliente}? No se puede recuperar.`, async () => { await borrar(o.id); cerrar(); })}>Borrar pedido</button>}
        <span className="sp" />
        <button type="button" className="pri" onClick={cerrar}>Cerrar</button>
      </div>
    </Modal>
  );
}

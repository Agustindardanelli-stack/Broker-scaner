'use client';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Orden, Res } from '@/lib/types';
import { EST, beep, fDate, fT, needTest, plural, segsDe, tstate } from '@/lib/utils';

/** Caja grande de resultado del escaneo, con sonido */
export function useResultado(inicial: Res) {
  const [res, setRes] = useState<Res>(inicial);
  const [n, setN] = useState(0);
  const show = useCallback((r: Res) => {
    setRes(r);
    setN((x) => x + 1);
    if (r.kind !== 'idle') beep(r.kind === 'ok');
  }, []);
  return { res, n, show };
}

export function Resultado({ res, n, onAction }: { res: Res; n: number; onAction?: () => void }) {
  const ic = res.kind === 'ok' ? '✓' : res.kind === 'bad' ? '✕' : res.kind === 'warn' ? '!' : '›';
  return (
    <div key={n} className={`res ${res.kind} ${n ? 'flash' : ''}`}>
      <div className="ic">{ic}</div>
      <div className="t">
        {res.title}
        {res.who && <span className="who">{res.who}</span>}
      </div>
      <div className="d">{res.detail}</div>
      {res.actions && res.actions.length > 0 && (
        <div className="acts">
          {res.actions.map((a) => (
            <button key={a.label} type="button" onClick={async () => { await a.fn(); onAction?.(); }}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Modal({ open, onClose, children, wide }: { open: boolean; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} ref={ref} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

export function TBadge({ o }: { o: Orden }) {
  const s = tstate(o);
  if (!s.need) return null;
  if (s.bad) return <span className="tb bad">Color NO coincide</span>;
  if (s.done) return <span className="tb ok">Color testeado ✓</span>;
  return <span className="tb pend">Testeo de color {s.ok}/{s.need}</span>;
}

/** Plazo de despacho de Mercado Libre: en rojo si vence en menos de 6 horas o ya venció */
export function LimiteMl({ o }: { o: Orden }) {
  if (!o.ml_limite_despacho || (o.estado !== 'pendiente' && o.estado !== 'preparado')) return null;
  const falta = new Date(o.ml_limite_despacho).getTime() - Date.now();
  const txt = falta < 0 ? `ML: plazo vencido ${fT(o.ml_limite_despacho)}` : `ML: despachar antes de ${fT(o.ml_limite_despacho)}`;
  return <span className={`tb ${falta < 6 * 3_600_000 ? 'bad' : 'pend'}`} title="Plazo de despacho de Mercado Libre">{txt}</span>;
}

export function Items({ o, onTest }: { o: Orden; onTest?: (k: number, ok: boolean) => void }) {
  const t = o.tests || {};
  return (
    <ul className="its">
      {(o.items || []).map((i, k) => {
        if (!needTest(i)) return <li key={k}>{i}</li>;
        const r = t[String(k)];
        const st = r ? (r.ok ? 'ok' : 'bad') : '';
        return (
          <li key={k} className={`ct ${st}`}>
            {i}
            {r ? (
              <span className={`ti ${st}`}>
                {r.ok ? '✓ Color OK' : '✕ No coincide'} · {fT(r.at)} · {r.por}{r.nota ? ' · ' + r.nota : ''}
              </span>
            ) : !onTest ? <span className="ti">sin testear</span> : null}
            {onTest && (
              <span className="tbtn">
                <button type="button" className={st === 'ok' ? 'sel ok' : ''} onClick={() => onTest(k, true)}>Color OK</button>
                <button type="button" className={st === 'bad' ? 'sel bad' : ''} onClick={() => onTest(k, false)}>No coincide</button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PedidoCard({ o, onTest, children, flash }: { o: Orden; onTest?: (k: number, ok: boolean) => void; children?: ReactNode; flash?: boolean }) {
  const s = segsDe(o);
  return (
    <article className={`po ${tstate(o).bad ? 'fail' : ''} ${flash ? 'flash hl' : ''}`} id={'card-' + o.id}>
      <div className="h">
        <span className="cl">{o.cliente}</span>
        <span className="bul">{plural(o.bultos, 'bulto', 'bultos')}</span>
      </div>
      <div className="meta">
        {fDate(o.fecha)} · {o.vendedora} · {o.envio} · <span className={`pill ${o.estado}`}>{EST[o.estado]}</span> <TBadge o={o} /> <LimiteMl o={o} />
      </div>
      <Items o={o} onTest={onTest} />
      {o.notas && <div className="nt">{o.notas}</div>}
      {s.length > 0 && (
        <div className="codes">
          {s.map((c) => <span key={c} className={`code ${o.segs[c].retiradoAt ? 'r' : ''}`}>{c}</span>)}
        </div>
      )}
      {children && <div className="acts">{children}</div>}
    </article>
  );
}

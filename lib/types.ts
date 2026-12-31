export type Estado = 'pendiente' | 'preparado' | 'despachado' | 'cancelado';

export type Seg = {
  at: string;
  por: string;
  retiradoAt?: string | null;
  retiradoPor?: string | null;
};

export type Test = { ok: boolean; at: string; por: string; nota?: string };

export type Orden = {
  id: string;
  fecha: string; // YYYY-MM-DD
  vendedora: string;
  cliente: string;
  items: string[];
  bultos: number;
  envio: string;
  notas: string;
  estado: Estado;
  segs: Record<string, Seg>;
  tests: Record<string, Test>;
  creado_at: string;
  creado_por: string | null;
  preparando_at?: string | null; // alguien de depósito empezó a armarlo
  preparando_por?: string | null;
  preparado_at: string | null;
  preparado_por: string | null;
  despachado_at: string | null;
  despachado_por: string | null;
  impreso_at?: string | null;
  impreso_por?: string | null;
  seg_pasado_at?: string | null; // se le pasó el seguimiento al cliente
  seg_pasado_por?: string | null;
  pagado_at?: string | null; // el cliente pagó
  pagado_por?: string | null;
  monto_envio?: number | null; // lo que se cobra de envío
  monto_venta?: number | null; // cuánto vendió (solo Tania y Magali)
  ml_clave?: string | null; // 'ML-<pack o pedido>' si vino de Mercado Libre
  ml_limite_despacho?: string | null; // hasta cuándo hay que despacharlo según ML
  cancelado_at?: string | null;
  telefono?: string | null; // celular del cliente, para mandarle el seguimiento por WhatsApp
};

export type NuevaOrden = Pick<Orden, 'fecha' | 'vendedora' | 'cliente' | 'items' | 'bultos' | 'envio' | 'notas' | 'monto_envio'> & {
  telefono?: string | null;
  monto_venta?: number | null;
  segs?: Record<string, Seg>;
};

export type ResKind = 'ok' | 'bad' | 'warn' | 'idle';
export type ResAction = { label: string; fn: () => void | Promise<void> };
export type Res = { kind: ResKind; title: string; who?: string; detail?: string; actions?: ResAction[] };

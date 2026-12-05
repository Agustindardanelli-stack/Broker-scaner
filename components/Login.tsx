'use client';
import { useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg('');
    // Se puede entrar con un nombre de usuario (ej: MARCOS → marcos@broker.local) o con el email completo
    const u = email.trim().toLowerCase();
    const mail = u.includes('@') ? u : u.replace(/\s+/g, '') + '@broker.local';
    const { error } = await supabase.auth.signInWithPassword({ email: mail, password: pass });
    setBusy(false);
    if (error) setMsg('Usuario o contraseña incorrectos.');
  };

  return (
    <main className="login">
      <form className="card" onSubmit={entrar}>
        <h1>Broker<small>Pedidos y envíos</small></h1>
        <div className="f"><label htmlFor="em">Usuario o email</label><input id="em" type="text" autoCapitalize="none" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="f"><label htmlFor="pw">Contraseña</label><input id="pw" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></div>
        <button className="pri" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        {msg && <p className="err">{msg}</p>}
        <p className="sub small">Las cuentas las crea el administrador en Supabase → Authentication → Users.</p>
      </form>
    </main>
  );
}

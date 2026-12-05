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
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass });
    setBusy(false);
    if (error) setMsg('Email o contraseña incorrectos.');
  };

  return (
    <main className="login">
      <form className="card" onSubmit={entrar}>
        <h1>Broker<small>Pedidos y envíos</small></h1>
        <div className="f"><label htmlFor="em">Email</label><input id="em" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="f"><label htmlFor="pw">Contraseña</label><input id="pw" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></div>
        <button className="pri" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        {msg && <p className="err">{msg}</p>}
        <p className="sub small">Las cuentas las crea el administrador en Supabase → Authentication → Users.</p>
      </form>
    </main>
  );
}

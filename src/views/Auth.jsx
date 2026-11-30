import React, { useState } from 'react'
import { sb, FCW_PHONE, FCW_WHATSAPP } from '../supabase.js'

export default function Auth() {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const em = email.trim().toLowerCase()
    let res
    if (mode === 'signin') res = await sb.auth.signInWithPassword({ email: em, password })
    else if (mode === 'signup') res = await sb.auth.signUp({ email: em, password, options: { emailRedirectTo: location.origin } })
    else if (mode === 'link') res = await sb.auth.signInWithOtp({ email: em, options: { emailRedirectTo: location.origin, shouldCreateUser: true } })
    else res = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin })
    setBusy(false)
    if (res.error) return setMsg({ err: true, text: res.error.message })
    if (mode === 'signup' && !res.data.session) setMsg({ text: 'Account created. Check your inbox to confirm your email, then sign in.' })
    if (mode === 'link') setMsg({ text: 'Check your inbox — we sent you a sign-in link.' })
    if (mode === 'reset') setMsg({ text: 'If that email has an account, a reset link is on its way.' })
  }

  const needsPw = mode === 'signin' || mode === 'signup'
  const cta = { signin: 'Sign in', signup: 'Create account', link: 'Email me a sign-in link', reset: 'Send reset link' }[mode]

  return (
    <div className="auth">
      <section className="auth-art">
        <img src="/fcw-logo-light.png" alt="FullCircleWali" style={{ width: 180, position: 'relative', zIndex: 1 }} />
        <div className="stack" style={{ gap: 20 }}>
          <div className="big">Your site.<br />Your changes.<br /><span>Sorted.</span></div>
          <p>Point at anything on your website, tell us what to change, and track it to done. Messages, tasks and meetings with the FullCircleWali team — all in one place.</p>
        </div>
        <img className="arcs" src="/fcw-mark-light.png" alt="" />
        <p className="small" style={{ margin: 0 }}>Need help? Call or WhatsApp <a className="nowrap" href={FCW_WHATSAPP} target="_blank" rel="noreferrer" style={{ color: 'var(--bone)' }}>{FCW_PHONE}</a></p>
      </section>

      <section className="auth-form">
        <form className="auth-card" onSubmit={submit}>
          <div>
            <h1 style={{ fontSize: 40 }}>FCW Client Services</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>
              {mode === 'signup' ? 'Use the email address FCW has on file for you.' : 'Sign in to your client portal.'}
            </p>
          </div>
          <div className="tabs" role="tablist">
            <button type="button" className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setMsg(null) }}>Sign in</button>
            <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setMsg(null) }}>New here</button>
            <button type="button" className={mode === 'link' ? 'on' : ''} onClick={() => { setMode('link'); setMsg(null) }}>Email link</button>
          </div>
          <label className="f">Email
            <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
          </label>
          {needsPw && (
            <label className="f">Password
              <input className="input" type="password" required minLength={8} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            </label>
          )}
          {msg && <div className={'note ' + (msg.err ? 'err' : 'ok')}>{msg.text}</div>}
          <button className="btn primary" disabled={busy} style={{ minHeight: 48 }}>{busy ? 'Please wait…' : cta}</button>
          {mode === 'signin' && (
            <button type="button" className="btn ghost sm" onClick={() => { setMode('reset'); setMsg(null) }}>Forgot your password?</button>
          )}
          {mode === 'reset' && (
            <button type="button" className="btn ghost sm" onClick={() => setMode('signin')}>Back to sign in</button>
          )}
        </form>
      </section>
    </div>
  )
}

export function SetPassword({ onDone }) {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState(null)
  const save = async (e) => {
    e.preventDefault()
    const { error } = await sb.auth.updateUser({ password: pw })
    if (error) return setMsg(error.message)
    onDone()
  }
  return (
    <div className="center" style={{ padding: 20 }}>
      <form className="card auth-card" onSubmit={save}>
        <h2>Set a new password</h2>
        <input className="input" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" autoComplete="new-password" />
        {msg && <div className="note err">{msg}</div>}
        <button className="btn primary">Save password</button>
      </form>
    </div>
  )
}

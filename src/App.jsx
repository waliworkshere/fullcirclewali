import React, { useEffect, useMemo, useState } from 'react'
import { sb, FCW_PHONE, FCW_WHATSAPP } from './supabase.js'
import { Ctx, Toaster, Icon, useRows } from './lib.jsx'
import Auth, { SetPassword } from './views/Auth.jsx'
import Overview from './views/Overview.jsx'
import Site from './views/LiveSite.jsx'
import Requests from './views/Requests.jsx'
import Messages from './views/Messages.jsx'
import Tasks from './views/Tasks.jsx'
import Meetings from './views/Meetings.jsx'
import Clients from './views/Clients.jsx'
import Invoices from './views/Invoices.jsx'

const ROUTES = [
  { id: 'overview', label: 'Overview', icon: 'home', C: Overview },
  { id: 'site', label: 'My site & markup', adminLabel: 'Site & markup', icon: 'pin', C: Site, needsClient: true },
  { id: 'requests', label: 'Change requests', icon: 'list', C: Requests },
  { id: 'messages', label: 'Messages', icon: 'chat', C: Messages, needsClient: true },
  { id: 'tasks', label: 'Tasks', icon: 'check', C: Tasks },
  { id: 'meetings', label: 'Meetings', icon: 'cal', C: Meetings },
  { id: 'invoices', label: 'Invoices & balance', icon: 'card', C: Invoices },
  { id: 'clients', label: 'Clients & access', icon: 'users', C: Clients, admin: true },
]

const readRoute = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'overview')

export default function App() {
  const [session, setSession] = useState(undefined)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <Loading />
  if (recovery && session) return <SetPassword onDone={() => setRecovery(false)} />
  if (!session) return (<><Auth /><Toaster /></>)
  return (<><Portal session={session} /><Toaster /></>)
}

function Loading() {
  return <div className="center"><div className="spinner" aria-label="Loading" /></div>
}

function Portal({ session }) {
  const email = (session.user.email || '').toLowerCase()
  const [isAdmin, setIsAdmin] = useState(null)
  const [clients, reloadClients, clientsLoading] = useRows('fcw_clients', null, { order: 'company', asc: true })
  const [clientId, setClientId] = useState(() => {
    try { return localStorage.getItem('fcw.client') || '' } catch { return '' }
  })
  const [route, setRoute] = useState(readRoute)
  const [menu, setMenu] = useState(false)

  useEffect(() => {
    sb.from('fcw_admins').select('email').eq('email', email).maybeSingle().then(({ data }) => setIsAdmin(!!data))
  }, [email])

  useEffect(() => {
    const h = () => { setRoute(readRoute()); setMenu(false) }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])

  // Clients always work inside their own company; admins may pick "All clients" ('').
  const activeClients = clients.filter((c) => c.status !== 'archived')
  useEffect(() => {
    if (isAdmin === false && activeClients.length && !activeClients.find((c) => c.id === clientId)) setClientId(activeClients[0].id)
    if (isAdmin && clientId && clients.length && !clients.find((c) => c.id === clientId)) setClientId('')
  }, [isAdmin, clients, clientId])
  useEffect(() => {
    try { localStorage.setItem('fcw.client', clientId) } catch {}
  }, [clientId])

  const client = clients.find((c) => c.id === clientId) || null
  const [msgs] = useRows('fcw_messages', clientId || null, { enabled: isAdmin !== null })
  const unread = useUnread(msgs, isAdmin, clientId)
  const [reqs] = useRows('fcw_requests', null, { enabled: !!isAdmin })
  const newSubmitted = isAdmin ? reqs.filter((r) => r.status === 'submitted').length : 0

  const ctx = useMemo(() => ({ session, email, isAdmin: !!isAdmin, clients, client, clientId, setClientId, reloadClients, go: (r) => (location.hash = '#' + r) }),
    [session, email, isAdmin, clients, client, clientId, reloadClients])

  if (isAdmin === null || clientsLoading) return <Loading />
  if (!isAdmin && !activeClients.length) return <NotLinked email={email} />

  const r = ROUTES.find((x) => x.id === route && (!x.admin || isAdmin)) || ROUTES[0]
  const View = r.C
  const signOut = () => sb.auth.signOut()

  return (
    <Ctx.Provider value={ctx}>
      <div className="topbar">
        <img src="/fcw-logo-light.png" alt="FullCircleWali" />
        <button className="btn ghost sm" style={{ color: 'var(--bone)' }} onClick={() => setMenu(true)} aria-label="Open menu"><Icon n="menu" /></button>
      </div>
      <div className="shell">
        <nav className={'side' + (menu ? ' open' : '')} aria-label="Main">
          <a className="brand" href="#overview">
            <img src="/fcw-mark-light.png" alt="" />
            <span><b>FCW Client Services</b><small>by FullCircleWali</small></span>
          </a>

          {isAdmin ? (
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label="Client">
              <option value="">All clients</option>
              {activeClients.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
            </select>
          ) : activeClients.length > 1 ? (
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)} aria-label="Company">
              {activeClients.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
            </select>
          ) : null}

          <div className="nav">
            {ROUTES.filter((x) => !x.admin || isAdmin).map((x) => (
              <a key={x.id} href={'#' + x.id} className={r.id === x.id ? 'on' : ''} onClick={() => setMenu(false)}>
                <Icon n={x.icon} /> {isAdmin && x.adminLabel ? x.adminLabel : x.label}
                {x.id === 'messages' && unread > 0 && <span className="badge">{unread}</span>}
                {x.id === 'requests' && newSubmitted > 0 && <span className="badge">{newSubmitted}</span>}
              </a>
            ))}
          </div>

          <div className="side-foot">
            <div className="who">{isAdmin ? 'FCW team · ' : ''}{email}</div>
            <button className="btn sm" onClick={signOut}><Icon n="out" size={16} /> Sign out</button>
          </div>
        </nav>
        <main className={'main' + (r.id === 'site' ? ' wide' : '')} onClick={() => menu && setMenu(false)}>
          {r.needsClient && !clientId ? <PickClient /> : <View key={r.id + clientId} />}
        </main>
      </div>
    </Ctx.Provider>
  )
}

// Unread = messages from the other side newer than the last time this view was opened.
function useUnread(msgs, isAdmin, clientId) {
  const [seen, setSeen] = useState(() => {
    try { return JSON.parse(localStorage.getItem('fcw.seen') || '{}') } catch { return {} }
  })
  useEffect(() => {
    const h = () => { try { setSeen(JSON.parse(localStorage.getItem('fcw.seen') || '{}')) } catch {} }
    window.addEventListener('fcw-seen', h)
    return () => window.removeEventListener('fcw-seen', h)
  }, [])
  return msgs.filter((m) => m.from_fcw === !isAdmin && new Date(m.created_at).getTime() > (seen[m.client_id] || 0)).length
}

function PickClient() {
  const { clients, setClientId } = React.useContext(Ctx)
  return (
    <div className="card stack" style={{ maxWidth: 560 }}>
      <h2>Pick a client</h2>
      <p className="muted" style={{ margin: 0 }}>This view works on one client at a time.</p>
      <div className="row">
        {clients.filter((c) => c.status !== 'archived').map((c) => (
          <button key={c.id} className="btn" onClick={() => setClientId(c.id)}>{c.company}</button>
        ))}
      </div>
    </div>
  )
}

function NotLinked({ email }) {
  return (
    <div className="center" style={{ padding: 20 }}>
      <div className="card stack" style={{ maxWidth: 480, textAlign: 'center', justifyItems: 'center' }}>
        <img src="/fcw-logo-dark.png" alt="FullCircleWali" style={{ width: 200 }} />
        <h2>You're signed in — almost there</h2>
        <p className="muted" style={{ margin: 0 }}>
          <b>{email}</b> isn't linked to a client account yet. Ask the FCW team to add this email to your company, then refresh this page.
        </p>
        <p className="small" style={{ margin: 0 }}>Call or WhatsApp FCW: <a className="nowrap" href={FCW_WHATSAPP} target="_blank" rel="noreferrer"><b>{FCW_PHONE}</b></a></p>
        <div className="row">
          <button className="btn" onClick={() => location.reload()}>Refresh</button>
          <button className="btn dark" onClick={() => sb.auth.signOut()}>Sign out</button>
        </div>
      </div>
    </div>
  )
}

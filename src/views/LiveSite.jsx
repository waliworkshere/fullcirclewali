import React, { useEffect, useMemo, useRef, useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, Chip, REQ_STATUS, CATEGORIES, PRIORITIES, cap, report, toast, safeUrl, Icon } from '../lib.jsx'
import { Screenshots } from './Markup.jsx'

export const WIDGET_SRC = `${location.origin}/fcw-widget.js`
export const SNIPPET = `<script src="${WIDGET_SRC}" defer></script>`

// Same page = same host + path (query strings and #anchors ignored).
export function normUrl(u) {
  try {
    const x = new URL(u)
    const p = x.pathname.replace(/\/+$/, '') || '/'
    return x.host.toLowerCase().replace(/^www\./, '') + p
  } catch {
    return u || ''
  }
}
const pathOf = (u) => { try { const x = new URL(u); return x.pathname === '/' ? 'Home' : decodeURIComponent(x.pathname) } catch { return u } }
const OPEN = ['submitted', 'in_progress', 'review']
const VIEWPORTS = [['desktop', 'Desktop', '100%'], ['tablet', 'Tablet', '820px'], ['mobile', 'Phone', '390px']]

/* ---------- wrapper: live site first, screenshots as a fallback ---------- */
export default function Site() {
  const { client, isAdmin } = useApp()
  const [tab, setTab] = useState(safeUrl(client?.site_url) ? 'live' : 'shots')
  return (
    <>
      <div className="head">
        <div>
          <div className="eyebrow">{client?.company}</div>
          <h1>Your site — point at what to change</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: '64ch' }}>
            Use your website as normal. When you spot something, switch on <b>Mark changes</b>, click it, and tell us what to do. Your dots stay as drafts until you send them.
          </p>
        </div>
        <div className="tabs" style={{ minWidth: 260 }}>
          <button className={tab === 'live' ? 'on' : ''} onClick={() => setTab('live')}>Live site</button>
          <button className={tab === 'shots' ? 'on' : ''} onClick={() => setTab('shots')}>Screenshots</button>
        </div>
      </div>
      {tab === 'live' ? (
        safeUrl(client?.site_url) ? <LiveSite key={client.id} /> : (
          <div className="card stack" style={{ maxWidth: 620 }}>
            <h2>{isAdmin ? 'Add this client’s website first' : 'Your site isn’t connected yet'}</h2>
            <p className="muted" style={{ margin: 0 }}>
              {isAdmin ? 'Open Clients & access → Edit, and fill in Website. Then add the marker snippet to the site.' : 'The FCW team is setting this up. Meanwhile you can use Screenshots, or send a request from Change requests.'}
            </p>
          </div>
        )
      ) : <Screenshots embedded />}
    </>
  )
}

function LiveSite() {
  const { client, clientId, isAdmin, session } = useApp()
  const [reqs, reload] = useRows('fcw_requests', clientId, { order: 'created_at', asc: true })
  const pinParam = (location.hash.split('?')[1] || '').replace(/^pin=/, '')
  const start = reqs.find((r) => r.id === pinParam)?.page_url
  const [nav, setNav] = useState(() => ({ url: safeUrl(client.site_url), n: 0 }))
  const src = nav.url
  const setSrc = (url) => setNav((v) => ({ url, n: v.n + 1 }))
  const [cur, setCur] = useState({ url: safeUrl(client.site_url), title: '' })
  const [connected, setConnected] = useState(null) // null = waiting, true, false
  const [mode, setMode] = useState('browse')
  const [showPins, setShowPins] = useState(true)
  const [vp, setVp] = useState('desktop')
  const [draft, setDraft] = useState(null)
  const [active, setActive] = useState(pinParam || null)
  const frame = useRef(null)
  const pendingFocus = useRef(pinParam || null)
  const usedStart = useRef(false)

  // Deep link from a request: open the page that pin is on.
  useEffect(() => {
    if (start && !usedStart.current) { usedStart.current = true; setSrc(start) }
  }, [start])

  const live = reqs.filter((r) => r.page_url)
  const curKey = normUrl(cur.url)
  const here = live.filter((r) => normUrl(r.page_url) === curKey)
  const elsewhere = live.filter((r) => normUrl(r.page_url) !== curKey)
  const numbered = useMemo(() => {
    const m = {}
    const byPage = {}
    live.forEach((r) => { const k = normUrl(r.page_url); byPage[k] = (byPage[k] || 0) + 1; m[r.id] = byPage[k] })
    return m
  }, [live])
  const drafts = reqs.filter((r) => r.status === 'draft' && (isAdmin || r.created_by === session.user.id))

  const target = () => { try { return new URL(cur.url || src).origin } catch { return '*' } }
  const send = (msg) => { try { frame.current?.contentWindow?.postMessage(msg, target()) } catch {} }
  const pinPayload = () => (showPins ? here : []).map((r) => ({
    id: r.id, n: numbered[r.id], status: r.status, title: r.title, selector: r.selector, ox: r.ox, oy: r.oy, page_x: r.page_x, page_y: r.page_y,
  }))

  // Messages from the site (only from our own iframe).
  useEffect(() => {
    const h = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const m = e.data || {}
      if (m.type === 'fcw:hello' && typeof m.url === 'string') {
        setConnected(true)
        setCur({ url: m.url, title: String(m.title || '') })
        setDraft(null)
      }
      if (m.type === 'fcw:mark' && m.data) setDraft({ ...m.data, cx: +m.client?.x || 0, cy: +m.client?.y || 0 })
      if (m.type === 'fcw:pin' && m.id) setActive(String(m.id))
      if (m.type === 'fcw:mode') { setMode('browse'); setDraft(null) }
    }
    window.addEventListener('message', h)
    return () => window.removeEventListener('message', h)
  }, [])

  // (Re)initialise the widget whenever the page or pins change.
  useEffect(() => {
    if (!connected) return
    send({ type: 'fcw:init', mode, pins: pinPayload() })
    if (pendingFocus.current && here.find((r) => r.id === pendingFocus.current)) {
      const id = pendingFocus.current
      pendingFocus.current = null
      setTimeout(() => send({ type: 'fcw:focus', id }), 500)
    }
  }, [connected, curKey, reqs, showPins])
  useEffect(() => { if (connected) send({ type: 'fcw:mode', mode }) }, [mode])

  // If the snippet never says hello, the site isn't connected (snippet missing or framing blocked).
  useEffect(() => {
    setConnected(null)
    const t = setTimeout(() => setConnected((c) => (c ? c : false)), 9000)
    return () => clearTimeout(t)
  }, [nav])

  const focusPin = (r) => {
    setActive(r.id)
    if (normUrl(r.page_url) === curKey) send({ type: 'fcw:focus', id: r.id })
    else { pendingFocus.current = r.id; setSrc(r.page_url) }
  }
  const submitAll = async () => {
    const ids = drafts.map((d) => d.id)
    const { error } = await sb.from('fcw_requests').update({ status: 'submitted' }).in('id', ids)
    if (report(error, `${ids.length} change${ids.length > 1 ? 's' : ''} sent to FCW`)) reload()
  }
  const width = VIEWPORTS.find((v) => v[0] === vp)[2]
  const activeReq = reqs.find((r) => r.id === active)

  return (
    <>
      <div className="live">
        <div className="stage live-stage">
          <div className="stage-bar">
            <button className="btn sm" onClick={() => send({ type: 'fcw:nav', go: 'back' })} aria-label="Back" disabled={!connected}>←</button>
            <button className="btn sm" onClick={() => send({ type: 'fcw:nav', go: 'forward' })} aria-label="Forward" disabled={!connected}>→</button>
            <button className="btn sm" onClick={() => (connected ? send({ type: 'fcw:nav', go: 'reload' }) : setSrc(src))} aria-label="Reload">↻</button>
            <span className="url grow" title={cur.url}>{cur.url}</span>
            <div className="seg" aria-label="Screen size">
              {VIEWPORTS.map(([k, l]) => <button key={k} className={vp === k ? 'on' : ''} onClick={() => setVp(k)}>{l}</button>)}
            </div>
            <a className="btn sm" href={safeUrl(cur.url) || '#'} target="_blank" rel="noreferrer"><Icon n="ext" size={14} /> New tab</a>
          </div>
          <div className="stage-bar">
            <div className="seg mode">
              <button className={mode === 'browse' ? 'on' : ''} onClick={() => { setMode('browse'); setDraft(null) }}>Browse</button>
              <button className={mode === 'mark' ? 'on mark' : ''} disabled={!connected} onClick={() => setMode('mark')}><Icon n="pin" size={15} /> Mark changes</button>
            </div>
            <label className="row small" style={{ gap: 6, color: '#cfcec8', cursor: 'pointer' }}>
              <input type="checkbox" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} /> Show dots
            </label>
            <span className="grow" />
            <span className="small" style={{ color: connected ? '#9fd3b0' : '#a9a8a2' }}>
              {connected === true ? '● Marking ready' : connected === null ? 'Connecting…' : '○ Not connected'}
            </span>
          </div>

          {connected === false && <NotConnected isAdmin={isAdmin} site={src} />}
          <div className="frame-wrap" style={{ width, maxWidth: '100%' }}>
            <iframe ref={frame} key={nav.n} src={src} title={`${client.company} website`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
              allow="fullscreen; clipboard-write" />
            {draft && <DraftPop d={draft} clientId={clientId} onClose={() => { setDraft(null); send({ type: 'fcw:clear-temp' }) }}
              onSaved={(id) => { setDraft(null); send({ type: 'fcw:clear-temp' }); setActive(id); reload() }} />}
          </div>
        </div>

        <aside className="card flat pins">
          <div className="spread"><h3>On this page</h3><span className="small muted">{pathOf(cur.url)}</span></div>
          {here.length === 0 ? <p className="small muted" style={{ margin: '6px 0 0' }}>No dots here yet. Switch on <b>Mark changes</b> and click anything.</p> : (
            <div className="list">{here.map((r) => <PinRow key={r.id} r={r} n={numbered[r.id]} on={active === r.id} onClick={() => focusPin(r)} />)}</div>
          )}
          {elsewhere.length > 0 && (
            <>
              <h3 style={{ marginTop: 18 }}>Other pages</h3>
              <div className="list">{elsewhere.map((r) => <PinRow key={r.id} r={r} n={numbered[r.id]} page={pathOf(r.page_url)} on={active === r.id} onClick={() => focusPin(r)} />)}</div>
            </>
          )}
          {activeReq && <ActiveCard r={activeReq} n={numbered[activeReq.id]} reload={reload} onClose={() => setActive(null)} />}
        </aside>
      </div>

      {drafts.length > 0 && (
        <div className="submitbar">
          <span><b>{drafts.length}</b> draft change{drafts.length > 1 ? 's' : ''} not sent yet{isAdmin ? ' (client drafts)' : ''}</span>
          <button className="btn primary" onClick={submitAll}>Send to FCW</button>
        </div>
      )}
    </>
  )
}

function PinRow({ r, n, page, on, onClick }) {
  return (
    <div className="li" onClick={onClick} style={on ? { background: 'var(--bone)', borderRadius: 8 } : null}>
      <span className={'num' + (r.status === 'draft' ? ' grey' : '')} style={r.status === 'done' ? { background: 'var(--ok)' } : null}>{n}</span>
      <div className="grow">
        <div className="t" style={{ fontSize: 14 }}>{r.title}</div>
        <div className="small muted">{page ? page + ' · ' : ''}{r.category}</div>
      </div>
      <Chip k={r.status}>{REQ_STATUS[r.status]}</Chip>
    </div>
  )
}

function ActiveCard({ r, n, reload, onClose }) {
  const { isAdmin, session, go } = useApp()
  const mine = r.created_by === session.user.id
  const del = async () => {
    const { error } = await sb.from('fcw_requests').delete().eq('id', r.id)
    if (report(error, 'Dot removed')) { onClose(); reload() }
  }
  const sendOne = async () => {
    const { error } = await sb.from('fcw_requests').update({ status: 'submitted' }).eq('id', r.id)
    if (report(error, 'Sent to FCW')) reload()
  }
  return (
    <div className="note stack" style={{ marginTop: 14, gap: 8, background: '#fff', border: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'start' }}><b style={{ flex: 1 }}>#{n} {r.title}</b><button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button></div>
      {r.details && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{r.details}</div>}
      {r.element_text && <div className="small muted">On: “{r.element_text}”</div>}
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm dark" onClick={() => go('requests?' + r.id)}>Open &amp; discuss</button>
        {r.status === 'draft' && (isAdmin || mine) && <button className="btn sm primary" onClick={sendOne}>Send</button>}
        {r.status === 'draft' && (isAdmin || mine) && <button className="btn sm ghost danger" onClick={del}>Delete</button>}
      </div>
    </div>
  )
}

function DraftPop({ d, clientId, onClose, onSaved }) {
  const { session } = useApp()
  const [f, setF] = useState({ title: '', details: '', category: 'Content', priority: 'normal' })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (sendNow) => {
    if (!f.title.trim()) return toast('Give the change a short title', true)
    setBusy(true)
    const { data, error } = await sb.from('fcw_requests').insert({
      client_id: clientId, created_by: session.user.id, status: sendNow ? 'submitted' : 'draft',
      title: f.title.trim(), details: f.details, category: f.category, priority: f.priority,
      page_url: String(d.page_url).slice(0, 2000), selector: String(d.selector || '').slice(0, 2000),
      ox: +d.ox || 0, oy: +d.oy || 0, page_x: +d.page_x || 0, page_y: +d.page_y || 0, viewport_w: Math.round(+d.viewport_w || 0),
      element_text: String(d.element_text || '').slice(0, 300),
    }).select('id').single()
    setBusy(false)
    if (report(error, sendNow ? 'Sent to FCW' : 'Dot saved as a draft')) onSaved(data.id)
  }
  const right = d.cx > 380
  return (
    <div className="pop" style={{ top: `clamp(8px, ${Math.round(d.cy - 20)}px, calc(100% - 420px))`, ...(right ? { right: `calc(100% - ${d.cx - 20}px)` } : { left: d.cx + 24 }) }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <b>What should change here?</b>
      {d.element_text && <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>On: “{d.element_text}”</div>}
      <input className="input" autoFocus placeholder="e.g. Change this to “Order now”" value={f.title} onChange={set('title')} maxLength={140}
        onKeyDown={(e) => e.key === 'Enter' && save(false)} />
      <textarea className="input" placeholder="Details (optional): new text, links, colours…" value={f.details} onChange={set('details')} style={{ minHeight: 70 }} />
      <div className="grid2">
        <select className="input" value={f.category} onChange={set('category')} aria-label="Category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="input" value={f.priority} onChange={set('priority')} aria-label="Priority">{PRIORITIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn ghost sm" onClick={onClose}>Cancel</button>
        <button className="btn sm" disabled={busy} onClick={() => save(false)}>Save draft</button>
        <button className="btn primary sm" disabled={busy} onClick={() => save(true)}>Send now</button>
      </div>
    </div>
  )
}

function NotConnected({ isAdmin, site }) {
  const [copied, setCopied] = useState(false)
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  const copy = async () => { try { await navigator.clipboard.writeText(SNIPPET); setCopied(true) } catch { toast('Select the code and copy it', true) } }
  return (
    <div className="notconn">
      <div className="card stack">
        <div className="spread"><h2>{isAdmin ? 'Turn on marking for this site' : 'Marking isn’t switched on yet'}</h2><button className="btn ghost sm" onClick={() => setHidden(true)} aria-label="Dismiss">✕</button></div>
        {isAdmin ? (
          <>
            <p className="small" style={{ margin: 0 }}>Add this one line to the client’s site, on every page. It’s invisible to visitors and only wakes up inside this portal.</p>
            <pre className="code">{SNIPPET}</pre>
            <div className="row"><button className="btn dark sm" onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button></div>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li><b>Wix:</b> Settings → Custom Code → Add Custom Code → paste → All pages → Body – end. (Needs a premium plan with a connected domain.)</li>
              <li><b>WordPress / others:</b> paste before <code>&lt;/body&gt;</code> in the theme footer or a header/footer plugin.</li>
              <li>Publish the site, then press ↻ above.</li>
            </ol>
            <p className="small muted" style={{ margin: 0 }}>Still blank after that? The site may refuse to be shown inside other pages (X-Frame-Options / frame-ancestors) — allow this portal’s address in its settings.</p>
          </>
        ) : (
          <p className="small" style={{ margin: 0 }}>FCW is still connecting your website. You can still browse it here, use <b>Screenshots</b>, or open it in a new tab: {safeUrl(site) && <a href={safeUrl(site)} target="_blank" rel="noreferrer">{site}</a>}</p>
        )}
      </div>
    </div>
  )
}

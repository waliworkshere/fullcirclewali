import React, { useCallback, useEffect, useRef, useState, createContext, useContext } from 'react'
import { sb, BUCKET } from './supabase.js'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

/* ---------- labels ---------- */
export const REQ_STATUS = {
  draft: 'Draft', submitted: 'Submitted', in_progress: 'In progress', review: 'Ready for review', done: 'Done', declined: 'Declined',
}
export const TASK_STATUS = { todo: 'To do', doing: 'Doing', done: 'Done' }
export const MEET_STATUS = { requested: 'Requested', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled', done: 'Done' }
export const PRIORITIES = ['low', 'normal', 'high', 'urgent']
export const CATEGORIES = ['Content', 'Design', 'Images', 'Bug', 'New section', 'SEO', 'Other']
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '')

export function Chip({ k, children }) {
  return <span className={'chip ' + (k || '')}>{children}</span>
}

/* ---------- dates ---------- */
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''
export function ago(d) {
  const s = (Date.now() - new Date(d).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return Math.floor(s / 60) + 'm ago'
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'
  if (s < 86400 * 7) return Math.floor(s / 86400) + 'd ago'
  return fmtDate(d)
}

/* ---------- toast ---------- */
let pushToast = () => {}
export const toast = (msg, err) => pushToast({ msg, err, id: Math.random() })
export function Toaster() {
  const [t, setT] = useState(null)
  useEffect(() => {
    pushToast = setT
  }, [])
  useEffect(() => {
    if (!t) return
    const h = setTimeout(() => setT(null), 3200)
    return () => clearTimeout(h)
  }, [t])
  return t ? <div className={'toast' + (t.err ? ' err' : '')} role="status">{t.msg}</div> : null
}
export function report(error, okMsg) {
  if (error) {
    console.error(error)
    toast(error.message || 'Something went wrong', true)
    return false
  }
  if (okMsg) toast(okMsg)
  return true
}

/* ---------- data: one table, scoped to a client (or all for admins), live ---------- */
export function useRows(table, clientId, { order = 'created_at', asc = false, enabled = true } = {}) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    if (!enabled) return
    let q = sb.from(table).select('*').order(order, { ascending: asc })
    if (clientId) q = q.eq('client_id', clientId)
    const { data, error } = await q.limit(1000)
    if (!error) setRows(data || [])
    else console.error(table, error)
    setLoading(false)
  }, [table, clientId, order, asc, enabled])

  useEffect(() => {
    setLoading(true)
    load()
    if (!enabled) return
    const ch = sb
      .channel(`${table}-${clientId || 'all'}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table, ...(clientId ? { filter: `client_id=eq.${clientId}` } : {}) }, () => load())
      .subscribe()
    return () => {
      sb.removeChannel(ch)
    }
  }, [load, table, clientId, enabled])
  return [rows, load, loading]
}

/* ---------- storage: signed urls for screenshots ---------- */
const urlCache = new Map()
export function useImage(page) {
  const [src, setSrc] = useState(page?.image_url || urlCache.get(page?.image_path) || '')
  useEffect(() => {
    let live = true
    if (!page) return setSrc('')
    if (page.image_url) return setSrc(page.image_url)
    if (!page.image_path) return setSrc('')
    const c = urlCache.get(page.image_path)
    if (c) return setSrc(c)
    sb.storage.from(BUCKET).createSignedUrl(page.image_path, 60 * 60 * 6).then(({ data }) => {
      if (data?.signedUrl && live) {
        urlCache.set(page.image_path, data.signedUrl)
        setSrc(data.signedUrl)
      }
    })
    return () => {
      live = false
    }
  }, [page?.image_path, page?.image_url, page])
  return src
}

export const safeUrl = (u) => {
  if (!u) return ''
  const s = /^https?:\/\//i.test(u) ? u : 'https://' + u
  try {
    const x = new URL(s)
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''
  } catch {
    return ''
  }
}
export const screenshotUrl = (u) => `https://image.thum.io/get/width/1440/crop/4200/noanimate/${safeUrl(u)}`

/* ---------- overlays ---------- */
export function Modal({ title, onClose, children, wide }) {
  useEsc(onClose)
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { width: 'min(760px,100%)' } : null}>
        <div className="spread">
          <h2>{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}
export function Drawer({ title, onClose, children }) {
  useEsc(onClose)
  return (
    <div className="overlay drawer-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        {children}
      </aside>
    </div>
  )
}
function useEsc(fn) {
  const r = useRef(fn)
  r.current = fn
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && r.current()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
}

/* ---------- confirm (no browser dialogs) ---------- */
export function useConfirm() {
  const [state, setState] = useState(null)
  const ask = (text, action) => setState({ text, action })
  const el = state ? (
    <Modal title="Are you sure?" onClose={() => setState(null)}>
      <p style={{ margin: 0 }}>{state.text}</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" onClick={() => setState(null)}>Cancel</button>
        <button className="btn primary" onClick={async () => { await state.action(); setState(null) }}>Yes, continue</button>
      </div>
    </Modal>
  ) : null
  return [ask, el]
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      <img src="/fcw-mark-dark.png" alt="" />
      <b style={{ color: 'var(--ink)' }}>{title}</b>
      {children}
    </div>
  )
}

/* ---------- icons ---------- */
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  pin: 'M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12zm0-9a3 3 0 110-6 3 3 0 010 6z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  chat: 'M21 12a8 8 0 01-11.6 7.1L3 21l1.9-6.4A8 8 0 1121 12z',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11',
  cal: 'M7 3v3M17 3v3M3 9h18M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2z',
  users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  out: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  menu: 'M3 6h18M3 12h18M3 18h18',
  ext: 'M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3',
  plus: 'M12 5v14M5 12h14',
  card: 'M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 10h18M7 15h3',
}
export function Icon({ n, size = 18 }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  )
}

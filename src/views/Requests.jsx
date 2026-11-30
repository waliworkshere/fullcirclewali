import React, { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import {
  useApp, useRows, useImage, Chip, Drawer, Modal, REQ_STATUS, CATEGORIES, PRIORITIES, cap, report, ago, fmtDate, Empty, Icon, toast, useConfirm,
} from '../lib.jsx'
import { Thread } from './Messages.jsx'

const FILTERS = [
  ['open', 'Open'], ['submitted', 'New'], ['in_progress', 'In progress'], ['review', 'Ready for review'], ['done', 'Done'], ['draft', 'Drafts'], ['all', 'All'],
]
const OPEN = ['submitted', 'in_progress', 'review']
const selectedFromHash = () => location.hash.split('?')[1] || null

export default function Requests() {
  const { clientId, clients, isAdmin } = useApp()
  const [reqs, reload] = useRows('fcw_requests', clientId || null, { order: 'updated_at' })
  const [pages] = useRows('fcw_pages', clientId || null)
  const [filter, setFilter] = useState('open')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(selectedFromHash)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const h = () => setSel(selectedFromHash())
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  const open = (id) => { history.replaceState(null, '', '#requests' + (id ? '?' + id : '')); setSel(id) }

  const name = (id) => clients.find((c) => c.id === id)?.company || ''
  const shown = reqs
    .filter((r) => filter === 'all' || (filter === 'open' ? OPEN.includes(r.status) : r.status === filter))
    .filter((r) => !q || (r.title + ' ' + (r.details || '')).toLowerCase().includes(q.toLowerCase()))
  const current = reqs.find((r) => r.id === sel)

  return (
    <>
      <div className="head">
        <div>
          <h1>Change requests</h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>Every change you've asked for, and where it stands.</p>
        </div>
        <div className="row">
          <input className="input" style={{ width: 220 }} placeholder="Search requests" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          {clientId && <button className="btn primary" onClick={() => setCreating(true)}><Icon n="plus" /> New request</button>}
        </div>
      </div>

      <div className="filters">
        {FILTERS.map(([k, l]) => {
          const c = k === 'all' ? reqs.length : k === 'open' ? reqs.filter((r) => OPEN.includes(r.status)).length : reqs.filter((r) => r.status === k).length
          return <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l} · {c}</button>
        })}
      </div>

      <section className="card" style={{ padding: 8 }}>
        {shown.length === 0 ? (
          <Empty title="Nothing here">{filter === 'open' ? 'No open requests right now.' : 'Try another filter.'}</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Request</th>{!clientId && <th>Client</th>}<th>Page</th><th>Priority</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="click" onClick={() => open(r.id)}>
                  <td><b>{r.title}</b><div className="small muted">{r.category}</div></td>
                  {!clientId && <td>{name(r.client_id)}</td>}
                  <td>{pages.find((p) => p.id === r.page_id)?.title || (r.page_url ? (() => { try { const u = new URL(r.page_url); return u.pathname === '/' ? 'Home' : decodeURIComponent(u.pathname) } catch { return '—' } })() : <span className="muted">—</span>)}</td>
                  <td>{['high', 'urgent'].includes(r.priority) ? <Chip k={r.priority}>{cap(r.priority)}</Chip> : <span className="small">{cap(r.priority)}</span>}</td>
                  <td><Chip k={r.status}>{REQ_STATUS[r.status]}</Chip></td>
                  <td className="small muted nowrap">{ago(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {current && <RequestDrawer r={current} page={pages.find((p) => p.id === current.page_id)} client={name(current.client_id)} onClose={() => open(null)} reload={reload} />}
      {creating && <NewRequest onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); reload(); open(id) }} />}
    </>
  )
}

function RequestDrawer({ r, page, client, onClose, reload }) {
  const { isAdmin, session, go } = useApp()
  const mine = r.created_by === session.user.id
  const canEdit = isAdmin || (mine && ['draft', 'submitted'].includes(r.status))
  const [f, setF] = useState(r)
  const [ask, confirmEl] = useConfirm()
  useEffect(() => setF(r), [r])
  const src = useImage(page)

  const patch = async (p, msg) => {
    const { error } = await sb.from('fcw_requests').update(p).eq('id', r.id)
    if (report(error, msg)) reload()
  }
  const saveText = () => patch({ title: f.title, details: f.details, category: f.category, priority: f.priority }, 'Saved')
  const dirty = ['title', 'details', 'category', 'priority'].some((k) => (f[k] || '') !== (r[k] || ''))

  return (
    <Drawer title={r.title} onClose={onClose}>
      <div className="spread">
        <div className="row"><Chip k={r.status}>{REQ_STATUS[r.status]}</Chip>{client && <span className="small muted">{client}</span>}</div>
        <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
      </div>

      {canEdit ? (
        <div className="stack">
          <input className="input" style={{ fontWeight: 700, fontSize: 18 }} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
          <textarea className="input" value={f.details || ''} placeholder="Details" onChange={(e) => setF({ ...f, details: e.target.value })} aria-label="Details" />
          <div className="grid2">
            <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Category">{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            <select className="input" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} aria-label="Priority">{PRIORITIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select>
          </div>
          {dirty && <button className="btn dark" onClick={saveText}>Save changes</button>}
        </div>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          <h2>{r.title}</h2>
          {r.details && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{r.details}</p>}
          <div className="small muted">{r.category} · {cap(r.priority)} priority</div>
        </div>
      )}

      {page && src && r.x != null && (
        <button className="card flat" style={{ padding: 0, overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--line)', textAlign: 'left' }} onClick={() => go('site')} title="Open on page">
          <div style={{ position: 'relative', height: 200, backgroundImage: `url("${src.replace(/"/g, '%22')}")`, backgroundSize: '100% auto', backgroundRepeat: 'no-repeat', backgroundPosition: `0 ${r.y}%` }}>
            <span className="pin" style={{ left: r.x + '%', top: `calc(${r.y}% + 15px)` }}><span><i>•</i></span></span>
          </div>
          <div className="small row" style={{ padding: '8px 12px', gap: 6 }}><Icon n="pin" size={14} /> Pinned on <b>{page.title}</b> — open in markup</div>
        </button>
      )}

      {r.page_url && (
        <button className="card flat" style={{ cursor: 'pointer', textAlign: 'left', border: '1px solid var(--line)', display: 'grid', gap: 4 }} onClick={() => go('site?pin=' + r.id)}>
          <span className="small row" style={{ gap: 6 }}><Icon n="pin" size={14} /> Marked on <b>{(() => { try { const u = new URL(r.page_url); return u.pathname === '/' ? 'Home' : decodeURIComponent(u.pathname) } catch { return r.page_url } })()}</b></span>
          {r.element_text && <span className="small muted">On: “{r.element_text}”</span>}
          <span className="small" style={{ color: 'var(--verm-ink)', fontWeight: 600 }}>Show on the live site →</span>
        </button>
      )}

      <div className="row">
        {r.status === 'draft' && (isAdmin || mine) && <button className="btn primary" onClick={() => patch({ status: 'submitted' }, 'Sent to FCW')}>Send to FCW</button>}
        {r.status === 'draft' && (isAdmin || mine) && <button className="btn danger" onClick={() => ask('Delete this draft?', async () => {
          const { error } = await sb.from('fcw_requests').delete().eq('id', r.id)
          if (report(error, 'Draft deleted')) { onClose(); reload() }
        })}>Delete draft</button>}
        {isAdmin && (
          <label className="f" style={{ minWidth: 200 }}>Status (FCW)
            <select className="input" value={r.status} onChange={(e) => patch({ status: e.target.value }, 'Status updated')}>
              {Object.entries(REQ_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        )}
        {!isAdmin && r.status === 'review' && <span className="note" style={{ flex: 1 }}>FCW marked this ready — check it on your site and reply below.</span>}
      </div>

      <div className="small muted">
        Created {fmtDate(r.created_at)}{r.created_by_email ? ' by ' + r.created_by_email : ''}{r.submitted_at ? ' · sent ' + fmtDate(r.submitted_at) : ''}
      </div>

      <div className="stack">
        <h3>Discussion</h3>
        <Thread clientId={r.client_id} requestId={r.id} compact />
      </div>
      {confirmEl}
    </Drawer>
  )
}

function NewRequest({ onClose, onDone }) {
  const { clientId, session } = useApp()
  const [f, setF] = useState({ title: '', details: '', category: 'Content', priority: 'normal' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return toast('Add a title', true)
    const { data, error } = await sb.from('fcw_requests').insert({ ...f, client_id: clientId, status: 'submitted', created_by: session.user.id }).select('id').single()
    if (report(error, 'Request sent to FCW')) onDone(data.id)
  }
  return (
    <Modal title="New change request" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="f">What should change?<input className="input" autoFocus value={f.title} onChange={set('title')} placeholder="e.g. Update opening hours on every page" /></label>
        <label className="f">Details<textarea className="input" value={f.details} onChange={set('details')} placeholder="New text, links, files you'll send…" /></label>
        <div className="grid2">
          <label className="f">Category<select className="input" value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="f">Priority<select className="input" value={f.priority} onChange={set('priority')}>{PRIORITIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select></label>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Tip: to point at a specific spot, use “My site &amp; markup” instead.</p>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Send to FCW</button>
        </div>
      </form>
    </Modal>
  )
}

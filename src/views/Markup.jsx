import React, { useEffect, useMemo, useRef, useState } from 'react'
import { sb, BUCKET } from '../supabase.js'
import {
  useApp, useRows, useImage, Chip, Modal, REQ_STATUS, CATEGORIES, PRIORITIES, cap, report, toast,
  safeUrl, screenshotUrl, Empty, Icon, useConfirm,
} from '../lib.jsx'

export function Screenshots({ embedded }) {
  const { client, clientId, isAdmin, go, session } = useApp()
  const [pages, reloadPages] = useRows('fcw_pages', clientId, { order: 'created_at', asc: true })
  const [reqs, reloadReqs] = useRows('fcw_requests', clientId, { order: 'created_at', asc: true })
  const [pageId, setPageId] = useState('')
  const [adding, setAdding] = useState(false)
  const [mode, setMode] = useState('mark')
  const [draft, setDraft] = useState(null) // {x,y}
  const [active, setActive] = useState(null)
  const [ask, confirmEl] = useConfirm()

  useEffect(() => {
    if (pages.length && !pages.find((p) => p.id === pageId)) setPageId(pages[0].id)
  }, [pages, pageId])
  const page = pages.find((p) => p.id === pageId)
  const pins = reqs.filter((r) => r.page_id === pageId && r.x != null)
  const numbered = useMemo(() => Object.fromEntries(pins.map((p, i) => [p.id, i + 1])), [pins])
  const drafts = reqs.filter((r) => r.status === 'draft' && (isAdmin || r.created_by === session.user.id))

  const submitAll = async () => {
    const ids = drafts.map((d) => d.id)
    const { error } = await sb.from('fcw_requests').update({ status: 'submitted' }).in('id', ids)
    if (report(error, `${ids.length} change${ids.length > 1 ? 's' : ''} sent to FCW`)) reloadReqs()
  }

  const removePage = () =>
    ask(`Remove the page "${page.title}"? Its pins stay in Change requests.`, async () => {
      if (page.image_path) await sb.storage.from(BUCKET).remove([page.image_path])
      const { error } = await sb.from('fcw_pages').delete().eq('id', page.id)
      if (report(error, 'Page removed')) { setPageId(''); reloadPages() }
    })

  return (
    <>
      {embedded ? (
        <div className="spread">
          <p className="muted small" style={{ margin: 0, maxWidth: '64ch' }}>For pages behind a login or sites not connected yet: add a screenshot and drop pins on it.</p>
          <button className="btn dark" onClick={() => setAdding(true)}><Icon n="plus" /> Add a page</button>
        </div>
      ) : (
        <div className="head">
          <div>
            <div className="eyebrow">{client?.company}</div>
            <h1>Mark what you want changed</h1>
            <p className="muted" style={{ margin: '8px 0 0', maxWidth: '62ch' }}>
                Pick a page, click the exact spot on it, and describe the change. Pins stay as drafts until you send them to FCW.
            </p>
          </div>
          <button className="btn dark" onClick={() => setAdding(true)}><Icon n="plus" /> Add a page</button>
        </div>
      )}

      {pages.length === 0 ? (
        <div className="card">
          <Empty title="No pages yet">
            <span>Add your homepage (or any page) — we'll take a screenshot you can mark up.</span>
            <button className="btn primary" onClick={() => setAdding(true)}>Add your first page</button>
          </Empty>
        </div>
      ) : (
        <div className="markup">
          <div className="pages">
            {pages.map((p) => <PageButton key={p.id} p={p} on={p.id === pageId} count={reqs.filter((r) => r.page_id === p.id).length} onClick={() => { setPageId(p.id); setDraft(null) }} />)}
          </div>

          <div className="stage">
            <div className="stage-bar">
              <b className="grow" style={{ minWidth: 120 }}>{page?.title}</b>
              {safeUrl(page?.url) && <span className="url">{page.url}</span>}
              <div className="seg" role="tablist">
                <button className={mode === 'mark' ? 'on' : ''} onClick={() => setMode('mark')}>Mark up</button>
                <button className={mode === 'live' ? 'on' : ''} onClick={() => { setMode('live'); setDraft(null) }} disabled={!safeUrl(page?.url)}>Live site</button>
              </div>
              {safeUrl(page?.url) && <a className="btn sm" href={safeUrl(page.url)} target="_blank" rel="noreferrer"><Icon n="ext" size={14} /> Open</a>}
              {page && <PageMenu page={page} onRemove={removePage} reload={reloadPages} />}
            </div>
            {page && mode === 'mark' && (
              <Canvas page={page} pins={pins} numbered={numbered} active={active} setActive={setActive}
                draft={draft} setDraft={setDraft} clientId={clientId} onSaved={reloadReqs} />
            )}
            {page && mode === 'live' && (
              <div className="canvas">
                <iframe src={safeUrl(page.url)} title={page.title} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
                <p className="small" style={{ padding: '8px 12px', margin: 0, color: 'var(--muted)' }}>
                  Browse your live site here. Some sites block being shown inside other pages — use “Open” instead. Switch to “Mark up” to drop pins.
                </p>
              </div>
            )}
          </div>

          <aside className="pins card flat">
            <div className="spread" style={{ marginBottom: 6 }}><h3>Pins on this page</h3><span className="small muted">{pins.length}</span></div>
            {pins.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Click anywhere on the screenshot to add one.</p> : (
              <div className="list">
                {pins.map((r) => (
                  <div key={r.id} className="li" onClick={() => setActive(r.id)} onDoubleClick={() => go('requests?' + r.id)}
                    style={active === r.id ? { background: 'var(--bone)', borderRadius: 8 } : null}>
                    <span className={'num' + (r.status === 'draft' ? ' grey' : '')}>{numbered[r.id]}</span>
                    <div className="grow"><div className="t" style={{ fontSize: 14 }}>{r.title}</div><div className="small muted">{r.category} · {cap(r.priority)}</div></div>
                    <Chip k={r.status}>{REQ_STATUS[r.status]}</Chip>
                  </div>
                ))}
              </div>
            )}
            {active && <button className="btn sm" style={{ marginTop: 10 }} onClick={() => go('requests?' + active)}>Open selected request</button>}
          </aside>
        </div>
      )}

      {drafts.length > 0 && (
        <div className="submitbar">
          <span><b>{drafts.length}</b> draft change{drafts.length > 1 ? 's' : ''} not sent yet{isAdmin ? ' (client drafts)' : ''}</span>
          <button className="btn primary" onClick={submitAll}>Send to FCW</button>
        </div>
      )}

      {adding && <AddPage clientId={clientId} defaultUrl={client?.site_url} first={pages.length === 0}
        onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); reloadPages(); setPageId(id) }} />}
      {confirmEl}
    </>
  )
}

function PageButton({ p, on, count, onClick }) {
  const src = useImage(p)
  return (
    <button className={'pagebtn' + (on ? ' on' : '')} onClick={onClick}>
      <div className="thumb" style={src ? { backgroundImage: `url("${src.replace(/"/g, '%22')}")` } : null} />
      <div className="spread"><b>{p.title}</b>{count > 0 && <span className="small muted">{count} pin{count > 1 ? 's' : ''}</span>}</div>
    </button>
  )
}

function PageMenu({ page, onRemove, reload }) {
  const [open, setOpen] = useState(false)
  const recapture = async () => {
    if (!safeUrl(page.url)) return toast('Add a URL to this page first', true)
    const { error } = await sb.from('fcw_pages').update({ image_url: screenshotUrl(page.url) + '?t=' + Date.now(), image_path: null }).eq('id', page.id)
    if (report(error, 'New screenshot requested — it can take a few seconds')) reload()
    setOpen(false)
  }
  return (
    <div style={{ position: 'relative' }}>
      <button className="btn sm" onClick={() => setOpen(!open)} aria-label="Page options">⋯</button>
      {open && (
        <div className="card" style={{ position: 'absolute', right: 0, top: 40, zIndex: 10, padding: 6, display: 'grid', width: 210 }}>
          <button className="btn ghost sm" style={{ justifyContent: 'flex-start' }} onClick={recapture}>Retake screenshot</button>
          <button className="btn ghost sm danger" style={{ justifyContent: 'flex-start' }} onClick={() => { setOpen(false); onRemove() }}>Remove page</button>
        </div>
      )}
    </div>
  )
}

function Canvas({ page, pins, numbered, active, setActive, draft, setDraft, clientId, onSaved }) {
  const src = useImage(page)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const inner = useRef(null)
  useEffect(() => { setFailed(false); setLoaded(false) }, [src])

  const click = (e) => {
    if (e.target.closest('.pop') || e.target.closest('.pin')) return
    const r = inner.current.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 100
    const y = ((e.clientY - r.top) / r.height) * 100
    setActive(null)
    setDraft({ x: +x.toFixed(2), y: +y.toFixed(2) })
  }

  if (!src) return <div className="canvas"><div className="canvas-empty"><div className="spinner" />Preparing screenshot…</div></div>
  if (failed) return (
    <div className="canvas"><div className="canvas-empty" style={{ color: 'var(--muted)' }}>
      <b style={{ color: 'var(--ink)' }}>The screenshot didn't load.</b>
      Use “⋯ → Retake screenshot”, or remove this page and add it again with an uploaded screenshot.
    </div></div>
  )

  return (
    <div className="canvas">
      <div className="inner" ref={inner} onClick={click}>
        <img src={src} alt={`Screenshot of ${page.title}`} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} draggable={false} />
        {!loaded && <div className="canvas-empty" style={{ position: 'absolute', inset: 0 }}><div className="spinner" />Loading screenshot… (first capture can take ~20s)</div>}
        {loaded && pins.map((p) => (
          <button key={p.id} className={'pin ' + p.status + (active === p.id ? ' active' : '')} style={{ left: p.x + '%', top: p.y + '%' }}
            onClick={() => { setDraft(null); setActive(active === p.id ? null : p.id) }} title={p.title} aria-label={`Pin ${numbered[p.id]}: ${p.title}`}>
            <span><i>{numbered[p.id]}</i></span>
          </button>
        ))}
        {loaded && active && pins.find((p) => p.id === active) && <PinCard r={pins.find((p) => p.id === active)} n={numbered[active]} onClose={() => setActive(null)} onSaved={onSaved} />}
        {loaded && draft && (
          <>
            <div className="pin draft" style={{ left: draft.x + '%', top: draft.y + '%' }}><span><i>+</i></span></div>
            <NewPin at={draft} page={page} clientId={clientId} onClose={() => setDraft(null)} onSaved={(id) => { setDraft(null); onSaved(); setActive(id) }} />
          </>
        )}
      </div>
    </div>
  )
}

const popPos = (x, y) => ({
  left: x > 60 ? undefined : `calc(${x}% + 18px)`,
  right: x > 60 ? `calc(${100 - x}% + 18px)` : undefined,
  top: `max(8px, calc(${y}% - 30px))`,
})

function NewPin({ at, page, clientId, onClose, onSaved }) {
  const [f, setF] = useState({ title: '', details: '', category: 'Content', priority: 'normal' })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (send) => {
    if (!f.title.trim()) return toast('Give the change a short title', true)
    setBusy(true)
    const { data: u } = await sb.auth.getUser()
    const { data, error } = await sb.from('fcw_requests').insert({
      ...f, title: f.title.trim(), client_id: clientId, page_id: page.id, x: at.x, y: at.y,
      status: send ? 'submitted' : 'draft', created_by: u.user.id,
    }).select('id').single()
    setBusy(false)
    if (report(error, send ? 'Sent to FCW' : 'Pin saved as draft')) onSaved(data.id)
  }
  return (
    <div className="pop" style={popPos(at.x, at.y)} onClick={(e) => e.stopPropagation()}>
      <b>New change</b>
      <input className="input" autoFocus placeholder="e.g. Replace this photo" value={f.title} onChange={set('title')} maxLength={140} />
      <textarea className="input" placeholder="Details: new text, links, colours…" value={f.details} onChange={set('details')} style={{ minHeight: 80 }} />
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

function PinCard({ r, n, onClose, onSaved }) {
  const { isAdmin, go, session } = useApp()
  const mine = r.created_by === session.user.id
  const editable = isAdmin || (mine && ['draft', 'submitted'].includes(r.status))
  const [f, setF] = useState({ title: r.title, details: r.details || '' })
  const [edit, setEdit] = useState(false)
  useEffect(() => { setF({ title: r.title, details: r.details || '' }); setEdit(false) }, [r.id])
  const save = async () => {
    const { error } = await sb.from('fcw_requests').update(f).eq('id', r.id)
    if (report(error, 'Saved')) { setEdit(false); onSaved() }
  }
  const del = async () => {
    const { error } = await sb.from('fcw_requests').delete().eq('id', r.id)
    if (report(error, 'Pin deleted')) { onClose(); onSaved() }
  }
  return (
    <div className="pop" style={popPos(r.x, r.y)} onClick={(e) => e.stopPropagation()}>
      <div className="spread"><b>#{n}</b><Chip k={r.status}>{REQ_STATUS[r.status]}</Chip></div>
      {edit ? (
        <>
          <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <textarea className="input" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />
        </>
      ) : (
        <>
          <div style={{ fontWeight: 700 }}>{r.title}</div>
          {r.details && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{r.details}</div>}
          <div className="small muted">{r.category} · {cap(r.priority)} priority</div>
        </>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {edit ? (
          <><button className="btn ghost sm" onClick={() => setEdit(false)}>Cancel</button><button className="btn primary sm" onClick={save}>Save</button></>
        ) : (
          <>
            {r.status === 'draft' && (isAdmin || mine) && <button className="btn ghost sm danger" onClick={del}>Delete</button>}
            {editable && <button className="btn sm" onClick={() => setEdit(true)}>Edit</button>}
            <button className="btn dark sm" onClick={() => go('requests?' + r.id)}>Discuss</button>
          </>
        )}
      </div>
    </div>
  )
}

function AddPage({ clientId, defaultUrl, first, onClose, onDone }) {
  const [title, setTitle] = useState(first ? 'Homepage' : '')
  const [url, setUrl] = useState(first ? defaultUrl || '' : '')
  const [how, setHow] = useState('auto')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)

  const save = async (e) => {
    e.preventDefault()
    const clean = safeUrl(url)
    if (how === 'auto' && !clean) return toast('Enter the page address (e.g. yoursite.com/about)', true)
    if (how === 'upload' && !file) return toast('Choose a screenshot to upload', true)
    setBusy(true)
    let image_path = null
    let image_url = null
    if (how === 'upload') {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
      image_path = `${clientId}/${crypto.randomUUID()}.${ext}`
      const { error } = await sb.storage.from(BUCKET).upload(image_path, file, { contentType: file.type })
      if (!report(error)) return setBusy(false)
    } else image_url = screenshotUrl(clean)
    const { data, error } = await sb.from('fcw_pages').insert({ client_id: clientId, title: title.trim() || 'Page', url: clean || null, image_path, image_url }).select('id').single()
    setBusy(false)
    if (report(error, 'Page added')) onDone(data.id)
  }

  return (
    <Modal title="Add a page to mark up" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="f">Page name<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. About us" required /></label>
        <label className="f">Page address<input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://yoursite.com/about" /></label>
        <div className="tabs">
          <button type="button" className={how === 'auto' ? 'on' : ''} onClick={() => setHow('auto')}>Screenshot it for me</button>
          <button type="button" className={how === 'upload' ? 'on' : ''} onClick={() => setHow('upload')}>Upload my own</button>
        </div>
        {how === 'auto' ? (
          <p className="small muted" style={{ margin: 0 }}>We'll capture a full-page screenshot of the address above. Pages behind a login can't be captured — upload a screenshot instead.</p>
        ) : (
          <input className="input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files[0] || null)} />
        )}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Adding…' : 'Add page'}</button>
        </div>
      </form>
    </Modal>
  )
}

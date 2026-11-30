import React, { useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, Chip, MEET_STATUS, report, toast, fmtDateTime, safeUrl, Empty } from '../lib.jsx'

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
const pad = (n) => String(n).padStart(2, '0')
const gcalDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
function gcalLink(m, company) {
  const s = new Date(m.starts_at)
  const e = new Date(s.getTime() + m.duration_min * 60000)
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: `FCW · ${m.topic}`, dates: `${gcalDate(s)}/${gcalDate(e)}`,
    details: [m.agenda, safeUrl(m.meeting_link) && 'Join: ' + m.meeting_link, company && 'Client: ' + company].filter(Boolean).join('\n\n'),
  })
  return 'https://calendar.google.com/calendar/render?' + p.toString()
}

export default function Meetings() {
  const { clientId, clients, isAdmin, session } = useApp()
  const [meets, reload] = useRows('fcw_meetings', clientId || null, { order: 'starts_at', asc: true })
  const name = (id) => clients.find((c) => c.id === id)?.company || ''
  const now = Date.now() - 3600e3
  const upcoming = meets.filter((m) => new Date(m.starts_at) >= now && !['cancelled', 'declined', 'done'].includes(m.status))
  const past = meets.filter((m) => !upcoming.includes(m)).reverse()

  return (
    <>
      <div className="head">
        <div>
          <h1>Meetings</h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>Times are shown in your time zone ({tz}).</p>
        </div>
      </div>
      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          <section className="card">
            <h2 style={{ marginBottom: 6 }}>Coming up</h2>
            {upcoming.length === 0 ? <Empty title="No meetings booked">Request a time and we'll confirm it.</Empty> : (
              <div className="list">{upcoming.map((m) => <MeetingRow key={m.id} m={m} company={name(m.client_id)} showClient={!clientId} reload={reload} />)}</div>
            )}
          </section>
          {past.length > 0 && (
            <section className="card">
              <h2 style={{ marginBottom: 6 }}>Past &amp; closed</h2>
              <div className="list">{past.slice(0, 20).map((m) => <MeetingRow key={m.id} m={m} company={name(m.client_id)} showClient={!clientId} reload={reload} past />)}</div>
            </section>
          )}
        </div>
        {clientId ? <BookForm clientId={clientId} uid={session.user.id} isAdmin={isAdmin} onDone={reload} /> : (
          <section className="card"><p className="muted" style={{ margin: 0 }}>Pick a client in the sidebar to book a meeting with them.</p></section>
        )}
      </div>
    </>
  )
}

function MeetingRow({ m, company, showClient, reload, past }) {
  const { isAdmin, session } = useApp()
  const [link, setLink] = useState(m.meeting_link || '')
  const [open, setOpen] = useState(false)
  const patch = async (p, msg) => {
    const { error } = await sb.from('fcw_meetings').update(p).eq('id', m.id)
    if (report(error, msg)) reload()
  }
  const join = safeUrl(m.meeting_link)
  return (
    <div className="li" style={{ cursor: 'default', alignItems: 'start', flexWrap: 'wrap' }}>
      <div style={{ width: 64, textAlign: 'center', flex: 'none' }}>
        <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 28, lineHeight: 1, letterSpacing: '-.04em' }}>{new Date(m.starts_at).getDate()}</div>
        <div className="small muted">{new Date(m.starts_at).toLocaleString(undefined, { month: 'short' })}</div>
      </div>
      <div className="grow stack" style={{ gap: 4, minWidth: 200 }}>
        <div className="spread"><b>{m.topic}</b><Chip k={m.status}>{MEET_STATUS[m.status]}</Chip></div>
        <div className="small muted">{fmtDateTime(m.starts_at)} · {m.duration_min} min{showClient ? ' · ' + company : ''}</div>
        {m.agenda && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{m.agenda}</div>}
        {!past && (
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            {join && <a className="btn sm primary" href={join} target="_blank" rel="noreferrer">Join meeting</a>}
            <a className="btn sm" href={gcalLink(m, company)} target="_blank" rel="noreferrer">Add to Google Calendar</a>
            {isAdmin && m.status === 'requested' && <button className="btn sm dark" onClick={() => setOpen(!open)}>Confirm…</button>}
            {isAdmin && m.status === 'requested' && <button className="btn sm danger" onClick={() => patch({ status: 'declined' }, 'Declined')}>Decline</button>}
            {isAdmin && m.status === 'confirmed' && <button className="btn sm" onClick={() => patch({ status: 'done' }, 'Marked as done')}>Mark done</button>}
            {isAdmin && m.status === 'confirmed' && <button className="btn sm ghost" onClick={() => setOpen(!open)}>Edit link</button>}
            {!isAdmin && m.status === 'requested' && m.created_by === session.user.id && <button className="btn sm danger" onClick={() => patch({ status: 'cancelled' }, 'Request cancelled')}>Cancel request</button>}
          </div>
        )}
        {open && (
          <div className="row" style={{ marginTop: 6 }}>
            <input className="input grow" placeholder="Google Meet / Zoom link (optional)" value={link} onChange={(e) => setLink(e.target.value)} />
            <button className="btn sm primary" onClick={() => { patch({ status: 'confirmed', meeting_link: link.trim() || null }, 'Meeting confirmed'); setOpen(false) }}>Save &amp; confirm</button>
          </div>
        )}
      </div>
    </div>
  )
}

function BookForm({ clientId, uid, isAdmin, onDone }) {
  const t = new Date(Date.now() + 86400e3)
  const [f, setF] = useState({ topic: '', agenda: '', date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, time: '11:00', duration_min: 30 })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    if (!f.topic.trim()) return toast('What is the meeting about?', true)
    const starts = new Date(`${f.date}T${f.time}`)
    if (isNaN(starts) || starts < new Date()) return toast('Pick a time in the future', true)
    setBusy(true)
    const { error } = await sb.from('fcw_meetings').insert({
      client_id: clientId, topic: f.topic.trim(), agenda: f.agenda, starts_at: starts.toISOString(), duration_min: +f.duration_min,
      status: isAdmin ? 'confirmed' : 'requested', created_by: uid,
    })
    setBusy(false)
    if (report(error, isAdmin ? 'Meeting scheduled' : 'Request sent — FCW will confirm')) { setF({ ...f, topic: '', agenda: '' }); onDone() }
  }
  return (
    <form className="card stack" onSubmit={save}>
      <h2>{isAdmin ? 'Schedule a meeting' : 'Request a meeting'}</h2>
      <label className="f">Topic<input className="input" value={f.topic} onChange={set('topic')} placeholder="e.g. Review homepage redesign" /></label>
      <div className="grid2">
        <label className="f">Date<input className="input" type="date" value={f.date} onChange={set('date')} required /></label>
        <label className="f">Time<input className="input" type="time" value={f.time} onChange={set('time')} required step={900} /></label>
      </div>
      <label className="f">Length
        <select className="input" value={f.duration_min} onChange={set('duration_min')}>
          {[15, 30, 45, 60, 90].map((n) => <option key={n} value={n}>{n} minutes</option>)}
        </select>
      </label>
      <label className="f">Agenda<textarea className="input" value={f.agenda} onChange={set('agenda')} placeholder="What would you like to cover?" /></label>
      <button className="btn primary" disabled={busy}>{isAdmin ? 'Schedule' : 'Send request'}</button>
      {!isAdmin && <p className="small muted" style={{ margin: 0 }}>FCW will confirm this time or suggest another one in Messages.</p>}
    </form>
  )
}

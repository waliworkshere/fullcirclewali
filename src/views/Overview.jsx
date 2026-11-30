import React from 'react'
import { useBalances, money } from './Invoices.jsx'
import { useApp, useRows, Chip, REQ_STATUS, MEET_STATUS, TASK_STATUS, ago, fmtDate, fmtDateTime, Empty, Icon, safeUrl } from '../lib.jsx'

const OPEN = ['submitted', 'in_progress', 'review']

export default function Overview() {
  const { client, clientId, isAdmin, clients, go, setClientId } = useApp()
  const [reqs] = useRows('fcw_requests', clientId || null, { order: 'updated_at' })
  const [tasks] = useRows('fcw_tasks', clientId || null)
  const [meets] = useRows('fcw_meetings', clientId || null, { order: 'starts_at', asc: true })
  const name = (id) => clients.find((c) => c.id === id)?.company || ''
  const balances = useBalances(clientId)
  const balList = Object.entries(balances).filter(([, b]) => b.due > 0.0005)

  const open = reqs.filter((r) => OPEN.includes(r.status))
  const drafts = reqs.filter((r) => r.status === 'draft')
  const done = reqs.filter((r) => r.status === 'done')
  const upcoming = meets.filter((m) => ['requested', 'confirmed'].includes(m.status) && new Date(m.starts_at) > Date.now() - 3600e3)
  const openTasks = tasks.filter((t) => t.status !== 'done')
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const site = safeUrl(client?.site_url)

  return (
    <>
      <section className="welcome">
        <img className="arcs" src="/fcw-mark-light.png" alt="" />
        <div>
          <div className="small" style={{ color: '#a9a8a2', fontWeight: 600 }}>{greet}{isAdmin ? ', FCW team' : ''}</div>
          <h1>{client ? client.company : 'All clients'}<span>.</span></h1>
          <p>
            {isAdmin
              ? `${reqs.filter((r) => r.status === 'submitted').length} new request(s) waiting for review, ${open.length} open in total.`
              : 'Mark anything on your site you want changed, send it to us, and follow it here until it is live.'}
          </p>
        </div>
        <div className="row">
          {client && <button className="btn primary" onClick={() => go('site')}><Icon n="pin" /> {isAdmin ? 'Open site markup' : 'Mark up my site'}</button>}
          {client && <button className="btn" onClick={() => go('messages')}>Message {isAdmin ? 'client' : 'FCW'}</button>}
          {site && <a className="btn ghost" style={{ color: 'var(--bone)' }} href={site} target="_blank" rel="noreferrer"><Icon n="ext" size={16} /> Visit site</a>}
        </div>
      </section>

      <div className="stats">
        <div className="stat hero"><div className="n">{open.length}</div><div className="l">Open requests</div></div>
        <div className="stat"><div className="n">{open.filter((r) => r.status === 'in_progress').length}</div><div className="l">Being worked on</div></div>
        <div className="stat"><div className="n">{done.length}</div><div className="l">Completed</div></div>
        <div className="stat"><div className="n">{openTasks.length}</div><div className="l">Open tasks</div></div>
        <div className="stat dark"><div className="n">{drafts.length}</div><div className="l">{isAdmin ? 'Client drafts (unsent)' : 'Drafts not sent yet'}</div></div>
      </div>

      {balList.length > 0 && (
        <div className="balbar">
          <span className="muted small" style={{ fontWeight: 500 }}>{isAdmin ? 'Outstanding balance' : 'Balance to pay'}</span>
          <span className="amt">{balList.map(([c, b]) => money(b.due, c)).join('  ·  ')}</span>
          {balList.some(([, b]) => b.overdue > 0) && <span className="over">Some of this is overdue</span>}
          <span className="grow" />
          <button className="btn dark" onClick={() => go('invoices')}>{isAdmin ? 'View invoices' : 'View & pay'}</button>
        </div>
      )}

      {isAdmin && !clientId && (
        <section className="card">
          <div className="spread" style={{ marginBottom: 8 }}><h2>Clients</h2><button className="btn sm" onClick={() => go('clients')}>Manage</button></div>
          {clients.length === 0 ? (
            <Empty title="No clients yet"><button className="btn primary" onClick={() => go('clients')}>Add your first client</button></Empty>
          ) : (
            <table className="tbl">
              <thead><tr><th>Company</th><th>New</th><th>Open</th><th>Open tasks</th><th>Next meeting</th></tr></thead>
              <tbody>
                {clients.filter((c) => c.status !== 'archived').map((c) => {
                  const mine = reqs.filter((r) => r.client_id === c.id)
                  const nm = upcoming.find((m) => m.client_id === c.id)
                  return (
                    <tr key={c.id} className="click" onClick={() => setClientId(c.id)}>
                      <td><b>{c.company}</b></td>
                      <td>{mine.filter((r) => r.status === 'submitted').length || '—'}</td>
                      <td>{mine.filter((r) => OPEN.includes(r.status)).length || '—'}</td>
                      <td>{tasks.filter((t) => t.client_id === c.id && t.status !== 'done').length || '—'}</td>
                      <td className="nowrap">{nm ? fmtDateTime(nm.starts_at) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      <div className="cols">
        <section className="card">
          <div className="spread" style={{ marginBottom: 6 }}><h2>Latest on your changes</h2><button className="btn sm" onClick={() => go('requests')}>All requests</button></div>
          {reqs.filter((r) => r.status !== 'draft').length === 0 ? (
            <Empty title="Nothing sent yet">
              <span>Open your site, click where you want a change and describe it.</span>
              {client && <button className="btn primary" onClick={() => go('site')}>Start marking up</button>}
            </Empty>
          ) : (
            <div className="list">
              {reqs.filter((r) => r.status !== 'draft').slice(0, 8).map((r) => (
                <div key={r.id} className="li" onClick={() => go('requests?' + r.id)}>
                  <div className="grow">
                    <div className="t">{r.title}</div>
                    <div className="small muted">{!clientId && name(r.client_id) + ' · '}{r.category} · updated {ago(r.updated_at)}</div>
                  </div>
                  <Chip k={r.status}>{REQ_STATUS[r.status]}</Chip>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="spread" style={{ marginBottom: 6 }}><h2>Meetings</h2><button className="btn sm" onClick={() => go('meetings')}>Book</button></div>
            {upcoming.length === 0 ? <p className="muted" style={{ margin: 0 }}>No meetings coming up.</p> : (
              <div className="list">
                {upcoming.slice(0, 4).map((m) => (
                  <div key={m.id} className="li" onClick={() => go('meetings')}>
                    <div className="grow"><div className="t">{m.topic}</div><div className="small muted">{fmtDateTime(m.starts_at)}{!clientId && ' · ' + name(m.client_id)}</div></div>
                    <Chip k={m.status}>{MEET_STATUS[m.status]}</Chip>
                  </div>
                ))}
              </div>
            )}
          </section>
          <section className="card">
            <div className="spread" style={{ marginBottom: 6 }}><h2>Tasks</h2><button className="btn sm" onClick={() => go('tasks')}>Open board</button></div>
            {openTasks.length === 0 ? <p className="muted" style={{ margin: 0 }}>No open tasks.</p> : (
              <div className="list">
                {openTasks.slice(0, 5).map((t) => (
                  <div key={t.id} className="li" onClick={() => go('tasks')}>
                    <div className="grow"><div className="t">{t.title}</div><div className="small muted">{t.due_date ? 'Due ' + fmtDate(t.due_date) : 'No due date'}{!clientId && ' · ' + name(t.client_id)}</div></div>
                    <Chip k={t.status}>{TASK_STATUS[t.status]}</Chip>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

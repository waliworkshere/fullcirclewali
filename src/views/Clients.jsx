import React, { useEffect, useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, Chip, Modal, report, toast, safeUrl, Empty, Icon, useConfirm } from '../lib.jsx'
import { SNIPPET } from './LiveSite.jsx'

export default function Clients() {
  const { clients, reloadClients, setClientId, go } = useApp()
  const [members, reloadMembers] = useRows('fcw_members', null, { order: 'email', asc: true })
  const [admins, reloadAdmins] = useRows('fcw_admins', null, { order: 'email', asc: true })
  const [editing, setEditing] = useState(null)
  const [adminEmail, setAdminEmail] = useState('')
  const [ask, confirmEl] = useConfirm()

  const addAdmin = async (e) => {
    e.preventDefault()
    const em = adminEmail.trim().toLowerCase()
    if (!em.includes('@')) return toast('Enter an email', true)
    const { error } = await sb.from('fcw_admins').insert({ email: em })
    if (report(error, 'Team member added')) { setAdminEmail(''); reloadAdmins() }
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>Clients &amp; access</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: '64ch' }}>
            Add a client, then add the email addresses that may sign in for them. They create their own password on the sign-in page under “New here”.
          </p>
        </div>
        <button className="btn primary" onClick={() => setEditing({})}><Icon n="plus" /> New client</button>
      </div>

      <section className="card" style={{ padding: 8 }}>
        {clients.length === 0 ? (
          <Empty title="No clients yet"><button className="btn primary" onClick={() => setEditing({})}>Add your first client</button></Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Company</th><th>Website</th><th>People who can sign in</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.company}</b>{c.contact_name && <div className="small muted">{c.contact_name}{c.phone ? ' · ' + c.phone : ''}</div>}</td>
                  <td>{safeUrl(c.site_url) ? <a href={safeUrl(c.site_url)} target="_blank" rel="noreferrer" className="small">{c.site_url}</a> : <span className="muted">—</span>}</td>
                  <td className="small">{members.filter((m) => m.client_id === c.id).map((m) => m.email).join(', ') || <span className="muted">Nobody yet</span>}</td>
                  <td><Chip k={c.status === 'active' ? 'done' : 'draft'}>{c.status}</Chip></td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <button className="btn sm" onClick={() => { setClientId(c.id); go('overview') }}>Open</button>
                      <button className="btn sm dark" onClick={() => setEditing(c)}>Edit</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card stack" style={{ maxWidth: 640 }}>
        <h2>FCW team</h2>
        <p className="muted small" style={{ margin: 0 }}>Team members see every client, can update statuses and reply as FCW.</p>
        <div className="list">
          {admins.map((a) => (
            <div key={a.email} className="li" style={{ cursor: 'default' }}>
              <span className="grow">{a.email}</span>
              {admins.length > 1 && <button className="btn ghost sm danger" onClick={() => ask(`Remove ${a.email} from the FCW team?`, async () => {
                const { error } = await sb.from('fcw_admins').delete().eq('email', a.email)
                if (report(error, 'Removed')) reloadAdmins()
              })}>Remove</button>}
            </div>
          ))}
        </div>
        <form className="row" onSubmit={addAdmin}>
          <input className="input grow" type="email" placeholder="teammate@fullcirclewali.com" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
          <button className="btn dark">Add to team</button>
        </form>
      </section>

      {editing && (
        <ClientForm c={editing} members={members.filter((m) => m.client_id === editing.id)}
          onClose={() => setEditing(null)} onDone={() => { reloadClients(); reloadMembers() }} />
      )}
      {confirmEl}
    </>
  )
}

function ClientForm({ c, members, onClose, onDone }) {
  const isNew = !c.id
  const [f, setF] = useState({ company: c.company || '', site_url: c.site_url || '', contact_name: c.contact_name || '', phone: c.phone || '', plan: c.plan || 'Care plan', notes: c.notes || '', status: c.status || 'active' })
  const [id, setId] = useState(c.id)
  const [email, setEmail] = useState('')
  const [list, setList] = useState(members)
  useEffect(() => setList(members), [members])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    if (!f.company.trim()) return toast('Company name is required', true)
    const row = { ...f, company: f.company.trim(), site_url: safeUrl(f.site_url) || null }
    if (id) {
      const { error } = await sb.from('fcw_clients').update(row).eq('id', id)
      if (report(error, 'Client saved')) { onDone(); onClose() }
    } else {
      const { data, error } = await sb.from('fcw_clients').insert(row).select('id').single()
      if (report(error, 'Client created — now add who can sign in')) { setId(data.id); onDone() }
    }
  }
  const addMember = async (e) => {
    e.preventDefault()
    const em = email.trim().toLowerCase()
    if (!em.includes('@')) return toast('Enter a valid email', true)
    const { error } = await sb.from('fcw_members').insert({ client_id: id, email: em })
    if (report(error, `${em} can now sign in`)) { setEmail(''); setList([...list, { client_id: id, email: em }]); onDone() }
  }
  const removeMember = async (em) => {
    const { error } = await sb.from('fcw_members').delete().eq('client_id', id).eq('email', em)
    if (report(error, 'Access removed')) { setList(list.filter((m) => m.email !== em)); onDone() }
  }

  return (
    <Modal title={isNew && !id ? 'New client' : f.company || 'Client'} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="grid2">
          <label className="f">Company<input className="input" value={f.company} onChange={set('company')} required /></label>
          <label className="f">Website<input className="input" value={f.site_url} onChange={set('site_url')} placeholder="https://client.com" /></label>
          <label className="f">Main contact<input className="input" value={f.contact_name} onChange={set('contact_name')} /></label>
          <label className="f">Phone / WhatsApp<input className="input" value={f.phone} onChange={set('phone')} /></label>
          <label className="f">Plan<input className="input" value={f.plan} onChange={set('plan')} /></label>
          <label className="f">Status
            <select className="input" value={f.status} onChange={set('status')}>
              <option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived (hidden)</option>
            </select>
          </label>
        </div>
        <label className="f">Notes (the client can see these too)<textarea className="input" value={f.notes} onChange={set('notes')} /></label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button className="btn primary">{id ? 'Save client' : 'Create client'}</button>
        </div>
      </form>

      {id && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
          <h3>Who can sign in for this client</h3>
          {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>Add at least one email. They sign up at this portal with that exact address.</p>}
          {list.map((m) => (
            <div key={m.email} className="spread"><span>{m.email}</span><button className="btn ghost sm danger" onClick={() => removeMember(m.email)}>Remove</button></div>
          ))}
          <form className="row" onSubmit={addMember}>
            <input className="input grow" type="email" placeholder="client@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn dark">Give access</button>
          </form>
          <p className="small muted" style={{ margin: 0 }}>Send them this link and ask them to choose “New here”: <b>{location.origin}</b></p>
        </div>
      )}
      {id && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
          <h3>Optional: exact-dot snippet for their website</h3>
          <p className="small muted" style={{ margin: 0 }}>Marking works without it. Paste this once before <code>&lt;/body&gt;</code> on every page and dots will stick to the exact element and follow scrolling. Visitors never see it.</p>
          <pre className="code">{SNIPPET}</pre>
        </div>
      )}
    </Modal>
  )
}

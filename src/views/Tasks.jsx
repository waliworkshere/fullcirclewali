import React, { useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, Chip, Modal, fmtDate, TASK_STATUS, PRIORITIES, cap, report, toast, Icon, useConfirm } from '../lib.jsx'

const ORDER = ['todo', 'doing', 'done']

export default function Tasks() {
  const { clientId, clients, isAdmin, session } = useApp()
  const [tasks, reload] = useRows('fcw_tasks', clientId || null)
  const [editing, setEditing] = useState(null) // task or {} for new
  const [ask, confirmEl] = useConfirm()
  const name = (id) => clients.find((c) => c.id === id)?.company || ''
  const canChange = (t) => isAdmin || t.created_by === session.user.id

  const move = async (t, dir) => {
    const next = ORDER[ORDER.indexOf(t.status) + dir]
    if (!next) return
    const { error } = await sb.from('fcw_tasks').update({ status: next }).eq('id', t.id)
    if (report(error)) reload()
  }
  const overdue = (t) => t.due_date && t.status !== 'done' && new Date(t.due_date + 'T23:59:59') < new Date()

  return (
    <>
      <div className="head">
        <div>
          <h1>{isAdmin ? 'Task board' : 'Tasks for FCW'}</h1>
          <p className="muted" style={{ margin: '8px 0 0', maxWidth: '60ch' }}>
            {isAdmin ? 'Everything clients have asked of you, plus your own to-dos.' : 'Bigger jobs that aren\'t a single spot on the page — a new page, a campaign, an audit. Add them here and we\'ll move them along.'}
          </p>
        </div>
        {clientId && <button className="btn primary" onClick={() => setEditing({})}><Icon n="plus" /> New task</button>}
      </div>

      <div className="board">
        {ORDER.map((s) => {
          const col = tasks.filter((t) => t.status === s).sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
          return (
            <section key={s} className="colm">
              <h3>{TASK_STATUS[s]} <span className="muted small">{col.length}</span></h3>
              {col.length === 0 && <p className="small muted" style={{ margin: '4px' }}>Nothing here.</p>}
              {col.map((t) => (
                <article key={t.id} className="tcard">
                  <div className="spread" style={{ alignItems: 'start' }}>
                    <b style={{ flex: 1 }}>{t.title}</b>
                    {['high', 'urgent'].includes(t.priority) && <Chip k={t.priority}>{cap(t.priority)}</Chip>}
                  </div>
                  {t.details && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{t.details}</div>}
                  <div className="small muted">
                    {!clientId && name(t.client_id) + ' · '}
                    {t.due_date ? <span style={overdue(t) ? { color: 'var(--verm-ink)', fontWeight: 600 } : null}>Due {fmtDate(t.due_date)}{overdue(t) ? ' · overdue' : ''}</span> : 'No due date'}
                  </div>
                  {canChange(t) && (
                    <div className="row" style={{ gap: 6 }}>
                      {s !== 'todo' && <button className="btn sm" onClick={() => move(t, -1)} aria-label="Move back">←</button>}
                      {s !== 'done' && <button className="btn sm dark" onClick={() => move(t, 1)}>{s === 'todo' ? 'Start' : 'Mark done'} →</button>}
                      <span className="grow" />
                      <button className="btn ghost sm" onClick={() => setEditing(t)}>Edit</button>
                      <button className="btn ghost sm danger" onClick={() => ask(`Delete “${t.title}”?`, async () => {
                        const { error } = await sb.from('fcw_tasks').delete().eq('id', t.id)
                        if (report(error, 'Task deleted')) reload()
                      })}>Delete</button>
                    </div>
                  )}
                </article>
              ))}
            </section>
          )
        })}
      </div>
      {!clientId && isAdmin && <p className="small muted" style={{ margin: 0 }}>Pick a client in the sidebar to add a task for them.</p>}
      {editing && <TaskForm task={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload() }} />}
      {confirmEl}
    </>
  )
}

function TaskForm({ task, onClose, onDone }) {
  const { clientId, session } = useApp()
  const isNew = !task.id
  const [f, setF] = useState({ title: task.title || '', details: task.details || '', due_date: task.due_date || '', priority: task.priority || 'normal' })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return toast('Add a title', true)
    const row = { ...f, title: f.title.trim(), due_date: f.due_date || null }
    const { error } = isNew
      ? await sb.from('fcw_tasks').insert({ ...row, client_id: clientId, created_by: session.user.id })
      : await sb.from('fcw_tasks').update(row).eq('id', task.id)
    if (report(error, isNew ? 'Task added' : 'Task saved')) onDone()
  }
  return (
    <Modal title={isNew ? 'New task' : 'Edit task'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="f">Task<input className="input" autoFocus value={f.title} onChange={set('title')} placeholder="e.g. Build a Ramadan offers page" /></label>
        <label className="f">Details<textarea className="input" value={f.details} onChange={set('details')} /></label>
        <div className="grid2">
          <label className="f">Due date<input className="input" type="date" value={f.due_date} onChange={set('due_date')} /></label>
          <label className="f">Priority<select className="input" value={f.priority} onChange={set('priority')}>{PRIORITIES.map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select></label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{isNew ? 'Add task' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}

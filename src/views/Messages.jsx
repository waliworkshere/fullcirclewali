import React, { useEffect, useRef, useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, report, fmtDateTime, Empty } from '../lib.jsx'

export default function Messages() {
  const { client, isAdmin } = useApp()
  return (
    <>
      <div className="head">
        <div>
          <div className="eyebrow">{client?.company}</div>
          <h1>{isAdmin ? `Chat with ${client?.company}` : 'Message the FCW team'}</h1>
        </div>
      </div>
      <Thread clientId={client.id} />
    </>
  )
}

export function Thread({ clientId, requestId, compact }) {
  const { session, isAdmin, go } = useApp()
  const [all, reload] = useRows('fcw_messages', clientId, { order: 'created_at', asc: true })
  const [reqs] = useRows('fcw_requests', clientId, { enabled: !requestId })
  const msgs = requestId ? all.filter((m) => m.request_id === requestId) : all
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef(null)

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
    if (!requestId) {
      try {
        const seen = JSON.parse(localStorage.getItem('fcw.seen') || '{}')
        seen[clientId] = Date.now()
        localStorage.setItem('fcw.seen', JSON.stringify(seen))
        window.dispatchEvent(new Event('fcw-seen'))
      } catch {}
    }
  }, [msgs.length, clientId, requestId])

  const send = async (e) => {
    e?.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    const { error } = await sb.from('fcw_messages').insert({ client_id: clientId, request_id: requestId || null, body })
    setBusy(false)
    if (report(error)) { setText(''); reload() }
  }
  const title = (id) => reqs.find((r) => r.id === id)?.title

  return (
    <div className="chat" style={compact ? { height: 'auto', minHeight: 0, maxHeight: 520 } : null}>
      <div className="msgs" ref={box} style={compact ? { minHeight: 160, maxHeight: 380 } : null}>
        {msgs.length === 0 ? (
          compact ? <p className="muted small" style={{ margin: 'auto' }}>No comments yet — ask a question or add more detail.</p>
            : <Empty title="Start the conversation">{isAdmin ? 'Say hello to your client.' : 'Ask us anything about your site — we usually reply the same working day.'}</Empty>
        ) : msgs.map((m) => {
          const me = m.sender_id === session.user.id
          return (
            <div key={m.id} className={'msg ' + (me ? 'me' : 'them') + (m.from_fcw ? ' fcw' : '')}>
              {!requestId && m.request_id && (
                <div className="re" style={{ cursor: 'pointer' }} onClick={() => go('requests?' + m.request_id)}>Re: {title(m.request_id) || 'a change request'}</div>
              )}
              {m.body}
              <div className="meta">{me ? 'You' : m.from_fcw ? 'FCW team' : m.sender_email} · {fmtDateTime(m.created_at)}</div>
            </div>
          )
        })}
      </div>
      <form className="composer" onSubmit={send}>
        <textarea className="input grow" rows={1} value={text} placeholder={compact ? "Add a comment…" : "Write a message…  (Enter to send, Shift+Enter for a new line)"}
          onChange={(e) => setText(e.target.value)} aria-label="Message"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <button className="btn primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  )
}

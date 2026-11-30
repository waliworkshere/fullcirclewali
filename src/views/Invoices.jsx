import React, { useMemo, useState } from 'react'
import { sb } from '../supabase.js'
import { useApp, useRows, Chip, Modal, Drawer, report, toast, fmtDate, Empty, Icon, useConfirm, safeUrl } from '../lib.jsx'

export const CURRENCIES = ['OMR', 'USD', 'GBP', 'EUR', 'AED', 'SAR']
const PAYPAL_CUR = ['USD', 'GBP', 'EUR']
const DEC = { OMR: 3 }
export const money = (n, cur = 'OMR') =>
  `${cur} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: DEC[cur] ?? 2, maximumFractionDigits: DEC[cur] ?? 2 })}`
const today = () => new Date().toISOString().slice(0, 10)
const isPaypal = (u) => { try { return /(^|\.)paypal\.(com|me)$/i.test(new URL(u).hostname) } catch { return false } }

// Paid / partly paid / overdue are worked out from payments, not stored.
export function invoiceState(inv, payments) {
  const paid = payments.filter((p) => p.invoice_id === inv.id).reduce((s, p) => s + Number(p.amount), 0)
  const due = Math.max(0, Number(inv.amount) - paid)
  let st = inv.status
  if (st === 'sent') {
    if (due <= 0.0005) st = 'paid'
    else if (inv.due_date && inv.due_date < today()) st = 'overdue'
    else if (paid > 0) st = 'partial'
    else st = 'unpaid'
  }
  return { paid, due, st }
}
const ST = { draft: ['Draft', 'draft'], unpaid: ['Unpaid', 'submitted'], partial: ['Part paid', 'in_progress'], overdue: ['Overdue', 'urgent'], paid: ['Paid', 'done'], void: ['Void', 'declined'] }

// Balance per currency across sent invoices.
export function useBalances(clientId) {
  const [invoices] = useRows('fcw_invoices', clientId || null, { order: 'issue_date' })
  const [payments] = useRows('fcw_payments', clientId || null, { order: 'paid_on' })
  return useMemo(() => {
    const by = {}
    invoices.filter((i) => i.status === 'sent').forEach((i) => {
      const s = invoiceState(i, payments)
      const b = (by[i.currency] ||= { billed: 0, paid: 0, due: 0, overdue: 0 })
      b.billed += Number(i.amount); b.paid += s.paid; b.due += s.due
      if (s.st === 'overdue') b.overdue += s.due
    })
    return by
  }, [invoices, payments])
}

export default function Invoices() {
  const { clientId, clients, isAdmin } = useApp()
  const [invoices, reload] = useRows('fcw_invoices', clientId || null, { order: 'issue_date' })
  const [payments, reloadPay] = useRows('fcw_payments', clientId || null, { order: 'paid_on' })
  const [editing, setEditing] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [filter, setFilter] = useState('all')
  const balances = useBalances(clientId)
  const name = (id) => clients.find((c) => c.id === id)?.company || ''

  const rows = invoices
    .map((i) => ({ ...i, ...invoiceState(i, payments) }))
    .filter((i) => filter === 'all' || (filter === 'open' ? ['unpaid', 'partial', 'overdue'].includes(i.st) : i.st === filter))
  const curs = Object.keys(balances)
  const open = invoices.find((i) => i.id === openId)

  return (
    <>
      <div className="head">
        <div>
          <h1>Invoices &amp; balance</h1>
          <p className="muted" style={{ margin: '8px 0 0' }}>{isAdmin ? 'Bill clients, attach PayPal links and record payments.' : 'What you owe, what you’ve paid, and a link to pay each invoice.'}</p>
        </div>
        {isAdmin && clientId && <button className="btn primary" onClick={() => setEditing({})}><Icon n="plus" /> New invoice</button>}
      </div>

      <section className="statement" aria-label="Balance">
        <div className="due">
          <div className="lbl">{isAdmin ? (clientId ? 'Outstanding balance' : 'Outstanding across all clients') : 'Your balance due'}</div>
          {curs.length === 0 ? <div className="amt">{money(0, 'OMR')}</div> : curs.map((c) => <div key={c} className="amt">{money(balances[c].due, c)}</div>)}
          {curs.some((c) => balances[c].overdue > 0) && (
            <div className="sub">{curs.filter((c) => balances[c].overdue > 0).map((c) => money(balances[c].overdue, c)).join(' · ')} overdue</div>
          )}
        </div>
        <div className="st-side">
          {(curs.length ? curs : ['OMR']).map((c) => (
            <React.Fragment key={c}>
              <div><span>Total billed{curs.length > 1 ? ` (${c})` : ''}</span><b>{money(balances[c]?.billed, c)}</b></div>
              <div><span>Paid so far{curs.length > 1 ? ` (${c})` : ''}</span><b>{money(balances[c]?.paid, c)}</b></div>
            </React.Fragment>
          ))}
          <div><span>Open invoices</span><b>{invoices.map((i) => invoiceState(i, payments)).filter((x) => ['unpaid', 'partial', 'overdue'].includes(x.st)).length}</b></div>
        </div>
      </section>

      <div className="filters">
        {[['all', 'All'], ['open', 'To pay'], ['overdue', 'Overdue'], ['paid', 'Paid'], ...(isAdmin ? [['draft', 'Drafts']] : [])].map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>

      <section className="card" style={{ padding: 8 }}>
        {rows.length === 0 ? (
          <Empty title="No invoices here">{isAdmin && !clientId ? 'Pick a client in the sidebar to create an invoice.' : isAdmin ? 'Create the first invoice for this client.' : 'Nothing to pay right now.'}</Empty>
        ) : (
          <table className="tbl">
            <thead><tr><th>Invoice</th>{!clientId && <th>Client</th>}<th>Issued</th><th>Due</th><th style={{ textAlign: 'right' }}>Amount</th><th style={{ textAlign: 'right' }}>Balance</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="click" onClick={() => setOpenId(i.id)}>
                  <td><b>{i.number}</b><div className="small muted">{i.title}</div></td>
                  {!clientId && <td>{name(i.client_id)}</td>}
                  <td className="nowrap small">{fmtDate(i.issue_date)}</td>
                  <td className="nowrap small">{i.due_date ? fmtDate(i.due_date) : '—'}</td>
                  <td className="nowrap" style={{ textAlign: 'right' }}>{money(i.amount, i.currency)}</td>
                  <td className="nowrap" style={{ textAlign: 'right', fontWeight: 600 }}>{i.st === 'void' || i.st === 'draft' ? '—' : money(i.due, i.currency)}</td>
                  <td><Chip k={ST[i.st][1]}>{ST[i.st][0]}</Chip></td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {i.due > 0 && i.st !== 'void' && i.st !== 'draft' && safeUrl(i.pay_url) && (
                      <a className="btn sm primary" href={safeUrl(i.pay_url)} target="_blank" rel="noreferrer">{isPaypal(i.pay_url) ? 'Pay with PayPal' : 'Pay now'}</a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {open && <InvoiceDrawer inv={open} payments={payments.filter((p) => p.invoice_id === open.id)} company={name(open.client_id)}
        onClose={() => setOpenId(null)} onEdit={() => { setEditing(open); setOpenId(null) }} reload={() => { reload(); reloadPay() }} />}
      {editing && <InvoiceForm inv={editing} count={invoices.length} onClose={() => setEditing(null)} onDone={(id) => { setEditing(null); reload(); setOpenId(id) }} />}
    </>
  )
}

function InvoiceDrawer({ inv, payments, company, onClose, onEdit, reload }) {
  const { isAdmin } = useApp()
  const { paid, due, st } = invoiceState(inv, payments)
  const [pay, setPay] = useState(null)
  const [ask, confirmEl] = useConfirm()
  const items = Array.isArray(inv.items) ? inv.items : []

  const setStatus = async (status, msg) => {
    const { error } = await sb.from('fcw_invoices').update({ status }).eq('id', inv.id)
    if (report(error, msg)) reload()
  }
  const savePayment = async (e) => {
    e.preventDefault()
    const amount = Number(pay.amount)
    if (!(amount > 0)) return toast('Enter the amount received', true)
    const { error } = await sb.from('fcw_payments').insert({ invoice_id: inv.id, client_id: inv.client_id, amount, paid_on: pay.paid_on, method: pay.method, reference: pay.reference || null })
    if (report(error, 'Payment recorded')) { setPay(null); reload() }
  }
  const tellFcw = async () => {
    const { error } = await sb.from('fcw_messages').insert({ client_id: inv.client_id, body: `I've paid invoice ${inv.number} (${money(due, inv.currency)}). Please confirm when you receive it.` })
    if (report(error, 'FCW has been notified')) onClose()
  }

  return (
    <Drawer title={`Invoice ${inv.number}`} onClose={onClose}>
      <div className="spread">
        <Chip k={ST[st][1]}>{ST[st][0]}</Chip>
        <button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="invoice">
        <div className="spread" style={{ alignItems: 'start' }}>
          <img src="/fcw-logo-dark.png" alt="FullCircleWali" style={{ width: 150 }} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: 'var(--display)', fontWeight: 800, fontSize: 26, letterSpacing: '-.03em' }}>{inv.number}</div>
            <div className="small muted">Issued {fmtDate(inv.issue_date)}{inv.due_date ? ` · due ${fmtDate(inv.due_date)}` : ''}</div>
          </div>
        </div>
        <div><div className="small muted">Billed to</div><b>{company}</b></div>
        <div><b>{inv.title}</b>{inv.notes && <div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{inv.notes}</div>}</div>
        {items.length > 0 && (
          <table className="tbl">
            <thead><tr><th>Item</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>Price</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
            <tbody>{items.map((it, k) => (
              <tr key={k}><td>{it.desc}</td><td style={{ textAlign: 'right' }}>{it.qty}</td><td className="nowrap" style={{ textAlign: 'right' }}>{money(it.price, inv.currency)}</td><td className="nowrap" style={{ textAlign: 'right' }}>{money(Number(it.qty) * Number(it.price), inv.currency)}</td></tr>
            ))}</tbody>
          </table>
        )}
        <div className="totals">
          <div><span>Total</span><b>{money(inv.amount, inv.currency)}</b></div>
          <div><span>Paid</span><span>− {money(paid, inv.currency)}</span></div>
          <div className="due"><span>Balance due</span><b>{money(due, inv.currency)}</b></div>
        </div>
      </div>

      {st !== 'void' && st !== 'draft' && due > 0 && (
        <div className="row">
          {safeUrl(inv.pay_url) ? (
            <a className="btn primary" style={{ minHeight: 48, flex: 1 }} href={safeUrl(inv.pay_url)} target="_blank" rel="noreferrer">{isPaypal(inv.pay_url) ? 'Pay with PayPal' : 'Pay now'} · {money(due, inv.currency)}</a>
          ) : !isAdmin && <span className="note" style={{ flex: 1 }}>FCW will add a payment link soon. Message us if you need bank details.</span>}
          {!isAdmin && <button className="btn" onClick={tellFcw}>I’ve paid — let FCW know</button>}
        </div>
      )}

      <div className="stack" style={{ gap: 6 }}>
        <h3>Payments</h3>
        {payments.length === 0 ? <p className="small muted" style={{ margin: 0 }}>No payments recorded yet.</p> : payments.map((p) => (
          <div key={p.id} className="spread small" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <span>{fmtDate(p.paid_on)} · {p.method}{p.reference ? ` · ${p.reference}` : ''}</span>
            <span className="row" style={{ gap: 6 }}><b>{money(p.amount, inv.currency)}</b>
              {isAdmin && <button className="btn ghost sm danger" onClick={() => ask('Delete this payment record?', async () => {
                const { error } = await sb.from('fcw_payments').delete().eq('id', p.id)
                if (report(error, 'Payment deleted')) reload()
              })}>✕</button>}
            </span>
          </div>
        ))}
      </div>

      {isAdmin && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
          <h3>FCW actions</h3>
          {pay ? (
            <form className="stack" onSubmit={savePayment}>
              <div className="grid2">
                <label className="f">Amount ({inv.currency})<input className="input" type="number" step="0.001" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} autoFocus /></label>
                <label className="f">Date<input className="input" type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></label>
                <label className="f">Method<select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{['PayPal', 'Bank transfer', 'Cash', 'Card', 'Other'].map((m) => <option key={m}>{m}</option>)}</select></label>
                <label className="f">Reference<input className="input" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} placeholder="Transaction ID" /></label>
              </div>
              <div className="row"><button type="button" className="btn" onClick={() => setPay(null)}>Cancel</button><button className="btn dark">Save payment</button></div>
            </form>
          ) : (
            <div className="row">
              {st !== 'void' && st !== 'draft' && due > 0 && <button className="btn dark" onClick={() => setPay({ amount: due.toFixed(3), paid_on: today(), method: 'PayPal', reference: '' })}>Record payment</button>}
              <button className="btn" onClick={onEdit}>Edit invoice</button>
              {inv.status === 'draft' && <button className="btn primary" onClick={() => setStatus('sent', 'Invoice sent — the client can see it now')}>Send to client</button>}
              {inv.status === 'sent' && paid === 0 && <button className="btn ghost danger" onClick={() => ask('Void this invoice? It will no longer count towards the balance.', () => setStatus('void', 'Invoice voided'))}>Void</button>}
              {inv.status === 'void' && <button className="btn ghost" onClick={() => setStatus('sent', 'Invoice restored')}>Restore</button>}
            </div>
          )}
        </div>
      )}
      {confirmEl}
    </Drawer>
  )
}

function InvoiceForm({ inv, count, onClose, onDone }) {
  const { clientId } = useApp()
  const isNew = !inv.id
  const due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)
  const [f, setF] = useState({
    number: inv.number || `FCW-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`,
    title: inv.title || '', currency: inv.currency || 'OMR', issue_date: inv.issue_date || today(), due_date: inv.due_date ?? due,
    pay_url: inv.pay_url || '', notes: inv.notes || '', status: inv.status || 'sent',
  })
  const [items, setItems] = useState(Array.isArray(inv.items) && inv.items.length ? inv.items : [{ desc: '', qty: 1, price: '' }])
  const total = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.price) || 0), 0)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const setItem = (k, key, v) => setItems(items.map((it, j) => (j === k ? { ...it, [key]: v } : it)))

  const save = async (e) => {
    e.preventDefault()
    if (!f.title.trim()) return toast('Add what the invoice is for', true)
    const link = f.pay_url.trim()
    if (link && !/^https:\/\//i.test(link)) return toast('The payment link must start with https://', true)
    const clean = items.filter((it) => it.desc.trim() && Number(it.qty) > 0).map((it) => ({ desc: it.desc.trim(), qty: Number(it.qty), price: Number(it.price) || 0 }))
    if (!clean.length) return toast('Add at least one line item', true)
    const row = { ...f, title: f.title.trim(), due_date: f.due_date || null, pay_url: link || null, items: clean, amount: Number(total.toFixed(3)) }
    const { data, error } = isNew
      ? await sb.from('fcw_invoices').insert({ ...row, client_id: clientId }).select('id').single()
      : await sb.from('fcw_invoices').update(row).eq('id', inv.id).select('id').single()
    if (report(error, isNew ? (f.status === 'draft' ? 'Draft saved' : 'Invoice sent to client') : 'Invoice saved')) onDone(data.id)
  }

  return (
    <Modal title={isNew ? 'New invoice' : `Edit ${inv.number}`} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="grid2">
          <label className="f">Invoice number<input className="input" value={f.number} onChange={set('number')} required /></label>
          <label className="f">For<input className="input" value={f.title} onChange={set('title')} placeholder="e.g. Website care — December" /></label>
          <label className="f">Issue date<input className="input" type="date" value={f.issue_date} onChange={set('issue_date')} /></label>
          <label className="f">Due date<input className="input" type="date" value={f.due_date || ''} onChange={set('due_date')} /></label>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <div className="spread"><b>Line items</b>
            <select className="input" style={{ width: 110, minHeight: 36 }} value={f.currency} onChange={set('currency')} aria-label="Currency">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          {items.map((it, k) => (
            <div key={k} className="items-row">
              <input className="input" placeholder="Description" value={it.desc} onChange={(e) => setItem(k, 'desc', e.target.value)} aria-label="Description" />
              <input className="input" type="number" min="0" step="any" value={it.qty} onChange={(e) => setItem(k, 'qty', e.target.value)} aria-label="Quantity" />
              <input className="input" type="number" min="0" step="0.001" placeholder="Price" value={it.price} onChange={(e) => setItem(k, 'price', e.target.value)} aria-label="Unit price" />
              <button type="button" className="btn ghost sm" onClick={() => setItems(items.length > 1 ? items.filter((_, j) => j !== k) : items)} aria-label="Remove line">✕</button>
            </div>
          ))}
          <div className="spread">
            <button type="button" className="btn sm" onClick={() => setItems([...items, { desc: '', qty: 1, price: '' }])}><Icon n="plus" size={14} /> Add line</button>
            <b style={{ fontSize: 18 }}>Total {money(total, f.currency)}</b>
          </div>
        </div>

        <label className="f">PayPal invoice / payment link
          <input className="input" value={f.pay_url} onChange={set('pay_url')} placeholder="https://www.paypal.com/invoice/p/#…  or  https://paypal.me/…" />
        </label>
        {!PAYPAL_CUR.includes(f.currency) && f.pay_url && isPaypal(f.pay_url) && (
          <p className="small" style={{ margin: 0, color: 'var(--warn)' }}>PayPal doesn’t support {f.currency}. Make the PayPal invoice in USD (or GBP/EUR) for the equivalent amount — or switch this invoice to that currency so the balance matches.</p>
        )}
        <label className="f">Notes for the client<textarea className="input" value={f.notes} onChange={set('notes')} placeholder="Bank details, thank-you note…" style={{ minHeight: 70 }} /></label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <label className="row small" style={{ gap: 6, marginRight: 'auto' }}>
            <input type="checkbox" checked={f.status === 'draft'} onChange={(e) => setF({ ...f, status: e.target.checked ? 'draft' : (inv.status === 'void' ? 'void' : 'sent') })} /> Keep as draft (hidden from client)
          </label>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">{isNew ? (f.status === 'draft' ? 'Save draft' : 'Create & send') : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}

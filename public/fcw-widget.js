/*!
 * FCW Client Services — site marker widget
 * Paste once on a client site:  <script src="https://fcw-client-services.vercel.app/fcw-widget.js" defer></script>
 * It does nothing for normal visitors. It only wakes up when the site is opened inside the
 * FCW Client Services portal, which then lets the client drop marker dots on the real page.
 */
(function () {
  'use strict'
  if (window.__fcwWidget) return
  window.__fcwWidget = true
  if (window.parent === window) return // not framed: stay invisible

  var script = document.currentScript
  var PORTAL
  try { PORTAL = new URL(script && script.src).origin } catch (e) { return }

  var active = false
  var mode = 'browse'
  var pins = []
  var host, root, layer, hoverBox, tempPin
  var lastUrl = location.href
  var labels = { draft: '#1c1c1b', submitted: '#f2470f', in_progress: '#c98a00', review: '#2d5bba', done: '#2f7d4f', declined: '#8a8984' }

  function post(msg) {
    try { window.parent.postMessage(msg, PORTAL) } catch (e) {}
  }
  function hello() {
    post({ type: 'fcw:hello', url: location.href, title: document.title, w: window.innerWidth, v: 1 })
  }

  /* ---------- unique-ish CSS selector for an element ---------- */
  function esc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, '\\$&') }
  function cssPath(el) {
    if (!(el instanceof Element)) return ''
    var parts = []
    while (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement) {
      if (el.id && !/^\d|[:.]|\s/.test(el.id) && document.querySelectorAll('#' + esc(el.id)).length === 1) {
        parts.unshift('#' + esc(el.id))
        break
      }
      var tag = el.tagName.toLowerCase()
      var i = 1, sib = el
      while ((sib = sib.previousElementSibling)) if (sib.tagName === el.tagName) i++
      parts.unshift(tag + ':nth-of-type(' + i + ')')
      el = el.parentElement
    }
    if (!parts.length || parts[0].charAt(0) !== '#') parts.unshift('body')
    return parts.join(' > ')
  }
  function describe(el) {
    var t = ''
    if (el.tagName === 'IMG') t = el.getAttribute('alt') || ('image: ' + (el.currentSrc || el.src || '').split('/').pop().split('?')[0])
    else t = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
    return t.slice(0, 140)
  }

  /* ---------- UI (shadow DOM so site styles never clash) ---------- */
  function mount() {
    if (host) return
    var g = document.createElement('style')
    g.textContent = 'html.fcw-marking, html.fcw-marking * { cursor: crosshair !important; }'
    document.head.appendChild(g)
    host = document.createElement('div')
    host.id = 'fcw-review-host'
    host.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483646;'
    document.body.appendChild(host)
    root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host
    root.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.layer{position:absolute;left:0;top:0;width:0;height:0}' +
      '.pin{position:absolute;transform:translate(-50%,-50%);width:26px;height:26px;border-radius:50%;border:3px solid #fff;' +
      'box-shadow:0 3px 10px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;' +
      'font:800 12px/1 Inter,Arial,sans-serif;cursor:pointer;pointer-events:auto;transition:transform .15s}' +
      '.pin:hover{transform:translate(-50%,-50%) scale(1.15)}' +
      '.pin.focus{animation:pulse 1s ease 3}' +
      '.pin.temp{background:#f2470f;animation:drop .25s ease}' +
      '@keyframes pulse{50%{box-shadow:0 0 0 12px rgba(242,71,15,.35)}}' +
      '@keyframes drop{from{transform:translate(-50%,-120%);opacity:0}}' +
      '.hover{position:fixed;pointer-events:none;border:2px solid #f2470f;background:rgba(242,71,15,.08);border-radius:4px;' +
      'display:none;transition:all .06s;z-index:2}' +
      '.tip{position:fixed;left:50%;top:12px;transform:translateX(-50%);background:#141414;color:#fff;padding:8px 14px;border-radius:999px;' +
      'font:600 13px/1.2 Inter,Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);display:none;pointer-events:none;z-index:3}' +
      '@media (prefers-reduced-motion:reduce){.pin,.hover{transition:none;animation:none}}' +
      '</style><div class="layer"></div><div class="hover"></div><div class="tip">Click anything to mark it · Esc to stop</div>'
    layer = root.querySelector('.layer')
    hoverBox = root.querySelector('.hover')
    layer.addEventListener('click', function (e) {
      var p = e.target.closest && e.target.closest('.pin')
      if (p && p.dataset.id) { e.stopPropagation(); post({ type: 'fcw:pin', id: p.dataset.id }) }
    })
  }

  function position(p) {
    var el = null
    if (p.selector) { try { el = document.querySelector(p.selector) } catch (e) {} }
    if (el) {
      var r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        return { x: r.left + window.scrollX + (p.ox || 0) * r.width, y: r.top + window.scrollY + (p.oy || 0) * r.height }
      }
    }
    if (p.page_x != null) return { x: +p.page_x, y: +p.page_y }
    return null
  }

  // Pins are kept as live elements and only moved, so hover and pulse animations survive re-anchoring.
  var nodes = {}
  function render() {
    if (!layer) return
    var seen = {}
    pins.forEach(function (p) {
      var id = String(p.id)
      var pos = position(p)
      if (!pos) return
      seen[id] = true
      var d = nodes[id]
      if (!d) {
        d = document.createElement('div')
        d.className = 'pin'
        d.dataset.id = id
        layer.appendChild(d)
        nodes[id] = d
      }
      d.textContent = String(parseInt(p.n, 10) || '')
      d.title = String(p.title || '')
      d.style.background = labels[p.status] || '#f2470f'
      d.style.left = pos.x + 'px'
      d.style.top = pos.y + 'px'
    })
    Object.keys(nodes).forEach(function (id) {
      if (!seen[id] && id !== '__temp') { nodes[id].remove(); delete nodes[id] }
    })
    var t = nodes.__temp
    if (tempPin) {
      if (!t) { t = document.createElement('div'); t.className = 'pin temp'; t.textContent = '+'; layer.appendChild(t); nodes.__temp = t }
      t.style.left = tempPin.x + 'px'
      t.style.top = tempPin.y + 'px'
    } else if (t) { t.remove(); delete nodes.__temp }
  }

  /* ---------- marking ---------- */
  function inUi(e) { return e.composedPath && e.composedPath().indexOf(host) !== -1 }
  function onMove(e) {
    if (mode !== 'mark' || inUi(e)) { hoverBox.style.display = 'none'; return }
    var el = e.target
    if (!(el instanceof Element)) return
    var r = el.getBoundingClientRect()
    hoverBox.style.display = 'block'
    hoverBox.style.left = r.left - 2 + 'px'
    hoverBox.style.top = r.top - 2 + 'px'
    hoverBox.style.width = r.width + 4 + 'px'
    hoverBox.style.height = r.height + 4 + 'px'
  }
  function block(e) {
    if (mode !== 'mark' || inUi(e)) return
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation()
  }
  function onClick(e) {
    if (mode !== 'mark' || inUi(e)) return
    block(e)
    var el = e.target
    if (!(el instanceof Element)) return
    var r = el.getBoundingClientRect()
    var data = {
      page_url: location.href,
      page_title: document.title,
      selector: cssPath(el),
      ox: r.width ? +((e.clientX - r.left) / r.width).toFixed(4) : 0,
      oy: r.height ? +((e.clientY - r.top) / r.height).toFixed(4) : 0,
      page_x: Math.round(e.clientX + window.scrollX),
      page_y: Math.round(e.clientY + window.scrollY),
      viewport_w: window.innerWidth,
      element_text: describe(el),
      tag: el.tagName.toLowerCase(),
    }
    tempPin = { x: data.page_x, y: data.page_y }
    render()
    post({ type: 'fcw:mark', data: data, client: { x: e.clientX, y: e.clientY } })
  }
  function setMode(m) {
    mode = m === 'mark' ? 'mark' : 'browse'
    document.documentElement.classList.toggle('fcw-marking', mode === 'mark')
    if (root) root.querySelector('.tip').style.display = mode === 'mark' ? 'block' : 'none'
    if (mode !== 'mark' && hoverBox) hoverBox.style.display = 'none'
  }
  ;['pointerdown', 'mousedown', 'mouseup', 'pointerup', 'touchstart', 'submit', 'dblclick', 'auxclick'].forEach(function (t) {
    window.addEventListener(t, block, { capture: true, passive: false })
  })
  window.addEventListener('click', onClick, true)
  window.addEventListener('mousemove', function (e) { if (active) onMove(e) }, true)
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && mode === 'mark') { setMode('browse'); tempPin = null; render(); post({ type: 'fcw:mode', mode: 'browse' }) }
  }, true)
  window.addEventListener('resize', render)

  /* ---------- talk to the portal ---------- */
  window.addEventListener('message', function (e) {
    if (e.origin !== PORTAL || e.source !== window.parent) return
    var m = e.data || {}
    if (m.type === 'fcw:init') { active = true; mount(); setMode(m.mode); pins = m.pins || []; render() }
    if (!active) return
    if (m.type === 'fcw:mode') { setMode(m.mode); if (m.mode !== 'mark') { tempPin = null; render() } }
    if (m.type === 'fcw:pins') { pins = m.pins || []; render() }
    if (m.type === 'fcw:clear-temp') { tempPin = null; render() }
    if (m.type === 'fcw:focus') {
      var p = pins.filter(function (x) { return x.id === m.id })[0]
      var pos = p && position(p)
      if (pos) {
        window.scrollTo({ top: Math.max(0, pos.y - window.innerHeight / 3), behavior: 'smooth' })
        setTimeout(function () {
          var d = nodes[String(m.id)]
          if (d) { d.classList.remove('focus'); void d.offsetWidth; d.classList.add('focus') }
        }, 400)
      }
    }
    if (m.type === 'fcw:nav') {
      if (m.go === 'back') history.back()
      if (m.go === 'forward') history.forward()
      if (m.go === 'reload') location.reload()
    }
  })

  // Re-anchor pins as the page lays out, and notice single-page-app navigation.
  setInterval(function () {
    if (location.href !== lastUrl) { lastUrl = location.href; tempPin = null; pins = []; render(); hello() }
    else if (active) render()
  }, 700)

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hello)
  else hello()
  window.addEventListener('load', hello)
})()

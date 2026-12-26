// The glass itself: lenses from quick-liquid, plus the motion of the things that wear them.
// Built into ../engine.js, which ../glass.js loads only while the switch is on.
//
// The browser bends the page behind a lens by itself (backdrop-filter), so nothing is copied or redrawn while scrolling.
// Scripts only run while the mouse is on a piece of glass, and stop when it has come to rest.
import { AnimationScheduler, LiquidGlassEngine, Spring, type LiquidGlassConfig } from 'quick-liquid'

type Kind = 'bar' | 'main' | 'round' | 'play' | 'row'
type Off = () => void

const REST_ANGLE = -35
const CLEAR: Partial<LiquidGlassConfig> = {
  appearance: 'dark', backdropLuminance: 0.75, quality: 'high', dispersionMode: 'exact',
  blur: 0.4, saturation: 1.25, tint: '255, 255, 255', tintOpacity: 0.05, borderRadius: 999,
  refractionStrength: 24, bezelWidth: 17, thickness: 26, chromaticAberration: 1,
  edgeHighlight: 0.6, specularStrength: 0.14, elevation: 0.35, lightAngle: REST_ANGLE,
}

const LOOK: Record<Kind | 'drop', Partial<LiquidGlassConfig>> = {
  round: { ...CLEAR, magnification: 1.15 },
  main: { ...CLEAR, magnification: 1.1, tintOpacity: 0.4, edgeHighlight: 0.35, specularStrength: 0.08 },
  play: { ...CLEAR, magnification: 1.2 },
  // Over titles printed on posters
  row: { ...CLEAR, chromaticAberration: 0.5, blur: 1.2, refractionStrength: 18, bezelWidth: 14, edgeHighlight: 0.3, specularStrength: 0.05, tint: '20, 20, 32', tintOpacity: 0.2 },
  // Page text scrolls under it
  bar: {
    ...CLEAR, quality: 'high', borderRadius: 24, blur: 5, saturation: 1.9, tint: '24, 24, 37', tintOpacity: 0.38,
    refractionStrength: 30, bezelWidth: 22, edgeHighlight: 0.12, specularStrength: 0,
  },
  // The drop that slides to the button under the mouse
  drop: { ...CLEAR, blur: 0, saturation: 1.4, magnification: 1.25, tintOpacity: 0.16, edgeHighlight: 0.5, refractionStrength: 10, bezelWidth: 12, elevation: 0.2 },
}

// Only Chromium can bend a backdrop. Elsewhere the lenses are lightly frosted instead.
const BENDS = 'chrome' in window || 'userAgentData' in navigator
const look = (kind: Kind | 'drop'): Partial<LiquidGlassConfig> => ({
  ...LOOK[kind],
  ...(kind === 'main' && { tint: accent() }),
  ...(!BENDS && { refractionMode: 'css', blur: Math.max(4, LOOK[kind].blur!) }),
})

const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '238, 153, 160'
const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))

/** A lens in its own element, so that what Jellyfin put into the button stays untouched. */
function plate(kind: Kind | 'drop') {
  const el = document.createElement('span')
  el.className = 'jf-plate jf-plate-' + kind
  el.setAttribute('aria-hidden', 'true')
  el.innerHTML = '<span class="ql-content"></span>'
  let glass: LiquidGlassEngine | null = null
  return {
    el,
    /** Puts the lens into `host`. The lens is ground only once and then moves along. */
    into(host: HTMLElement) {
      // Lenses only see what is painted before them: the drop comes after the lens it slides on.
      const below = kind === 'drop' && host.querySelector(':scope > .jf-plate')
      if (below) below.after(el)
      else host.prepend(el)
      glass ??= new LiquidGlassEngine(el, look(kind))
    },
    /** Turns the light on the rim. */
    light(angle: number) {
      glass?.updateConfig({ lightAngle: angle })
    },
    off() {
      glass?.destroy()
      glass = null
      el.remove()
    },
  }
}

/** Springs that call `draw` until they rest. */
function springs(values: Record<string, [number, 'bouncy' | 'snappy' | 'liquidSplit']>, draw: (s: Record<string, Spring>) => void) {
  const all: Record<string, Spring> = {}
  for (const k in values) all[k] = new Spring(...values[k])
  const loop = AnimationScheduler.shared()
  let id: number | null = null
  return {
    all,
    to(targets: Record<string, number>) {
      for (const k in targets) all[k].setTarget(targets[k])
      id ??= loop.schedule((now) => {
        let moving = false
        for (const k in all) moving = all[k].tick(now) || moving
        draw(all)
        if (!moving) id = null
        return moving
      })
    },
    stop() {
      if (id !== null) loop.cancel(id)
      id = null
    },
  }
}

/** Swells under the mouse, leans and stretches towards it, gives way to a press and wobbles back. */
function alive(host: HTMLElement, lens: ReturnType<typeof plate>, swell: number, lean: number): Off {
  const body = springs({ x: [0, 'bouncy'], y: [0, 'bouncy'], s: [1, 'bouncy'], q: [0, 'bouncy'], a: [REST_ANGLE, 'snappy'] }, ({ x, y, s, q, a }) => {
    const longer = Math.abs(x.value) * 0.012, taller = Math.abs(y.value) * 0.012
    host.style.translate = `${x.value.toFixed(2)}px ${y.value.toFixed(2)}px`
    host.style.scale = `${(s.value + longer - taller + q.value).toFixed(4)} ${(s.value + taller - longer - q.value * 1.6).toFixed(4)}`
    if (Math.abs(a.value - angle) > 0.5) lens.light(angle = a.value)
  })
  let angle = REST_ANGLE
  // Asking for the position makes the browser lay out the page, so not on every move.
  let r = new DOMRect(), asked = 0
  const on = (type: string, f: (e: PointerEvent) => void) => host.addEventListener(type, f as EventListener, { passive: true, signal: stop.signal })
  const stop = new AbortController()
  host.style.scale = '1'                        // keeps the lens (z-index -1) inside the button
  on('pointerenter', (e) => {
    if (e.pointerType === 'touch') return
    asked = 0
    body.to({ s: swell })
  })
  on('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    if (e.timeStamp - asked > 250) {
      r = host.getBoundingClientRect()
      asked = e.timeStamp
    }
    const to = Math.atan2((e.clientX - r.left) / r.width - 0.5, 0.5 - (e.clientY - r.top) / r.height) * 180 / Math.PI
    body.to({
      a: angle + ((to - angle) % 360 + 540) % 360 - 180,         // the short way round
      x: clamp(((e.clientX - r.left) / r.width - 0.5) * 2 * lean, lean),
      y: clamp(((e.clientY - r.top) / r.height - 0.5) * 2 * lean, lean),
    })
    lens.el.style.setProperty('--x', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`)
    lens.el.style.setProperty('--y', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`)
  })
  const calm = () => body.to({ x: 0, y: 0, s: 1, q: 0 })
  on('pointerleave', calm)
  on('pointercancel', calm)
  on('pointerdown', () => body.to({ q: 0.07 }))
  on('pointerup', () => body.to({ q: 0 }))
  return () => {
    stop.abort()
    body.stop()
    host.style.translate = host.style.scale = ''
  }
}

/** One drop of glass per group. It slides to the button under the mouse and stretches on the way. */
function dropIn(host: HTMLElement, items: string): Off {
  const drop = plate('drop')
  const stop = new AbortController()
  let shown = false
  let width = 28
  const move = springs({ x: [0, 'liquidSplit'], w: [28, 'snappy'], s: [0, 'bouncy'] }, ({ x, w, s }) => {
    const run = Math.min(0.35, Math.abs(x.velocity) / 2600)
    // Growing by scale, because a new width means grinding a new lens.
    const wide = w.value / width
    drop.el.style.transform = `translateX(${(x.value + (w.value - width) / 2).toFixed(2)}px) scale(${(s.value * wide * (1 + run)).toFixed(4)}, ${(s.value * (1 - run * 0.6)).toFixed(4)})`
  })
  host.addEventListener('pointerover', (e) => {
    const item = (e.target as Element).closest<HTMLElement>(items)
    if (e.pointerType === 'touch' || !item || !host.contains(item)) return
    const a = host.getBoundingClientRect(), b = item.getBoundingClientRect()
    const grown = a.width / host.offsetWidth || 1
    const x = (b.left - a.left) / grown, w = b.width / grown, h = b.height / grown
    width = w
    drop.el.style.width = `${w}px`
    if (!shown) {
      shown = true
      move.all.x.setValue(x)
      move.all.w.setValue(w)
      drop.el.style.cssText = `height:${h}px;top:${(b.top - a.top) / grown}px;width:${w}px;left:0;right:auto;bottom:auto;transform:scale(0)`
      drop.into(host)
    }
    move.to({ x, w, s: 1 })
  }, { passive: true, signal: stop.signal })
  host.addEventListener('pointerleave', () => {
    shown = false
    move.to({ s: 0 })
  }, { passive: true, signal: stop.signal })
  return () => {
    stop.abort()
    move.stop()
    drop.off()
  }
}

const MOTION: Record<Kind, [number, number] | null> = {
  bar: null, main: [1.05, 3], round: [1.1, 3], play: [1.12, 5], row: [1.05, 3],
}
const ITEMS: Partial<Record<Kind, string>> = {
  row: '.cardOverlayButton', bar: 'a.MuiButton-root, button.MuiButton-root, .MuiIconButton-root',
}

function mount(host: HTMLElement, kind: Kind): Off {
  const lens = plate(kind)
  lens.into(host)
  const offs = [lens.off]
  const motion = MOTION[kind], items = ITEMS[kind]
  if (motion) offs.push(alive(host, lens, ...motion))
  if (items) offs.push(dropIn(host, items))
  return () => offs.forEach((off) => off())
}

/** The hovered card: one pair of lenses that moves from card to card. In between they wait outside the screen, already
 *  ground, so that they are there at once. */
const pair = { play: plate('play'), row: plate('row') }
const rest: Record<keyof typeof pair, HTMLElement> = { play: bench(48, 48), row: bench(116, 32) }
function bench(width: number, height: number) {
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = `position:fixed;left:-999px;top:0;width:${width}px;height:${height}px`
  return el
}

function warm() {
  for (const kind of ['play', 'row'] as const) {
    if (rest[kind].isConnected) continue
    document.body.append(rest[kind])
    pair[kind].into(rest[kind])
  }
}

function card(play: HTMLElement | null, row: HTMLElement | null): Off {
  const offs: Off[] = []
  const wear = (host: HTMLElement, kind: keyof typeof pair) => {
    pair[kind].into(host)
    offs.push(alive(host, pair[kind], ...MOTION[kind]!), () => pair[kind].into(rest[kind]))
  }
  if (play) wear(play, 'play')
  if (row) {
    wear(row, 'row')
    offs.push(dropIn(row, ITEMS.row!))
  }
  return () => offs.forEach((off) => off())
}

;(window as unknown as { __jfGlassMount: unknown }).__jfGlassMount = { mount, card, warm }

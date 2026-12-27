// The glass. Two kinds, by what lies behind it. Built into ../engine.js, which ../glass.js loads only while the switch is on.
//
// Buttons on a banner or a card lie over a picture that moves along with them. They are bilalgursen/liquid-glass (vendor/),
// which works out bend, light and reflections for every pixel. It is given that picture alone (`backdrop`) and not the page,
// so it draws once and then only while the mouse is on it. Scrolling costs nothing.
//
// The top bar is the same glass, also while the page scrolls. Where a computer is too slow for that, a lens from quick-liquid
// takes over while the page scrolls, where the browser bends what lies behind by itself.
import { AnimationScheduler, LiquidGlassEngine, Spring, type LiquidGlassConfig } from 'quick-liquid'
import { createRoot } from 'react-dom/client'
import { createPortal, flushSync } from 'react-dom'
import { GlassLayer, type GlassLayerProps } from './vendor/glass-layer'
import * as menus from './menus'
import { surfaceCard } from './vendor/glass-popup'
import { PANEL_DARK } from './vendor/glass-surface'

type Kind = 'main' | 'round' | 'play' | 'row' | 'small' | 'badge' | 'panel' | 'sheet' | 'bar'
type Off = () => void

/* ---------- buttons over pictures ---------- */

// The library's see-through button, `<GlassButton tint={0}>` ("Clear" in its docs): nothing is blurred or tinted, only
// bent at the rim. The row and Play lie over titles printed on posters, so they soften them a little. The main Play button is the
// same glass in the theme's accent.
const LOOK: Record<Kind, GlassLayerProps> = {
  main: { surface: 'liquid', tint: 0.4, pull: false },
  round: { surface: 'liquid', tint: 0, pull: false },
  play: { surface: 'liquid', tint: 0.12, blur: 1.2 },
  row: { surface: 'liquid', tint: 0.15, blur: 2 },
  // Many at once, on every card in view
  small: { surface: 'liquid', tint: 0.14, blur: 1.2, pull: false },
  badge: { surface: 'liquid', tint: 0.62, blur: 1.5, pull: false, swell: false },
  // What holds controls or text lies still: what is playing, then menus and dialogs
  panel: { surface: 'liquid', tint: 0.3, blur: 2, pull: false, swell: false },
  // The docs' menus and popups are a card of glass (surfaceCard in vendor/glass-popup.tsx): dialogs and the library's menus
  // are the same, so that every menu looks alike.
  sheet: { ...surfaceCard(PANEL_DARK.controls), material: 'clear', pull: false, swell: false },
  bar: { surface: 'liquid', tint: 0.3, blur: 2, pull: false, swell: false },
}
/** What a button lies on, and what of it is in front of the glass. A title's page has no such box: there it is the page. */
const PICTURE = '.cardBox, .slide, #slides-container'
const FRONT = '.cardOverlayButton, .cardOverlayButton-br, .cardIndicators, .button-container, .arrow, .innerCardFooter, .pause-button, .dots-container, .media-bar-progress-bar'
/** What may lie over the page when its glass looks again */
const OVER = '.dialogContainer, .dialogBackdrop, .MuiPopover-root, header'

const accent = () => `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '238, 153, 160'})`

/** `grows`: the glass looks again for this long, in ms, because the card under it is still growing. */
function button(host: HTMLElement, kind: Kind, grows = 0, behind: Pick<GlassLayerProps, 'except'> = { except: OVER }): Off {
  // The elements belong to Jellyfin, so the glass is added with a portal: a root on them would empty them.
  const root = createRoot(document.createElement('div'))
  host.dataset.glassHost = ''
  const own: Pick<GlassLayerProps, 'backdrop' | 'except'> = host.closest(PICTURE) ? { backdrop: PICTURE, except: FRONT } : behind
  const optics = kind === 'main' || kind === 'badge' ? { tintColor: accent() } : kind === 'sheet' ? { ...LOOK.sheet.optics, tintColor: PANEL_DARK.controls.color } : kind === 'panel' || kind === 'bar' ? { tintColor: '#181825' } : undefined
  // (At once, and not when React finds time: the mouse is on the card already.)
  const draw = (pulse: number) => root.render(createPortal(<GlassLayer material="clear" optics={optics} pulse={pulse} {...own} {...LOOK[kind]} />, host))
  flushSync(() => draw(0))
  // The library's own answer to something that was done: the glass swells and lights up once.
  let pulses = 0
  const answer = () => draw(++pulses)
  host.addEventListener('jf-pulse', answer)

  // The library's own signal for "look at this glass and what is behind it again".
  const look = () => host.dispatchEvent(new Event('glass-measure'))
  const until = performance.now() + grows
  let frame = 0
  const follow = () => {
    look()
    if (performance.now() < until) frame = requestAnimationFrame(follow)
  }
  if (grows) follow()
  let timers: number[] = []
  const lookFor = (...ms: number[]) => {
    timers.forEach(clearTimeout)
    timers = ms.map((t) => window.setTimeout(look, t))
  }
  // The picture behind a title's page comes in after the page.
  if (!own.backdrop) lookFor(400, 1100, 2000, 3000)
  const page = own.backdrop ? null : document.querySelector('.backdropContainer')
  const pictured = new MutationObserver(() => lookFor(100, 600, 1200))
  if (page) pictured.observe(page, { subtree: true, childList: true, attributeFilter: ['class', 'style'] })
  // The banner's arrows stay while the pictures behind them fade from one to the next.
  const slides = host.closest('.slide') ? null : host.closest('#slides-container')
  const turned = new MutationObserver((changes) => {
    if (changes.some((c) => (c.target as Element).matches('.slide.active'))) lookFor(250, 600, 1000, 1600)
  })
  if (slides) turned.observe(slides, { subtree: true, attributeFilter: ['class'] })
  return () => {
    cancelAnimationFrame(frame)
    timers.forEach(clearTimeout)
    turned.disconnect()
    pictured.disconnect()
    host.removeEventListener('jf-pulse', answer)
    root.unmount()
    delete host.dataset.glassHost
  }
}

function card(play: HTMLElement | null, row: HTMLElement | null, remove: HTMLElement | null): Off {
  const offs: Off[] = []
  if (remove?.offsetWidth) offs.push(button(remove, 'small', 450))
  if (play) offs.push(button(play, 'play', 450))
  if (row?.offsetWidth) offs.push(button(row, 'row', 450))
  return () => offs.forEach((off) => off())
}

/* ---------- the top bar ---------- */

const CLEAR: Partial<LiquidGlassConfig> = {
  appearance: 'dark', backdropLuminance: 0.75, quality: 'high', dispersionMode: 'exact', chromaticAberration: 1, thickness: 26,
}
type Lens = 'bar' | 'drop'
const LENS: Record<Lens, Partial<LiquidGlassConfig>> = {
  bar: {
    ...CLEAR, chromaticAberration: 0.25, borderRadius: 24, blur: 3, saturation: 1.2, tint: '24, 24, 37', tintOpacity: 0.32,
    refractionStrength: 30, bezelWidth: 22, edgeHighlight: 0.12, specularStrength: 0, elevation: 0.35,
  },
  // The drop that slides to the entry under the mouse
  drop: {
    ...CLEAR, borderRadius: 999, blur: 0, saturation: 1.4, magnification: 1.25, tint: '255, 255, 255', tintOpacity: 0.16,
    refractionStrength: 10, bezelWidth: 12, edgeHighlight: 0.5, specularStrength: 0.14, elevation: 0.2,
  },
}

// Only Chromium can bend a backdrop. Elsewhere the lenses are lightly frosted instead.
const BENDS = 'chrome' in window || 'userAgentData' in navigator
const lens = (kind: Lens): Partial<LiquidGlassConfig> => ({
  ...LENS[kind],
  ...(!BENDS && { refractionMode: 'css', blur: Math.max(4, LENS[kind].blur!) }),
})

/** A lens in its own element, so that what Jellyfin put into the button stays untouched. */
function plate(kind: Lens) {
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
      const below = kind === 'drop' && [...host.querySelectorAll(':scope > :is(.jf-plate, .jf-pane)')].pop()
      if (below) below.after(el)
      else host.prepend(el)
      glass ??= new LiquidGlassEngine(el, lens(kind))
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
      // (One by one: the lens keeps its own styles on this element, its round ends too.)
      Object.assign(drop.el.style, { height: `${h}px`, top: `${(b.top - a.top) / grown}px`, left: '0', right: 'auto', bottom: 'auto', transform: 'scale(0)' })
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

/** How long the page has to lie still before the bar is the buttons' glass again, in ms */
const STILL = 160
/** A frame that takes longer than this while the page scrolls under the glass is too slow, in ms (24 a second) */
const SLOW = 42
const SLOW_KEY = 'jfGlassSlow'
let slow = (() => { try { return sessionStorage.getItem(SLOW_KEY) === '1' } catch { return false } })()

/** The buttons' glass over the bar's lens */
function resting(host: HTMLElement, lens: HTMLElement): Off {
  const pane = document.createElement('span')
  pane.className = 'jf-pane'
  pane.setAttribute('aria-hidden', 'true')
  lens.after(pane)
  const stop = new AbortController()
  const on = { capture: true, passive: true, signal: stop.signal }
  let glass: Off | null = null
  let still = 0
  let looks: number[] = []
  const under = (el: Element) => {
    const a = host.getBoundingClientRect(), b = el.getBoundingClientRect()
    return b.width > 0 && b.top < a.bottom && b.bottom > a.top
  }
  // (A trailer in the banner: a picture that never rests)
  const films = () => [...document.querySelectorAll('video')].some((v) => !v.paused && under(v))
  const moves = () => {
    looks.forEach(clearTimeout)
    looks = []
    glass?.()
    glass = null
    clearTimeout(still)
    still = window.setTimeout(rests, STILL)
  }
  const rests = () => {
    if (!glass && host.isConnected && !films()) glass = button(pane, 'bar')
  }
  const look = (...ms: number[]) => {
    looks.forEach(clearTimeout)
    looks = ms.map((t) => window.setTimeout(() => pane.dispatchEvent(new Event('glass-measure')), t))
  }
  // The page scrolls under the glass. It stays the same glass, unless this computer cannot keep up with it: then, for the
  // rest of the visit, the lens takes over while the page scrolls.
  let frames: number[] = []
  let sampling = 0
  let lastScroll = 0
  const sample = (at: number, before: number) => {
    frames.push(at - before)
    if (frames.length >= 24) {
      const sorted = [...frames].sort((a, b) => a - b)
      if (sorted[sorted.length >> 1] > SLOW) {
        try { sessionStorage.setItem(SLOW_KEY, '1') } catch { /* storage blocked: only for now */ }
        slow = true
        moves()
      }
      frames = []
    }
    sampling = performance.now() - lastScroll < 300 && !slow ? requestAnimationFrame((t) => sample(t, at)) : 0
  }
  document.addEventListener('scroll', (e) => {
    if (e.target instanceof Element && !under(e.target)) return
    if (slow) { moves(); return }
    lastScroll = performance.now()
    if (glass && !sampling) sampling = requestAnimationFrame((t) => sampling = requestAnimationFrame((u) => sample(u, t)))
  }, on)
  document.addEventListener('playing', (e) => { if (e.target instanceof HTMLVideoElement && under(e.target)) moves() }, on)
  for (const over of ['pause', 'ended', 'emptied']) document.addEventListener(over, (e) => { if (e.target instanceof HTMLVideoElement) rests() }, on)
  // Other pages, pictures that come in late, and the banner's next slide
  document.addEventListener('viewshow', () => look(100, 500, 1200, 2500), on)
  document.addEventListener('load', (e) => { if (e.target instanceof HTMLImageElement && under(e.target)) look(80, 600) }, on)
  const slides = new MutationObserver((changes) => {
    if (changes.some((c) => c.target instanceof Element && c.target.matches('.slide.active') && under(c.target))) look(200, 450, 700, 1000, 1600)
  })
  slides.observe(document.body, { subtree: true, attributeFilter: ['class'] })
  rests()
  return () => {
    cancelAnimationFrame(sampling)
    stop.abort()
    slides.disconnect()
    looks.forEach(clearTimeout)
    clearTimeout(still)
    glass?.()
    pane.remove()
  }
}

function bar(host: HTMLElement): Off {
  const glass = plate('bar')
  glass.into(host)
  const rest = resting(host, glass.el)
  const drop = dropIn(host, 'a.MuiButton-root, button.MuiButton-root, .MuiIconButton-root')
  return () => {
    drop()
    rest()
    glass.off()
  }
}

/* ---------- the same glass as the buttons, on larger things ---------- */

/** A dialog, or a menu that may scroll as a whole. Its glass lies in a box that stays in place while the rest scrolls. */
function sheet(host: HTMLElement): Off {
  const still = document.createElement('div')
  still.className = 'jf-still'
  still.setAttribute('aria-hidden', 'true')
  const pane = document.createElement('div')
  still.append(pane)
  host.prepend(still)
  const fit = () => {
    const { paddingLeft, paddingTop } = getComputedStyle(host)
    Object.assign(pane.style, { width: `${host.clientWidth}px`, height: `${host.clientHeight}px`, left: `-${paddingLeft}`, top: `-${paddingTop}` })
  }
  fit()
  const sized = new ResizeObserver(fit)
  sized.observe(host)
  // What is behind it is the page, dimmed, without the menu or dialog itself. (It is looked at again once it has unfolded.)
  const off = button(pane, 'sheet', 0, { except: '.dialogContainer, .MuiPopover-root, .MuiDialog-root' })
  const unfolded = (e: Event) => { if (e.target === host) pane.dispatchEvent(new Event('glass-measure')) }
  host.addEventListener('animationend', unfolded)
  host.addEventListener('transitionend', unfolded)
  return () => {
    host.removeEventListener('animationend', unfolded)
    host.removeEventListener('transitionend', unfolded)
    sized.disconnect()
    off()
    still.remove()
  }
}

;(window as unknown as { __jfGlassMount: unknown }).__jfGlassMount = { bar, button, card, sheet, menus }

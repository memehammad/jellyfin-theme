// The glass. Two kinds, by what lies behind it. Built into ../engine.js, which ../glass.js loads only while the switch is on.
//
// Buttons on a banner or a card lie over a picture that moves along with them. They are bilalgursen/liquid-glass (vendor/),
// which works out bend, light and reflections for every pixel. It is given that picture alone (`backdrop`) and not the page,
// so it draws once and then only while the mouse is on it. Scrolling costs nothing.
//
// Under the top bar the page scrolls. It is a lens from quick-liquid, where the browser bends what lies behind by itself.
import { AnimationScheduler, LiquidGlassEngine, Spring, type LiquidGlassConfig } from 'quick-liquid'
import { createRoot } from 'react-dom/client'
import { createPortal, flushSync } from 'react-dom'
import { GlassLayer, type GlassLayerProps } from './vendor/glass-layer'

type Kind = 'main' | 'round' | 'play' | 'row' | 'small' | 'badge'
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
}
/** What a button lies on, and what of it is in front of the glass. A title's page has no such box: there it is the page. */
const PICTURE = '.cardBox, .slide, #slides-container'
const FRONT = '.cardOverlayButton, .cardOverlayButton-br, .cardIndicators, .button-container, .arrow, .innerCardFooter, .pause-button, .dots-container, .media-bar-progress-bar'
/** What may lie over the page when its glass looks again */
const OVER = '.dialogContainer, .dialogBackdrop, .MuiPopover-root, header'

const accent = () => `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '238, 153, 160'})`

/** `grows`: the glass looks again for this long, in ms, because the card under it is still growing. */
function button(host: HTMLElement, kind: Kind, grows = 0): Off {
  // The elements belong to Jellyfin, so the glass is added with a portal: a root on them would empty them.
  const root = createRoot(document.createElement('div'))
  host.dataset.glassHost = ''
  const own: Pick<GlassLayerProps, 'backdrop' | 'except'> = host.closest(PICTURE) ? { backdrop: PICTURE, except: FRONT } : { except: OVER }
  const optics = kind === 'main' || kind === 'badge' ? { tintColor: accent() } : undefined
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
type Lens = 'bar' | 'drop' | 'menu' | 'panel' | 'sheet'
const LENS: Record<Lens, Partial<LiquidGlassConfig>> = {
  bar: {
    ...CLEAR, chromaticAberration: 0.25, borderRadius: 24, blur: 9, saturation: 1.6, tint: '24, 24, 37', tintOpacity: 0.32,
    refractionStrength: 30, bezelWidth: 22, edgeHighlight: 0.12, specularStrength: 0, elevation: 0.35,
  },
  menu: {
    ...CLEAR, chromaticAberration: 0.4, borderRadius: 20, blur: 12, saturation: 1.6, tint: '24, 24, 37', tintOpacity: 0.42,
    refractionStrength: 34, bezelWidth: 20, edgeHighlight: 0.2, specularStrength: 0, elevation: 0.5,
  },
  // What is playing, the player's controls, and Back and Home on a TV: less frost, so that the bend is seen
  panel: {
    ...CLEAR, chromaticAberration: 0.6, borderRadius: 24, blur: 2.5, saturation: 1.5, tint: '24, 24, 37', tintOpacity: 0.38,
    refractionStrength: 52, bezelWidth: 26, edgeHighlight: 0.3, specularStrength: 0, elevation: 0.35,
  },
  // Dialogs and a library's filter, sort and view menus: a wide bent rim, and frost for the text on them
  sheet: {
    ...CLEAR, chromaticAberration: 0.6, borderRadius: 24, blur: 5, saturation: 1.5, tint: '24, 24, 37', tintOpacity: 0.48,
    refractionStrength: 60, bezelWidth: 30, edgeHighlight: 0.3, specularStrength: 0, elevation: 0.5,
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
function plate(kind: Lens, more: Partial<LiquidGlassConfig> = {}) {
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
      glass ??= new LiquidGlassEngine(el, { ...lens(kind), ...more })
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

function bar(host: HTMLElement): Off {
  const glass = plate('bar')
  glass.into(host)
  const drop = dropIn(host, 'a.MuiButton-root, button.MuiButton-root, .MuiIconButton-root')
  return () => {
    drop()
    glass.off()
  }
}

function menu(host: HTMLElement): Off {
  const glass = plate('menu')
  glass.into(host)
  return glass.off
}

/** A bar without the drop: what is playing, and the player's controls. `round`: Back and Home on a TV. */
function panel(host: HTMLElement, round = false): Off {
  const glass = plate('panel', round ? { borderRadius: 999 } : {})
  glass.into(host)
  return glass.off
}

/** Something that may scroll as a whole. Its lens lies in a box that stays in place while the rest scrolls. */
function sheet(host: HTMLElement): Off {
  const glass = plate('sheet')
  const still = document.createElement('div')
  still.className = 'jf-still'
  still.setAttribute('aria-hidden', 'true')
  host.prepend(still)
  const fit = () => { glass.el.style.height = `${host.clientHeight}px` }
  fit()
  glass.into(still)
  const sized = new ResizeObserver(fit)
  sized.observe(host)
  return () => {
    sized.disconnect()
    glass.off()
    still.remove()
  }
}

;(window as unknown as { __jfGlassMount: unknown }).__jfGlassMount = { bar, button, card, menu, panel, sheet }

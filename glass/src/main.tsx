// The places that get liquid glass in Jellyfin: the top bar, the buttons of the banner and of a title's page,
// and on the hovered card the play button and the button row. Built into ../engine.js, which ../glass.js loads only while the switch is on.
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { GlassLayer, type GlassLayerProps } from './vendor/glass-layer'

type Kind = 'bar' | 'main' | 'round' | 'play' | 'row'
type Mount = (host: HTMLElement, kind: Kind) => () => void

// The buttons are the library's see-through button, `<GlassButton tint={0}>` ("Clear" in its docs): nothing is
// blurred or tinted, only bent at the rim. The row lies over titles printed on posters, so it softens them a little.
// The main Play button is the same glass in the theme's accent (see `accent`).
// The bar is the library's default frosted glass, because page text scrolls under it.
const LOOK: Record<Kind, GlassLayerProps> = {
  bar: { surface: 'hybrid', swell: false, pull: false },
  main: { surface: 'liquid', tint: 0.4, pull: false },
  round: { surface: 'liquid', tint: 0, pull: false },
  play: { surface: 'liquid', tint: 0 },
  row: { surface: 'liquid', tint: 0.15, blur: 2 },
}

// The glass reads its colour once, when it is made.
const accent = () => `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '238, 153, 160'})`

const mount: Mount = (host, kind) => {
  // The elements belong to Jellyfin, so the glass is added with a portal: a root on them would empty them.
  const root = createRoot(document.createElement('div'))
  host.dataset.glassHost = ''
  const optics = kind === 'main' ? { tintColor: accent() } : undefined
  root.render(createPortal(<GlassLayer material="clear" optics={optics} {...LOOK[kind]} />, host))

  // The library's own signal for "look at this glass and the page behind it again".
  const look = () => host.dispatchEvent(new Event('glass-measure'))
  let stop: () => void

  if (kind === 'bar' || kind === 'main' || kind === 'round') {
    // The library looks again when the page scrolls. The banner changes by itself, and the picture behind a
    // title's page comes in after the page.
    let timers: number[] = []
    const lookSoon = () => {
      timers.forEach(clearTimeout)
      timers = [150, 400, 700, 1100, 1800, 3000].map((ms) => window.setTimeout(look, ms))
    }
    const onSlide = new MutationObserver((changes) => {
      const seen = (what: string) => changes.some((c) => (c.target as Element).matches(what))
      if (seen('.backdropImage, .backgroundContainer, .page') || (scrollY < innerHeight && seen('.slide.active'))) lookSoon()
    })
    // The round buttons are new on every slide, while it is still fading in.
    lookSoon()
    onSlide.observe(document.body, { subtree: true, attributeFilter: ['class'] })
    stop = () => {
      onSlide.disconnect()
      timers.forEach(clearTimeout)
    }
  } else {
    // The card is still growing under the glass.
    const until = performance.now() + 700
    let frame = 0
    const follow = () => {
      look()
      if (performance.now() < until) frame = requestAnimationFrame(follow)
    }
    follow()
    stop = () => cancelAnimationFrame(frame)
  }

  return () => {
    stop()
    root.unmount()
    delete host.dataset.glassHost
  }
}

;(window as unknown as { __jfGlassMount: Mount }).__jfGlassMount = mount

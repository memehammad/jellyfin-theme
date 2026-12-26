// The three places that get liquid glass in Jellyfin: the top bar, and on the hovered card the play
// button and the button row. Built into ../engine.js, which ../glass.js loads only while the switch is on.
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { GlassLayer, type GlassLayerProps } from './vendor/glass-layer'

type Kind = 'bar' | 'play' | 'row'
type Mount = (host: HTMLElement, kind: Kind) => () => void

const LOOK: Record<Kind, GlassLayerProps> = {
  bar: { tint: 0.45, blur: 3, optics: { tintColor: '#181825' } },
  // Only ever on one card, and small.
  play: { tint: 0.28, blur: 1, optics: { tintColor: '#181825', refraction: 1.6, saturation: 1.3, rim: 1.4 } },
  row: { tint: 0.4, blur: 1.5, optics: { tintColor: '#181825', refraction: 1.4, saturation: 1.3, rim: 1.4 } },
}

const mount: Mount = (host, kind) => {
  // The elements belong to Jellyfin, so the glass is added with a portal: a root on them would empty them.
  const root = createRoot(document.createElement('div'))
  const look = LOOK[kind]
  let odd = false
  let live = kind !== 'bar'
  const draw = () => {
    odd = !odd
    const tint = look.tint! + (odd ? 0 : 0.001) // a changed number makes the glass look at the page again
    root.render(createPortal(<GlassLayer material="clear" surface="liquid" swell={false} pull={false} {...look} tint={tint} live={live} />, host))
  }
  draw()
  if (kind !== 'bar') {
    // While the card grows its glass looks at the page on every frame, then the picture stands still.
    const rest = window.setTimeout(() => {
      live = false
      draw()
    }, 700)
    return () => {
      clearTimeout(rest)
      root.unmount()
    }
  }

  // The bar looks at the page when it scrolls. The banner on the home page changes by itself,
  // so while a new slide fades in the glass is told to look again.
  let timers: number[] = []
  const onSlide = new MutationObserver((changes) => {
    if (scrollY > innerHeight || !changes.some((c) => (c.target as Element).matches('.slide.active'))) return
    timers.forEach(clearTimeout)
    timers = [150, 400, 700, 1100, 1800].map((ms) => window.setTimeout(draw, ms))
  })
  onSlide.observe(document.body, { subtree: true, attributeFilter: ['class'] })

  return () => {
    onSlide.disconnect()
    timers.forEach(clearTimeout)
    root.unmount()
  }
}

;(window as unknown as { __jfGlassMount: Mount }).__jfGlassMount = mount

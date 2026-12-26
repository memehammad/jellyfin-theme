// Puts one sheet of liquid glass behind the content of Jellyfin's top bar.
// Built into ../engine.js, which ../glass.js loads only while the switch is on.
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { GlassLayer } from './vendor/glass-layer'

type Mount = (host: HTMLElement) => () => void

const mount: Mount = (host) => {
  // The bar belongs to Jellyfin's own React, so the glass is added with a portal: a root on the bar would empty it.
  const root = createRoot(document.createElement('div'))
  let odd = false
  const draw = () => {
    odd = !odd
    root.render(
      createPortal(
        <GlassLayer
          material="clear"
          surface="liquid"
          tint={odd ? 0.45 : 0.451} // a changed number makes the glass look at the page again
          blur={3}
          swell={false}
          pull={false}
          optics={{ tintColor: '#181825' }}
        />,
        host,
      ),
    )
  }
  draw()

  // The glass looks at the page when it scrolls. The banner on the home page changes by itself,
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

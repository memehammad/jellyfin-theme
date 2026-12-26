// Puts one sheet of liquid glass behind the content of Jellyfin's top bar.
// Built into ../engine.js, which ../glass.js loads only while the switch is on.
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { GlassLayer } from './vendor/glass-layer'

type Mount = (host: HTMLElement) => () => void

const mount: Mount = (host) => {
  // The bar belongs to Jellyfin's own React, so the glass is added with a portal: a root on the bar would empty it.
  const root = createRoot(document.createElement('div'))
  root.render(
    createPortal(
      <GlassLayer
        material="clear"
        surface="liquid"
        tint={0.45}
        blur={3}
        swell={false}
        pull={false}
        optics={{ tintColor: '#181825' }}
      />,
      host,
    ),
  )
  return () => root.unmount()
}

;(window as unknown as { __jfGlassMount: Mount }).__jfGlassMount = mount

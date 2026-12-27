// Menus: the docs' glass menu (bilalgursen/liquid-glass), which swells out of the button that was pressed. Every menu of
// Jellyfin and its plugins that fits in the window opens this way while the glass is on. Part of ../engine.js and ../lab.js.
//
// Jellyfin's own menu stays in the page, hidden, and does the work: the glass reads it, and presses its entries.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import css from './lab.out.css'
import { getGlassEngine } from './vendor/engine'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from './vendor/glass-dropdown-menu'
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuSeparator, GlassMenuTrigger } from './vendor/glass-menu'

/** The styles of the library's components, which the experimental glass uses too */
const html = document.documentElement
export const sheet = document.createElement('style')
sheet.textContent = css

/** A place of its own for a component. */
export function place(parent: Element, before: Element | null = null, tag = 'div') {
  const el = document.createElement(tag)
  el.className = 'jf-lab-box dark'
  parent.insertBefore(el, before)
  const root = createRoot(el)
  return {
    el,
    root,
    off() {
      // (Not while React is still drawing.)
      setTimeout(() => {
        root.unmount()
        el.remove()
      })
    },
  }
}

/* ---------- menus: they swell out of the button that was pressed ---------- */

type Entry = { icon: string; text: string; aside: string; on: boolean; press: () => void } | null
type Menu = { title: string; entries: Entry[]; leave: () => void }
type Shown = { close: () => void; draw: (menu: Menu) => void; seen: string; shown: () => void }
type Spot = { left: number; top: number; width: number; height: number; radius: string }

/** Lists taller than the window stay Jellyfin's own: they scroll, and glass that scrolls inside itself is slow. */
const fits = (rows: HTMLElement[]) => rows.reduce((sum, row) => sum + (isLine(row) ? 9 : 42), 70) < innerHeight
const isLine = (el: Element) => el.matches('.actionsheetDivider, .MuiDivider-root, hr, [role="separator"]')

let last: { el: HTMLElement | null; x: number; y: number } = { el: null, x: innerWidth / 2, y: innerHeight / 2 }
const remember = (e: MouseEvent | KeyboardEvent) => {
  if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return
  const el = (e.target as Element | null)?.closest?.<HTMLElement>('button, a, select, [role="button"]') ?? null
  if (el?.closest('.jf-lab-box')) return
  if (e instanceof KeyboardEvent) last = { ...last, el }
  else last = { el: e.type === 'contextmenu' ? null : el, x: e.clientX, y: e.clientY }
}

function spot(): Spot {
  const r = last.el?.getBoundingClientRect()
  // A wide row, like a list entry, is no button to swell out of: the finger is.
  if (r && r.width && r.width < 420) return { left: r.left, top: r.top, width: r.width, height: r.height, radius: r.width > r.height * 1.6 ? '999px' : '50%' }
  return { left: last.x - 16, top: last.y - 16, width: 32, height: 32, radius: '50%' }
}

/** Two ways out of the button. Where there is room over or under it, the list is drawn out on a neck that thins and snaps. */
const NECK = { Root: GlassDropdownMenu, Trigger: GlassDropdownMenuTrigger, Content: GlassDropdownMenuContent, Item: GlassDropdownMenuItem, Line: GlassDropdownMenuSeparator }
/** A list too tall for that lies beside it, and the button's own glass grows into it. */
const GROW = { Root: GlassMenu, Trigger: GlassMenuTrigger, Content: GlassMenuContent, Item: GlassMenuItem, Line: GlassMenuSeparator }

const KEPT = ['font', 'width', 'height', 'color', 'margin', 'padding', 'display', 'align-items', 'justify-content', 'background-color', 'border-radius', 'white-space', 'fill', 'overflow']
/** What stands on the button, as it is there: the menu's glass takes its place while it is open. */
function picture(from: HTMLElement) {
  const copy = document.createElement('span')
  const take = (a: Element, b: HTMLElement | SVGElement) => {
    const style = getComputedStyle(a)
    for (const name of KEPT) b.style.setProperty(name, style.getPropertyValue(name), 'important')
    ;[...a.childNodes].forEach((node) => {
      if (node instanceof Element && node.matches('canvas, .jf-plate, .MuiTouchRipple-root, [data-glass-layer]')) return
      const twin = node.cloneNode() as HTMLElement
      if (node instanceof Element) take(node, twin)
      b.append(twin)
    })
  }
  take(from, copy)
  copy.style.setProperty('background', 'none', 'important')
  copy.style.setProperty('margin', '0', 'important')
  return copy.outerHTML
}

function MenuView({ menu, box, from, at, look, done, bind }: { menu: Menu; box: HTMLElement; from: HTMLElement | null; at: Spot; look: ReactNode; done: () => void; bind: (close: () => void) => void }) {
  const [open, setOpen] = useState(false)
  const chose = useRef(false)
  useEffect(() => {
    bind(() => setOpen(false))
    setOpen(true)
  }, [])
  useEffect(() => {
    if (!open) return
    let tries = 0
    let frame = 0
    const focus = () => {
      const list = box.querySelector<HTMLElement>('[role="menu"]')
      list?.focus({ preventScroll: true })
      if (!box.contains(document.activeElement) && tries++ < 60) frame = requestAnimationFrame(focus)
    }
    focus()
    // It belongs to a button that would scroll away under it.
    const scrolled = (e: Event) => {
      if (e.target instanceof Element && box.contains(e.target)) return
      // (A card that settles after the mouse has left it moves a little too.)
      const now = from?.getBoundingClientRect()
      if (now && Math.hypot(now.left - at.left, now.top - at.top) < 40) return
      menu.leave()
      setOpen(false)
    }
    addEventListener('scroll', scrolled, true)
    return () => {
      cancelAnimationFrame(frame)
      removeEventListener('scroll', scrolled, true)
    }
  }, [open])
  const height = menu.entries.reduce((sum, entry) => sum + (entry ? 42 : 9), menu.title ? 46 : 12)
  // (Once it is open it stays the kind it is, also when a plugin adds an entry.)
  const [beside] = useState(height + 24 > Math.max(at.top, innerHeight - at.top - at.height))
  const { Root, Trigger, Content, Item, Line } = beside ? GROW : NECK
  const side = !beside ? undefined : at.left + at.width / 2 < innerWidth / 2 ? 'right' : 'left'
  return (
    <Root
      container={box}
      open={open}
      onOpenChange={(next: boolean) => {
        // (Jellyfin closes its own menu when an entry is pressed.)
        if (!next && !chose.current) menu.leave()
        setOpen(next)
      }}
      onOpenChangeComplete={(now: boolean) => {
        if (!now) done()
      }}
    >
      <Trigger
        aria-label={menu.title || 'Menu'}
        className="jf-lab-trigger"
        style={{ position: 'fixed', left: at.left, top: at.top, width: at.width, height: at.height, padding: 0, borderRadius: at.radius }}
      >
        {look}
      </Trigger>
      <Content className="jf-lab-menu" collisionPadding={12} {...(side && { side, align: 'center' as const })}>
        {menu.title && <div className="jf-lab-title" data-glass-item="">{menu.title}</div>}
        {menu.entries.map((entry, i) =>
          entry ? (
            <Item
              key={i}
              className={entry.on ? 'jf-lab-on' : ''}
              onSelect={() => {
                chose.current = true
                entry.press()
              }}
            >
              {entry.icon && <span className="jf-lab-icon" dangerouslySetInnerHTML={{ __html: entry.icon }} />}
              <span className="jf-lab-text">{entry.text}</span>
              {entry.aside && <span className="jf-lab-aside">{entry.aside}</span>}
            </Item>
          ) : (
            <Line key={i} />
          ),
        )}
      </Content>
    </Root>
  )
}

/** Draws `menu` in `parent`. The answer closes it, or draws it again with other entries. */
function show(menu: Menu, parent: Element): Shown {
  const from = last.el
  const at = spot()
  const box = place(parent)
  let close = () => {}
  // The keys are this menu's. Jellyfin's own, hidden behind it, would take them, and the focus, for itself. (Escape is
  // for both.)
  box.el.addEventListener('focusin', (e) => e.stopPropagation())
  box.el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation() })
  from?.classList.add('jf-lab-pressed')
  const look = from && at.width === from.getBoundingClientRect().width ? <span className="jf-lab-look" dangerouslySetInnerHTML={{ __html: picture(from) }} /> : null
  const draw = (menu: Menu) =>
    box.root.render(
      <MenuView
        menu={menu}
        box={box.el}
        from={from}
        at={at}
        look={look}
        bind={(f) => (close = f)}
        done={() => {
          from?.classList.remove('jf-lab-pressed')
          box.off()
        }}
      />,
    )
  flushSync(() => draw(menu))
  return { close: () => close(), draw, seen: '', shown: () => {} }
}

const iconOf = (el: Element) => {
  const icon = el.querySelector<HTMLElement>('svg, .material-icons, img, i')
  if (!icon || icon.style.visibility === 'hidden') return ''
  // (Without the classes that make room for it in Jellyfin's own list)
  const copy = icon.cloneNode(true) as Element
  copy.classList.remove('actionsheetMenuItemIcon', 'listItemIcon', 'listItemIcon-transparent')
  return copy.outerHTML
}

/** Jellyfin's action sheet: More, right click, sort. */
function readSheet(sheet: HTMLElement): Menu | null {
  const rows = [...sheet.querySelectorAll<HTMLElement>('.actionSheetMenuItem, .actionsheetDivider')]
  if (!rows.length || !fits(rows) || sheet.querySelector('.actionSheetText')) return null
  return {
    title: sheet.querySelector('.actionSheetTitle')?.textContent?.trim() ?? '',
    entries: rows.map((row) =>
      row.matches('.actionsheetDivider')
        ? null
        : {
            icon: iconOf(row),
            text: row.querySelector('.actionSheetItemText')?.textContent?.trim() ?? '',
            aside: (row.querySelector('.actionSheetItemAsideText') ?? row.querySelector('.secondary'))?.textContent?.trim() ?? '',
            on: !!row.querySelector('.actionsheetMenuItemIcon.check:not([style*="hidden"])'),
            press: () => row.click(),
          },
    ),
    leave: () => {
      const around = sheet.parentElement
      around?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      around?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    },
  }
}

const ENTRY = '[role="menuitem"], .MuiMenuItem-root, a, button'
/** The entries of a menu, also those that plugins put in: some lie in a box of their own, some are plain boxes. */
function rowsOf(list: Element): HTMLElement[] {
  return ([...list.children] as HTMLElement[]).flatMap((row) => {
    if (row.matches('.jf-still, script, style') || getComputedStyle(row).display === 'none') return []
    if (isLine(row) || row.matches(ENTRY)) return [row]
    if (row.querySelector(ENTRY)) return rowsOf(row)
    return row.textContent?.trim() ? [row] : []
  })
}

/** What an entry says, without the names of icons that are written as text */
function textOf(row: Element) {
  const copy = row.cloneNode(true) as Element
  copy.querySelectorAll('svg, .material-icons, .material-symbols-outlined, i, style, .MuiTouchRipple-root').forEach((el) => el.remove())
  return copy.textContent?.trim() || row.getAttribute('aria-label') || row.title || ''
}

/** Presses an entry. Those of plugins may leave the menu open, which would lie over the page unseen. */
function choose(root: HTMLElement, row: HTMLElement) {
  row.click()
  setTimeout(() => {
    if (root.isConnected && !root.matches('[aria-hidden="true"]')) root.querySelector<HTMLElement>('.MuiBackdrop-root')?.click()
  }, 60)
}

/** The menus of the newer pages: the user's, a library's views. */
function readMui(root: HTMLElement): Menu | null {
  const list = root.querySelector('.MuiMenu-list')
  const rows = list ? rowsOf(list) : []
  if (!rows.length || !fits(rows)) return null
  return {
    title: '',
    entries: rows.map((row) =>
      isLine(row)
        ? null
        : { icon: iconOf(row), text: textOf(row), aside: '', on: row.classList.contains('Mui-selected'), press: () => choose(root, row) },
    ),
    leave: () => root.querySelector<HTMLElement>('.MuiBackdrop-root')?.click(),
  }
}

/** Whether a menu is drawn here, and not by glass.js */
export function takes(el: HTMLElement) {
  // (Without WebGL the docs' menu cannot be drawn: Jellyfin's own shows, frosted.)
  if (!on || !getGlassEngine()) return false
  const root = el.closest<HTMLElement>('.MuiMenu-root')
  return !!(root ? readMui(root) : readSheet(el))
}

/** The menus that are open, and how to close their picture */
const open = new Map<HTMLElement, Shown>()

/** Jellyfin's own menu, while the glass draws its picture: unseen, also by the glass, which would show it through itself. */
function hide(...els: (Element | null | undefined)[]) {
  for (const el of els) {
    el?.classList.add('jf-lab-hidden')
    el?.setAttribute('data-glass-skip', '')
  }
  return () => els.forEach((el) => {
    el?.classList.remove('jf-lab-hidden')
    el?.removeAttribute('data-glass-skip')
  })
}

function menus() {
  for (const [el, { close, shown }] of open) {
    if (el.isConnected && !el.matches('.hide, [aria-hidden="true"]')) continue
    open.delete(el)
    close()
    shown()
  }
  if (!getGlassEngine()) return
  document.querySelectorAll<HTMLElement>('.dialogContainer > .actionSheet:not(.hide)').forEach((el) => {
    if (open.has(el)) return
    const menu = readSheet(el)
    if (!menu) return
    const shown = hide(el.parentElement, el.parentElement!.previousElementSibling)
    open.set(el, { ...show(menu, document.body), shown })
  })
  document.querySelectorAll<HTMLElement>('.MuiMenu-root:not([aria-hidden="true"])').forEach((el) => {
    const menu = readMui(el)
    // (Plugins put their entries in a moment after it has opened.)
    if (open.has(el)) {
      const shown = open.get(el)!
      const now = menu && JSON.stringify(menu.entries.map((e) => e && [e.text, e.icon, e.on]))
      if (menu && now !== shown.seen) {
        shown.seen = now!
        shown.draw(menu)
      }
      return
    }
    if (!menu) return
    el.classList.add('jf-lab-hidden')
    const unhide = hide(...el.querySelectorAll(':scope > .MuiPaper-root, :scope > .MuiBackdrop-root'))
    // (Inside Jellyfin's own menu, which keeps the keyboard to itself while it is open.)
    open.set(el, { ...show(menu, el), seen: JSON.stringify(menu.entries.map((e) => e && [e.text, e.icon, e.on])), shown: () => { unhide(); el.classList.remove('jf-lab-hidden') } })
  })
}

/* ---------- on and off ---------- */

let on = false

const watch = new MutationObserver((changes) => {
  let look = false
  for (const change of changes) {
    if (change.type === 'attributes') {
      look ||= open.has(change.target as HTMLElement) || (change.target as Element).matches('.MuiMenu-root')
      continue
    }
    for (const node of change.addedNodes) {
      if (!(node instanceof HTMLElement) || node.closest('.jf-lab-box')) continue
      if (node.matches('.dialogContainer, .actionSheet, .MuiMenu-root')) look = true
      else if (node.closest('.MuiMenu-list') && open.has(node.closest<HTMLElement>('.MuiMenu-root')!)) look = true
    }
    look ||= change.removedNodes.length > 0 && open.size > 0
  }
  if (look) menus()
})

export function start() {
  if (on) return
  on = true
  document.head.append(sheet)
  // Made ready while nothing moves, so that the first menu does not wait for its glass.
  const engine = getGlassEngine()
  engine?.prepare(['frame', 'pass'], true)
  engine?.prepare(['frame', 'blob'], true)
  engine?.prepare(['frame', 'bend', 'pass'], true)
  addEventListener('pointerdown', remember, true)
  addEventListener('contextmenu', remember, true)
  addEventListener('keydown', remember, true)
  watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['aria-hidden', 'class'] })
  menus()
}

export function stop() {
  if (!on) return
  on = false
  watch.disconnect()
  removeEventListener('pointerdown', remember, true)
  removeEventListener('contextmenu', remember, true)
  removeEventListener('keydown', remember, true)
  open.forEach(({ close, shown }) => {
    close()
    shown()
  })
  open.clear()
  sheet.remove()
}

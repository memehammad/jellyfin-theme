// The experimental glass: main.tsx, and the rest of bilalgursen/liquid-glass for what Jellyfin draws in its own way: menus,
// messages, switches, sliders and, on phones, a tab bar. Built into ../lab.js.
//
// Jellyfin's own controls stay in the page, hidden, and do the work. What is drawn here is their picture: it reads them,
// and presses them when it is pressed. So nothing of Jellyfin's behaviour is written a second time, and with the switch
// off they simply show again.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import css from './lab.out.css'
import './main'
import { COLORS, startMoves, stopMoves } from './moves'
import { getGlassEngine } from './vendor/engine'
import { RangeSlider } from './vendor/controls/RangeSlider'
import { Switch } from './vendor/controls/Switch'
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuSeparator, GlassDropdownMenuTrigger } from './vendor/glass-dropdown-menu'
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuSeparator, GlassMenuTrigger } from './vendor/glass-menu'
import { sweepPage } from './vendor/glass-sweep'
import { GlassTabBar } from './vendor/glass-tab-bar'
import { GlassToaster, toast } from './vendor/glass-toast'

const html = document.documentElement
const accent = () => `rgb(${getComputedStyle(html).getPropertyValue('--accent').trim() || '238, 153, 160'})`
const touch = () => html.classList.contains('jf-glass-touch')

const sheet = document.createElement('style')
sheet.textContent = css

/** A place of its own for a component. */
function place(parent: Element, before: Element | null = null, tag = 'div') {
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
type Spot = { left: number; top: number; width: number; height: number; radius: string }

/** Longer lists stay Jellyfin's own: they scroll, and glass that scrolls inside itself is slow. */
const LONGEST = 16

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
  const beside = height + 24 > Math.max(at.top, innerHeight - at.top - at.height)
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

/** Draws `menu` in `parent`. The answer closes it. */
function show(menu: Menu, parent: Element) {
  const from = last.el
  const at = spot()
  const box = place(parent)
  let close = () => {}
  // The keys are this menu's. Jellyfin's own, hidden behind it, would take them, and the focus, for itself. (Escape is
  // for both.)
  box.el.addEventListener('focusin', (e) => e.stopPropagation())
  box.el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation() })
  from?.classList.add('jf-lab-pressed')
  flushSync(() =>
    box.root.render(
      <MenuView
        menu={menu}
        box={box.el}
        from={from}
        at={at}
        look={from && at.width === from.getBoundingClientRect().width ? <span className="jf-lab-look" dangerouslySetInnerHTML={{ __html: picture(from) }} /> : null}
        bind={(f) => (close = f)}
        done={() => {
          from?.classList.remove('jf-lab-pressed')
          box.off()
        }}
      />,
    ),
  )
  return () => close()
}

const iconOf = (el: Element) => {
  const icon = el.querySelector<HTMLElement>('svg, .material-icons')
  if (!icon || icon.style.visibility === 'hidden') return ''
  // (Without the classes that make room for it in Jellyfin's own list)
  const copy = icon.cloneNode(true) as Element
  copy.classList.remove('actionsheetMenuItemIcon', 'listItemIcon', 'listItemIcon-transparent')
  return copy.outerHTML
}

/** Jellyfin's action sheet: More, right click, sort. */
function readSheet(sheet: HTMLElement): Menu | null {
  const rows = [...sheet.querySelectorAll<HTMLElement>('.actionSheetMenuItem, .actionsheetDivider')]
  if (!rows.length || rows.length > LONGEST || sheet.querySelector('.actionSheetText')) return null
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

/** The menus of the newer pages: the user's, a library's views. */
function readMui(root: HTMLElement): Menu | null {
  const list = root.querySelector('.MuiMenu-list')
  const rows = list ? ([...list.children] as HTMLElement[]) : []
  if (!rows.length || rows.length > LONGEST || !rows.every((row) => row.matches('[role="menuitem"], .MuiDivider-root'))) return null
  return {
    title: '',
    entries: rows.map((row) =>
      row.matches('.MuiDivider-root')
        ? null
        : { icon: iconOf(row), text: row.textContent?.trim() ?? '', aside: '', on: row.classList.contains('Mui-selected'), press: () => row.click() },
    ),
    leave: () => root.querySelector<HTMLElement>('.MuiBackdrop-root')?.click(),
  }
}

/** Whether a menu is drawn here, and not by glass.js */
function takes(el: HTMLElement) {
  if (!on) return false
  const root = el.closest<HTMLElement>('.MuiMenu-root')
  return !!(root ? readMui(root) : readSheet(el))
}

/** The menus that are open, and how to close their picture */
const open = new Map<HTMLElement, () => void>()

function menus() {
  for (const [el, close] of open) {
    if (el.isConnected && !el.matches('.hide, [aria-hidden="true"]')) continue
    open.delete(el)
    close()
  }
  document.querySelectorAll<HTMLElement>('.dialogContainer > .actionSheet:not(.hide)').forEach((el) => {
    if (open.has(el)) return
    const menu = readSheet(el)
    if (!menu) return
    el.parentElement!.classList.add('jf-lab-hidden')
    el.parentElement!.previousElementSibling?.classList.add('jf-lab-hidden')
    open.set(el, show(menu, document.body))
  })
  document.querySelectorAll<HTMLElement>('.MuiMenu-root:not([aria-hidden="true"])').forEach((el) => {
    if (open.has(el)) return
    const menu = readMui(el)
    if (!menu) return
    el.classList.add('jf-lab-hidden')
    // (Inside Jellyfin's own menu, which keeps the keyboard to itself while it is open.)
    open.set(el, show(menu, el))
  })
}

/* ---------- messages ---------- */
// (Without `gather`, which bends the whole page towards each one: too much work for a small message.)

function messages(added: Element) {
  const text = added.textContent?.trim()
  if (text) toast(text)
}

/* ---------- switches and sliders on the settings pages ---------- */

const drawn = new Map<Element, () => void>()

/** Keeps a picture of `input` up to date, also when Jellyfin changes it from a script. */
function mirror(input: HTMLInputElement, prop: 'checked' | 'value', draw: () => void) {
  const base = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, prop)!
  Object.defineProperty(input, prop, {
    configurable: true,
    get: () => base.get!.call(input),
    set: (value) => {
      base.set!.call(input, value)
      draw()
    },
  })
  input.addEventListener('change', draw)
  input.addEventListener('input', draw)
  return () => {
    delete (input as unknown as Record<string, unknown>)[prop]
    input.removeEventListener('change', draw)
    input.removeEventListener('input', draw)
  }
}

function controls() {
  for (const [el, off] of drawn) {
    if (el.isConnected) continue
    drawn.delete(el)
    off()
  }
  const page = document.querySelector('.page:not(.hide)')
  if (!page) return
  page.querySelectorAll<HTMLInputElement>('.checkboxContainer input.emby-checkbox').forEach((input) => {
    const label = input.closest('label')
    if (drawn.has(input) || !label || !label.offsetWidth) return
    const box = place(label, label.firstChild as Element, 'span')
    const name = label.querySelector('.checkboxLabel')?.textContent?.trim()
    const draw = () =>
      box.root.render(<Switch key="s" label="" checked={input.checked} disabled={input.disabled} color={accent()} size="sm" onChange={(next) => { if (next !== input.checked) input.click() }} />)
    label.classList.add('jf-lab-switch')
    box.el.setAttribute('aria-hidden', 'true')
    box.el.title = name ?? ''
    draw()
    const stop = mirror(input, 'checked', draw)
    drawn.set(input, () => {
      stop()
      label.classList.remove('jf-lab-switch')
      box.off()
    })
  })
  page.querySelectorAll<HTMLInputElement>('.sliderContainer input[type="range"]').forEach((input) => {
    const around = input.closest<HTMLElement>('.sliderContainer')
    // (Not the player's: its bars show chapters, previews and what is loaded.)
    if (input.closest('#videoOsdPage, .nowPlayingBar, .nowPlayingPage')) return
    if (drawn.has(input) || !around || !around.offsetWidth) return
    const box = place(around.parentElement!, around)
    const draw = () =>
      box.root.render(
        <RangeSlider
          label=""
          showValue={false}
          size="sm"
          color={accent()}
          min={Number(input.min || 0)}
          max={Number(input.max || 100)}
          step={Number(input.step) || 1}
          value={Number(input.value)}
          onChange={(value) => {
            input.value = String(value)
            input.dispatchEvent(new Event('input', { bubbles: true }))
            input.dispatchEvent(new Event('change', { bubbles: true }))
          }}
        />,
      )
    box.el.classList.add('jf-lab-slider')
    around.classList.add('jf-lab-hidden-slider')
    draw()
    const stop = mirror(input, 'value', draw)
    drawn.set(input, () => {
      stop()
      around.classList.remove('jf-lab-hidden-slider')
      box.off()
    })
  })
}

/* ---------- phones: the tab bar ---------- */

const ICONS = {
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  movies: 'm18 4 2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4z',
  tvshows: 'M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 1.99-.9 1.99-2L23 5c0-1.1-.9-2-2-2m0 14H3V5h18z',
  favorites: 'm12 21.35-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z',
  search: 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14',
}
type Tab = { value: string; label: string; icon: ReactNode }
const tab = (value: string, label: string, icon: keyof typeof ICONS): Tab => ({ value, label, icon: <svg viewBox="0 0 24 24" fill="currentColor"><path d={ICONS[icon]} /></svg> })

type Api = { getUserViews(o: object, user: string): Promise<{ Items: { Id: string; Name: string; CollectionType?: string }[] }>; getCurrentUserId(): string }
let bar: { root: Root; off(): void } | null = null
let tabs: Tab[] | null = null
/** Whose libraries `tabs` are: someone else may sign in without a reload */
let tabsOf = ''

const [HOME, FAVORITES, SEARCH] = navigator.language.startsWith('de') ? ['Start', 'Favoriten', 'Suche'] : ['Home', 'Favorites', 'Search']
const active = () => {
  const here = location.hash
  return tabs?.find((t) => (t.value.includes('topParentId') ? here.includes(t.value.split('topParentId=')[1].split('&')[0]) : here.split('?')[0] === t.value.split('?')[0] && here.includes('tab=1') === t.value.includes('tab=1')))?.value
}

async function tabBar() {
  const api = (window as unknown as { ApiClient?: Api }).ApiClient
  const user = api?.getCurrentUserId() ?? ''
  const wanted = on && html.classList.contains('layout-mobile') && !!user && !/^#\/(video|login|queue|dashboard|selectserver|wizard)/.test(location.hash)
  html.classList.toggle('jf-lab-tabs', wanted)
  if (!wanted) {
    bar?.off()
    bar = null
    return
  }
  if (!tabs || tabsOf !== user) {
    const views = (await api!.getUserViews({}, user)).Items
    const library = (kind: 'movies' | 'tvshows') => {
      const view = views.find((v) => v.CollectionType === kind)
      return view ? [tab(`#/${kind === 'movies' ? 'movies' : 'tv'}?topParentId=${view.Id}&collectionType=${kind}`, view.Name, kind)] : []
    }
    tabs = [tab('#/home', HOME, 'home'), ...library('movies'), ...library('tvshows'), tab('#/home?tab=1', FAVORITES, 'favorites'), tab('#/search', SEARCH, 'search')]
    tabsOf = user
    // (The page may have changed meanwhile.)
    return tabBar()
  }
  bar ??= place(document.body)
  const here = active()
  bar.root.render(
    <GlassTabBar
      key="bar"
      aria-label="Navigation"
      items={tabs}
      value={here ?? ''}
      onValueChange={(next) => {
        if (next && next !== active()) location.hash = next
      }}
      plain
      lens="liquid"
      className="jf-lab-tabbar"
    />,
  )
}

/* ---------- on and off ---------- */

let on = false
let toaster: ReturnType<typeof place> | null = null
let timer = 0

const watch = new MutationObserver((changes) => {
  let look = false
  for (const change of changes) {
    if (change.type === 'attributes') {
      look ||= open.has(change.target as HTMLElement) || (change.target as Element).matches('.MuiMenu-root')
      continue
    }
    for (const node of change.addedNodes) {
      if (!(node instanceof HTMLElement) || node.closest('.jf-lab-box')) continue
      if (node.matches('.toast')) messages(node)
      else if (node.matches('.dialogContainer, .actionSheet, .MuiMenu-root')) look = true
    }
    look ||= change.removedNodes.length > 0 && open.size > 0
  }
  if (look) menus()
  if (!timer) timer = window.setTimeout(() => { timer = 0; if (on) controls() }, 250)
})

function start() {
  if (on) return
  on = true
  document.head.append(sheet)
  html.classList.add('jf-lab')
  // Made ready while nothing moves, so that the first menu does not wait for its glass.
  const engine = getGlassEngine()
  engine?.prepare(['frame', 'pass'], true)
  engine?.prepare(['frame', 'blob'], true)
  engine?.prepare(['frame', 'bend', 'pass'], true)
  toaster = place(document.body)
  toaster.root.render(<GlassToaster gather={false} side={touch() ? 'top' : 'bottom'} align={touch() ? 'center' : 'end'} offset={touch() ? 76 : 20} labels={{ less: 'Show less', clear: 'Clear' }} />)
  addEventListener('pointerdown', remember, true)
  addEventListener('contextmenu', remember, true)
  addEventListener('keydown', remember, true)
  startMoves()
  watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['aria-hidden', 'class'] })
  addEventListener('hashchange', turned)
  document.addEventListener('viewshow', turned)
  controls()
  void tabBar()
}

function stop() {
  if (!on) return
  on = false
  watch.disconnect()
  removeEventListener('pointerdown', remember, true)
  removeEventListener('contextmenu', remember, true)
  removeEventListener('keydown', remember, true)
  stopMoves()
  removeEventListener('hashchange', turned)
  document.removeEventListener('viewshow', turned)
  open.forEach((close) => close())
  open.clear()
  drawn.forEach((off) => off())
  drawn.clear()
  toaster?.off()
  toaster = null
  void tabBar()
  html.classList.remove('jf-lab')
  sheet.remove()
}

const turned = () => {
  void tabBar()
  setTimeout(() => { if (on) controls() }, 300)
}

/** The one moment that earns it: a wave runs over the page from the switch, and behind it the page is made of glass. */
function sweep(from: Element, change: () => void) {
  const r = from.getBoundingClientRect()
  const plays = sweepPage({ at: { x: r.left + Math.min(r.width / 2, 200), y: r.top + r.height / 2 }, from: 'center', colors: COLORS, under: null, work: Promise.resolve(), change: () => flushSync(change) })
  if (!plays) change()
}

;(window as unknown as { __jfGlassLab: unknown }).__jfGlassLab = { start, stop, sweep, takes }

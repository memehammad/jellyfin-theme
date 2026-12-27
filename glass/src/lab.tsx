// The experimental glass: main.tsx (menus too), and the rest of bilalgursen/liquid-glass for what Jellyfin draws in its own way:
// messages, switches, sliders and, on phones, a tab bar. Built into ../lab.js.
//
// Jellyfin's own controls stay in the page, hidden, and do the work. What is drawn here is their picture: it reads them,
// and presses them when it is pressed. So nothing of Jellyfin's behaviour is written a second time, and with the switch
// off they simply show again.
import { type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { type Root } from 'react-dom/client'
import './main'
import { place, sheet } from './menus'
import { COLORS, startMoves, stopMoves } from './moves'
import { RangeSlider } from './vendor/controls/RangeSlider'
import { Switch } from './vendor/controls/Switch'
import { sweepPage } from './vendor/glass-sweep'
import { GlassTabBar } from './vendor/glass-tab-bar'
import { GlassToaster, toast } from './vendor/glass-toast'



const html = document.documentElement
const accent = () => `rgb(${getComputedStyle(html).getPropertyValue('--accent').trim() || '238, 153, 160'})`
const touch = () => html.classList.contains('jf-glass-touch')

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
  for (const change of changes) {
    if (change.type === 'attributes') continue
    for (const node of change.addedNodes) {
      if (!(node instanceof HTMLElement) || node.closest('.jf-lab-box')) continue
      if (node.matches('.toast')) messages(node)
    }
  }
  if (!timer) timer = window.setTimeout(() => { timer = 0; if (on) controls() }, 250)
})

function start() {
  if (on) return
  on = true
  document.head.append(sheet)
  html.classList.add('jf-lab')
  toaster = place(document.body)
  toaster.root.render(<GlassToaster gather={false} side={touch() ? 'top' : 'bottom'} align={touch() ? 'center' : 'end'} offset={touch() ? 76 : 20} labels={{ less: 'Show less', clear: 'Clear' }} />)
  startMoves()
  watch.observe(document.body, { subtree: true, childList: true })
  addEventListener('hashchange', turned)
  document.addEventListener('viewshow', turned)
  controls()
  void tabBar()
}

function stop() {
  if (!on) return
  on = false
  watch.disconnect()
  stopMoves()
  removeEventListener('hashchange', turned)
  document.removeEventListener('viewshow', turned)
  drawn.forEach((off) => off())
  drawn.clear()
  toaster?.off()
  toaster = null
  void tabBar()
  html.classList.remove('jf-lab')
  // (The sheet stays: the menus use it while the glass is on.)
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

;(window as unknown as { __jfGlassLab: unknown }).__jfGlassLab = { start, stop, sweep }

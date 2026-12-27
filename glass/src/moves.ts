// How the experimental glass moves. Nothing here just fades in: what is pressed turns into what comes next.
//
//   Play            a wave breaks out of the button, behind it a stage that dissolves into the film
//   a title         its poster opens up into the page behind it
//   leaving a film  the picture draws in to the button it came from
//   watched, heart  a splash
//   another page    slides in from the side it lies on
//
// The wave is the library's and one moment only. All the rest is transforms and clips, which cost next to nothing.
import { sweepPage, warmSweep } from './vendor/glass-sweep'

const html = document.documentElement
const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** The theme's own: mauve, accent, pink, white */
export const COLORS = ['#7c5cd6', '#ee99a0', '#f5bde6', '#ffffff']
const SPRING = 'linear(0, 0.35 12%, 0.82 28%, 1.05 42%, 1.07 50%, 1.01 68%, 0.995 80%, 1)'
const OPEN = 'cubic-bezier(0.3, 0.9, 0.2, 1)'

type Point = { x: number; y: number }
const middle = (el: Element): Point => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}
const layer = (name: string) => {
  const el = document.createElement('div')
  el.className = `jf-lab-box ${name}`
  el.setAttribute('aria-hidden', 'true')
  return el
}

/* ---------- pressing Play ---------- */

// The button swells, a wave breaks out of it over the whole page, and behind the wave lies a dark stage with the title's
// own picture and logo. The stage dissolves into the film as soon as that really runs. Jellyfin starts the film as always,
// from the same click, only a moment later.
const FILMS = ['Movie', 'Episode', 'Series', 'Season', 'Video', 'Trailer', 'MusicVideo', 'Recording', 'TvChannel']
const PLAY = '.slide .btnPlay, .itemDetailPage .mainDetailButtons > .btnPlay, .card [data-action="play"].cardOverlayButton, .card [data-action="resume"].cardOverlayButton'
/** A wave with more weight than the library's own ring: it bends further and carries more light. */
const BURST = { anticipation: 0.32, pull: 34, inhale: 70, gatherGlow: 0.5, amplitude: 46, lensWidth: 170, aberration: 0.8, swell: 26, strength: 0.85, rimStrength: 0.8, particleCount: 150, particleReach: 170, blur: 16, travel: 2.9 }
let starting = false
let passing = false

type Film = { id?: string; name: string; picture: string; logo?: string }
const urlOf = (el: Element | null) => (el ? getComputedStyle(el).backgroundImage.match(/url\("([^"]+)"\)/)?.[1] ?? '' : '')

/** What a play button starts, if it is something to watch. */
function filmOf(button: Element): Film | null {
  const slide = button.closest('.slide')
  if (slide) return { name: '', logo: slide.querySelector<HTMLImageElement>('img.logo')?.currentSrc, picture: slide.querySelector<HTMLImageElement>('img.backdrop')?.currentSrc ?? '' }
  const card = button.closest<HTMLElement>('.card')
  if (card) {
    const { type, id } = card.dataset
    if (!FILMS.includes(type ?? '')) return null
    return { id, name: card.querySelector('.cardText')?.textContent?.trim() ?? '', picture: urlOf(card.querySelector('.cardImageContainer')) || card.querySelector<HTMLImageElement>('.cardImageContainer img')?.currentSrc || '' }
  }
  const page = button.closest('.itemDetailPage')
  const about = page?.querySelector<HTMLElement>('.btnPlaystate, .btnUserRating')?.dataset
  if (!page || !FILMS.includes(about?.itemtype ?? about?.type ?? '')) return null
  return { id: about?.id, name: page.querySelector('.itemName')?.textContent?.trim() ?? '', picture: urlOf(document.querySelector('.displayingBackdropImage, .backdropImage')) }
}

/** The stage. It goes by itself: with the first picture of the film, or when it becomes clear that none is coming. */
function stage(film: Film) {
  const el = layer('jf-lab-stage')
  const back = document.createElement('div')
  back.className = 'jf-lab-stage-back'
  if (film.picture) back.style.backgroundImage = `url("${film.picture}")`
  const title = document.createElement('div')
  title.className = 'jf-lab-stage-title'
  el.append(back, title)
  const api = (window as unknown as { ApiClient?: { getUrl(path: string): string } }).ApiClient
  const logo = new Image()
  logo.onload = () => title.replaceChildren(logo)
  // (The name only where there is no logo: it would turn into one before your eyes.)
  logo.onerror = () => { title.textContent = film.name }
  if (film.logo) logo.src = film.logo
  else if (api && film.id) logo.src = api.getUrl(`Items/${film.id}/Images/Logo`)
  else title.textContent = film.name
  document.body.append(el)

  html.classList.add('jf-lab-staged')

  const stop = new AbortController()
  const signal = stop.signal
  const leave = (quick: boolean) => {
    if (signal.aborted) return
    stop.abort()
    clearTimeout(late)
    if (quick) showing = null
    dialogs.disconnect()
    html.classList.remove('jf-lab-staged')
    el.classList.add(quick ? 'jf-lab-stage-off' : 'jf-lab-stage-open')
    setTimeout(() => el.remove(), quick ? 250 : 950)
  }
  const late = setTimeout(() => leave(true), 20_000)
  document.addEventListener('playing', (e) => {
    const media = e.target
    if (!(media instanceof HTMLVideoElement)) return media instanceof HTMLAudioElement && leave(true)
    // (The banner has trailers of its own.)
    if (!media.closest('.videoPlayerContainer')) return
    if ('requestVideoFrameCallback' in media) media.requestVideoFrameCallback(() => leave(false))
    else leave(false)
  }, { capture: true, signal })
  // A question or an error from Jellyfin, or a change of mind
  const dialogs = new MutationObserver((changes) => {
    for (const c of changes) for (const node of c.addedNodes) if (node instanceof HTMLElement && node.matches('.dialogContainer, .toast')) leave(true)
  })
  dialogs.observe(document.body, { childList: true })
  addEventListener('keydown', (e) => e.key === 'Escape' && leave(true), { capture: true, signal })
  el.addEventListener('click', () => leave(true), { signal })
  addEventListener('popstate', () => leave(true), { signal })
}

function played(e: MouseEvent) {
  if (passing || !(e.target instanceof Element)) return
  const button = e.target.closest<HTMLElement>(PLAY)
  if (!button) return
  if (starting) {
    e.preventDefault()
    e.stopImmediatePropagation()
    return
  }
  const film = filmOf(button)
  if (!film) return
  const target = e.target as HTMLElement
  const press = () => {
    passing = true
    try { (target.isConnected ? target : button).click() } finally { passing = false }
  }
  const at = middle(button)
  const plays = sweepPage({
    at,
    from: 'center',
    colors: COLORS,
    under: null,
    tune: { wave: BURST },
    work: Promise.resolve(),
    change: () => {
      stage(film)
      press()
    },
  })
  if (!plays) return
  showing = { film, at }
  e.preventDefault()
  e.stopImmediatePropagation()
  starting = true
  setTimeout(() => { starting = false }, 2500)
  button.animate({ scale: ['1', '0.86', '1.28', '1.18'] }, { duration: 420, easing: 'ease-out' })
}

/* ---------- leaving the film ---------- */

/** The film that is on, and the button it came out of */
let showing: { film: Film; at: Point } | null = null
let before = location.hash

function closeFilm() {
  const from = showing
  showing = null
  if (!from || calm.matches) return
  const el = layer('jf-lab-stage')
  const back = document.createElement('div')
  back.className = 'jf-lab-stage-back'
  if (from.film.picture) back.style.backgroundImage = `url("${from.film.picture}")`
  el.append(back)
  document.body.append(el)
  const far = Math.hypot(innerWidth, innerHeight)
  const spot = (r: number) => `circle(${r}px at ${from.at.x}px ${from.at.y}px)`
  el.animate({ clipPath: [spot(far), spot(far * 0.22), spot(0)], offset: [0, 0.6, 1] }, { duration: 760, delay: 90, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'both' }).finished.finally(() => {
    el.remove()
    splash(from.at, 7, 0.7)
  })
}

/* ---------- a title opens out of its poster ---------- */

let flying: { el: HTMLElement; since: number } | null = null

/** On its way: the poster has been pressed, and the title's page is being fetched. */
function lift(card: HTMLElement) {
  const box = card.querySelector<HTMLElement>('.cardImageContainer')
  const picture = urlOf(box) || box?.querySelector('img')?.currentSrc || ''
  if (!box || !picture || calm.matches) return
  land(0)
  const r = box.getBoundingClientRect()
  const el = layer('jf-lab-fly')
  const sharp = document.createElement('div')
  const soft = document.createElement('div')
  soft.className = 'jf-lab-stage-back'
  sharp.style.backgroundImage = soft.style.backgroundImage = `url("${picture}")`
  sharp.style.cssText += `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`
  sharp.className = 'jf-lab-fly-sharp'
  el.append(soft, sharp)
  document.body.append(el)
  const cut = (t: number, right: number, b: number, l: number, round: number) => `inset(${t}px ${right}px ${b}px ${l}px round ${round}px)`
  const W = innerWidth, H = innerHeight
  const timing = { duration: 620, easing: OPEN, fill: 'both' as const }
  el.animate({ clipPath: [cut(r.top, W - r.right, H - r.bottom, r.left, 16), cut(0, 0, 0, 0, 0)] }, timing)
  const zoom = Math.max(W / r.width, H / r.height)
  const at = middle(box)
  sharp.animate({ transform: ['none', `translate(${W / 2 - at.x}px, ${H / 2 - at.y}px) scale(${zoom})`], opacity: [1, 0] }, { ...timing, easing: 'cubic-bezier(0.4, 0.3, 0.2, 1)' })
  const mine = { el, since: performance.now() }
  flying = mine
  setTimeout(() => { if (flying === mine) land(200) }, 3500)
}

/** The page is there: the picture lets it through. */
function land(ms: number) {
  if (!flying) return
  const { el } = flying
  flying = null
  if (!ms) { el.remove(); return }
  el.animate({ opacity: [1, 0] }, { duration: ms, easing: 'ease', fill: 'both' }).finished.finally(() => el.remove())
}

/* ---------- a splash where something is switched on ---------- */

const MARK = '[data-played], [data-isfavorite], .watchlist-button, .watchlist-icon, .slide .favorite-button'

function splash(at: Point, count = 12, size = 1) {
  if (calm.matches) return
  const el = layer('jf-lab-splash')
  el.style.left = `${at.x}px`
  el.style.top = `${at.y}px`
  document.body.append(el)
  const ring = document.createElement('i')
  ring.className = 'jf-lab-ring'
  el.append(ring)
  ring.animate({ transform: ['scale(0.2)', `scale(${1.5 * size})`], opacity: [1, 0] }, { duration: 560, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' })
  for (let i = 0; i < count; i++) {
    const drop = document.createElement('i')
    const wide = (5 + Math.random() * 9) * size
    const turn = ((i + Math.random() * 0.7) / count) * Math.PI * 2
    const far = (38 + Math.random() * 52) * size
    const x = Math.cos(turn) * far, y = Math.sin(turn) * far
    drop.style.cssText = `width:${wide}px;height:${wide}px;margin:${-wide / 2}px`
    el.append(drop)
    drop.animate(
      { transform: ['translate(0, 0) scale(0.3)', `translate(${x}px, ${y}px) scale(1)`, `translate(${x * 1.15}px, ${y * 1.15 + 34 * size}px) scale(0)`], offset: [0, 0.45, 1], easing: ['cubic-bezier(0.1, 0.8, 0.3, 1)', 'ease-in', 'linear'] },
      { duration: 620 + Math.random() * 260, fill: 'both' },
    )
  }
  setTimeout(() => el.remove(), 950)
}

/* ---------- from page to page ---------- */

/** Where a page lies: the entries of the top bar and of the phone's tab bar, from left to right */
const placeOf = (hash: string) => {
  const id = hash.match(/topParentId=([^&]+)/)?.[1]
  const path = hash.split('?')[0]
  if (id) return 1 + [...document.querySelectorAll('header.MuiAppBar-root a[href*="topParentId="]')].findIndex((a) => a.getAttribute('href')!.includes(id))
  return path === '#/home' ? (hash.includes('tab=1') ? 50 : 0) : path === '#/search' ? 90 : 60
}
let side = 1

function arrived(e: Event) {
  const page = e.target
  if (!(page instanceof HTMLElement)) return
  if (page.matches('.itemDetailPage')) {
    const mine = flying
    if (!mine) { rise(page, 0); return }
    // Jellyfin shows the page before it has anything on it: the picture stays until it does.
    const look = () => {
      if (flying !== mine) return
      const been = performance.now() - mine.since
      const there = [...page.querySelectorAll<HTMLElement>('.mainDetailButtons > .btnPlay')].some((el) => el.offsetWidth)
      if (been < 430 || (!there && been < 2000)) { setTimeout(look, 50); return }
      land(380)
      rise(page, 0)
    }
    look()
    return
  }
  land(200)
  if (calm.matches || page.id === 'videoOsdPage' || html.classList.contains('jf-lab-staged') || scrollY > 0) return
  page.animate({ translate: [`${side * 90}px 0`, '0 0'] }, { duration: 620, easing: SPRING })
}

/** A title's page builds itself from below, one part after the other. */
function rise(page: HTMLElement, wait: number) {
  if (calm.matches || scrollY > 0) return
  page.querySelectorAll<HTMLElement>('.nameContainer, .itemMiscInfo, .mainDetailButtons, .detailPageSecondaryContainer').forEach((el, i) => {
    if (el.offsetWidth) el.animate({ translate: [`0 ${70 + i * 26}px`, '0 0'] }, { duration: 760, delay: wait + i * 45, easing: SPRING, fill: 'backwards' })
  })
}

function moved() {
  const now = location.hash
  if (before.startsWith('#/video') && !now.startsWith('#/video')) closeFilm()
  const step = placeOf(now) - placeOf(before)
  if (step) side = Math.sign(step)
  before = now
}

function pressed(e: MouseEvent) {
  played(e)
  if (e.defaultPrevented || passing || e.button || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return
  const mark = e.target.closest<HTMLElement>(MARK)
  if (mark?.matches('button')) {
    const { played: seen, isfavorite, active } = mark.dataset
    if (![seen, isfavorite, active].includes('true') && !mark.classList.contains('favorited')) splash(middle(mark))
    return
  }
  const card = e.target.closest<HTMLElement>('.card')
  if (!card || e.target.closest('button') || !FILMS.includes(card.dataset.type ?? '') || html.classList.contains('withMultiSelect') || card.querySelector('.itemSelectionPanel')) return
  const action = e.target.closest<HTMLElement>('[data-action]')?.dataset.action ?? 'link'
  if (action === 'link') lift(card)
}

let warm = () => {}

export function startMoves() {
  before = location.hash
  addEventListener('click', pressed, true)
  addEventListener('hashchange', moved)
  document.addEventListener('viewshow', arrived)
  warm = warmSweep(undefined, 'center')
}

export function stopMoves() {
  removeEventListener('click', pressed, true)
  removeEventListener('hashchange', moved)
  document.removeEventListener('viewshow', arrived)
  warm()
  land(0)
}

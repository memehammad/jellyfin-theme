// Pressing Play in the experimental glass: the library's Sweep, as on the "Pay now" button in its docs. The wave leaves the
// button, and behind it is the next page. Only the library's own effects belong here, with its own numbers.
import { sweepPage, warmSweep } from './vendor/glass-sweep'

const html = document.documentElement
/** The theme's own: mauve, accent, pink, white */
export const COLORS = ['#7c5cd6', '#ee99a0', '#f5bde6', '#ffffff']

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

// Behind the wave lies a dark stage with the title's own picture and logo, until the film really runs. Jellyfin starts the
// film as always, from the same click, only a moment later.
const FILMS = ['Movie', 'Episode', 'Series', 'Season', 'Video', 'Trailer', 'MusicVideo', 'Recording', 'TvChannel']
const PLAY = '.slide .btnPlay, .itemDetailPage .mainDetailButtons > .btnPlay, .card [data-action="play"].cardOverlayButton, .card [data-action="resume"].cardOverlayButton'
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
    dialogs.disconnect()
    html.classList.remove('jf-lab-staged')
    el.classList.add(quick ? 'jf-lab-stage-off' : 'jf-lab-stage-open')
    setTimeout(() => el.remove(), quick ? 250 : 700)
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
    work: Promise.resolve(),
    change: () => {
      stage(film)
      press()
    },
  })
  if (!plays) return
  e.preventDefault()
  e.stopImmediatePropagation()
  starting = true
  setTimeout(() => { starting = false }, 2500)
  button.closest('[data-glass-host]')?.dispatchEvent(new Event('jf-pulse'))
}

let warm = () => {}

export function startMoves() {
  addEventListener('click', played, true)
  warm = warmSweep(undefined, 'center')
}

export function stopMoves() {
  removeEventListener('click', played, true)
  warm()
}

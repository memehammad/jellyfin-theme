// Pressing Play in the experimental glass: the library's Sweep, as on the "Pay now" button in its docs. Only the library's
// own effects belong here, with its own numbers.
//
// Jellyfin gets the click as always and nothing is laid over the page. While the film loads, its player is kept unseen, so
// the page stays, and the pressed button's glass keeps pulsing (the library's `pulse`) in place of Jellyfin's spinner.
// When the film runs, the wave leaves the button and the running film is behind it.
import { sweepPage, warmSweep } from './vendor/glass-sweep'

const html = document.documentElement
/** The theme's own: mauve, accent, pink, white */
export const COLORS = ['#7c5cd6', '#ee99a0', '#f5bde6', '#ffffff']

const PLAY = '.slide .btnPlay, .itemDetailPage .mainDetailButtons > .btnPlay, .card [data-action="play"].cardOverlayButton, .card [data-action="resume"].cardOverlayButton'
/** On the page from the press until the film shows: hides the player (lab.css) */
const LOADING = 'jf-lab-loading'
/** On the page while the button's glass pulses: hides Jellyfin's spinner (lab.css) */
const BEATING = 'jf-lab-beating'
/** One pulse after another, as long as the film loads (ms) */
const BEAT = 850

let beat = 0

let from: { x: number; y: number } | null = null
let late = 0

/** Shows the player. Whatever happens, this comes in the end, so the film can never stay hidden. */
function show() {
  from = null
  clearTimeout(late)
  quiet()
  asks.disconnect()
  html.classList.remove(LOADING)
}

/** Jellyfin has something to say or to ask before the film runs, an error most likely: nothing is hidden behind that. */
const asks = new MutationObserver((changes) => {
  for (const change of changes) for (const node of change.addedNodes) if (node instanceof Element && node.matches('.dialogContainer')) return show()
})

function quiet() {
  clearInterval(beat)
  html.classList.remove(BEATING)
}

/** The button's glass pulses until the film runs. Should it go (a card's glass leaves with the mouse), the spinner is back. */
function pulsing(button: Element) {
  const lens = button.closest('[data-glass-host]')
  quiet()
  if (!lens) return
  html.classList.add(BEATING)
  beat = window.setInterval(() => {
    if (lens.isConnected && lens.hasAttribute('data-glass-host')) lens.dispatchEvent(new Event('jf-pulse'))
    else quiet()
  }, BEAT)
}

function pressed(e: MouseEvent) {
  const button = e.target instanceof Element ? e.target.closest(PLAY) : null
  // The light opens the film while it is on (light.js): one effect at a time.
  if (!button || html.classList.contains('jf-light-on')) return
  const r = button.getBoundingClientRect()
  from = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  html.classList.add(LOADING)
  pulsing(button)
  asks.observe(document.body, { childList: true })
  clearTimeout(late)
  late = window.setTimeout(show, 15_000)
}

function runs(e: Event) {
  // Music: there is no film to wait for.
  if (from && e.target instanceof HTMLAudioElement) return show()
  if (!from || !(e.target instanceof HTMLVideoElement) || !e.target.closest('.videoPlayerContainer')) return
  const at = from
  from = null
  quiet()
  if (!sweepPage({ at, from: 'center', colors: COLORS, under: null, work: Promise.resolve(), change: show })) show()
  // (Should the browser put the wave off)
  else late = window.setTimeout(show, 700)
}

/** Jellyfin is on its player page already: nothing is left to turn. */
const arrived = (e: Event) => {
  if (from && (e.target as Element).id === 'videoOsdPage') show()
}

let warm = () => {}

export function startMoves() {
  addEventListener('click', pressed, true)
  document.addEventListener('playing', runs, true)
  document.addEventListener('viewshow', arrived)
  warm = warmSweep(undefined, 'center')
}

export function stopMoves() {
  removeEventListener('click', pressed, true)
  document.removeEventListener('playing', runs, true)
  document.removeEventListener('viewshow', arrived)
  warm()
  show()
}

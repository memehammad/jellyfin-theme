# Jellyfin theme

Theme for Jellyfin 12, for desktop and phones. Dark blue with a coral accent.

| File | Where it goes in Jellyfin |
| --- | --- |
| `theme.css` | Loaded from GitHub Pages, see below |
| `card-hover-grow.js` | JavaScript Injector plugin, script "hover grow" |
| `ambient-backdrop.js` | JavaScript Injector plugin, script "ambient backdrop" |
| `glass/` | Glass for the controls that float over pictures, see below |

Dashboard > Branding > Custom CSS code contains only this:

```css
@import url("https://memehammad.github.io/jellyfin-theme/theme.css");
```

A change to `theme.css` on `main` goes live by itself for every user after about a minute, on the second
page reload at the latest. The two scripts do not update themselves: paste them into the plugin again.

## Liquid glass

Add this as a new script in the JavaScript Injector plugin. It loads the rest from GitHub Pages, so
it updates itself like the theme does:

```js
var s = document.createElement('script');
s.src = 'https://memehammad.github.io/jellyfin-theme/glass/glass.js';
document.head.appendChild(s);
```

What is glass, and what is not:

- Clear glass that bends what is behind it, with colour fringes at the rim: the round buttons on the banner and on a
  title's page, the banner's arrows, and the play button and button row of the hovered card.
- The same in the accent colour: Play on the banner and on a title's page, the main action there.
- Frosted glass with a bent rim: the top bar, because text lies behind it. The menus are frosted in plain CSS.
- Not glass: badges, text, and controls on a plain background, where glass shows nothing.

The lenses swell and lean towards the mouse, give way to a press, and a drop of glass slides to the button under
the mouse in the top bar and in the card's button row.

It is on by default. "Liquid Glass" at the bottom of the user settings menu (click your picture) turns it off, for that browser only.
It never runs in the TV layout. The bending needs a Chromium browser (Chrome, Edge). Safari and Firefox show
light frosted glass instead.

On phones and touch screens the banner's buttons are the same glass. The top bar is frosted glass in
plain CSS there, which stays smooth while scrolling. The buttons on a title's page stay normal, because
they lie below the picture.

`glass.js` also turns off the Dark Reader extension for Jellyfin, with glass on or off.

The lenses are [quick-liquid](https://github.com/amarnath3003/quickLiquid) (MIT). The browser bends the page behind
them itself, so scrolling is as fast as without glass. Looks and motion are set in `glass/src/main.ts`. After an
edit there, run `npm install && npm run build` in `glass/` and commit `engine.js`. A lens goes blind when an element
around it is partly transparent, or when something inside it uses a blend mode.

## Changing colours

The colours are at the top of the "ROOT VARIABLES" section in `theme.css`. When you change
`--accent`, `--dark` or `--darkest`, change the matching `--jf-palette-*` values right below as
well. Jellyfin's own header, toolbars and settings use those.

## Good to know

- Jellyfin 12 does not load custom CSS in the admin dashboard, so the theme has no rules for it.
- The home page also gets styles from Media Bar Enhanced, KefinTweaks and Jellyfin Enhanced.
- Browser extensions such as Dark Reader recolour the theme. Turn them off for Jellyfin when
  checking colours.

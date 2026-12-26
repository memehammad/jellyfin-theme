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

- See-through glass that bends the picture at the rim: the round buttons and arrows on the banner, the buttons on a
  title's page (desktop only, on phones they lie below the picture), and the buttons of the card under the mouse.
- The same in the accent colour: Play on the banner and on a title's page.
- Frosted glass: the top bar and the menus, because text lies behind them.
- Not glass: badges, text, and controls on a plain background, where glass shows nothing.

It is on by default. "Liquid Glass" at the bottom of the user settings menu turns it off, for that browser only.
It never runs in the TV layout.

The browser draws the glass itself (CSS and an SVG displacement filter), so it costs next to nothing. Only Chromium
browsers can bend the picture this way; Safari and Firefox blur it lightly. The look follows
[bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass). That library was used first, but it copies
the page by script and cost a quarter of the frame rate.

`glass.js` also turns off the Dark Reader extension for Jellyfin, which recolours the theme and slows it down.

## Changing colours

The colours are at the top of the "ROOT VARIABLES" section in `theme.css`. When you change
`--accent`, `--dark` or `--darkest`, change the matching `--jf-palette-*` values right below as
well. Jellyfin's own header, toolbars and settings use those.

## Good to know

- Jellyfin 12 does not load custom CSS in the admin dashboard, so the theme has no rules for it.
- The home page also gets styles from Media Bar Enhanced, KefinTweaks and Jellyfin Enhanced.
- Browser extensions such as Dark Reader recolour the theme. Turn them off for Jellyfin when
  checking colours.

# Jellyfin theme

Theme for Jellyfin 12, for desktop and phones. Dark blue with a coral accent.

| File | Where it goes in Jellyfin |
| --- | --- |
| `theme.css` | Loaded from GitHub Pages, see below |
| `card-hover-grow.js` | JavaScript Injector plugin, script "hover grow" |
| `ambient-backdrop.js` | JavaScript Injector plugin, script "ambient backdrop" |
| `glass/` | Optional glass for the controls that float over pictures, see below |

Dashboard > Branding > Custom CSS code contains only this:

```css
@import url("https://memehammad.github.io/jellyfin-theme/theme.css");
```

A change to `theme.css` on `main` goes live by itself for every user after about 10 to 20 minutes
and a page reload. The two scripts do not update themselves: paste them into the plugin again.

## Optional: liquid glass

Add this as a new script in the JavaScript Injector plugin. It loads the rest from GitHub Pages, so
it updates itself like the theme does:

```js
var s = document.createElement('script');
s.src = 'https://memehammad.github.io/jellyfin-theme/glass/glass.js';
document.head.appendChild(s);
```

What is glass, and what is not:

- See-through glass: the round buttons on the banner and on a title's page, the banner's arrows, and the play
  button of the hovered card. This is the library's `<GlassButton tint={0}>`. The hovered card's button row is
  softened a little, because it lies over titles printed on posters.
- Glass in the accent colour: Play on the banner and on a title's page, the main action there.
- Frosted glass: the top bar and the menus, because text lies behind them. The menus are plain CSS.
- Not glass: badges, text, and controls on a plain background, where glass shows nothing.

It is off until someone turns on "Liquid Glass" at the bottom of their user settings page. The
choice counts for that browser only. The switch appears in the desktop layout with a mouse, not on
phones or TVs.

The glass is [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass) (MIT), copied
on 2026-12-26 into `glass/src/vendor`. `dom-snapshot.ts` is changed for Jellyfin's page structure,
search for `CHANGED`. After an edit in `glass/src`, run `npm install && npm run build` in `glass/`
and commit `engine.js`.

## Changing colours

The colours are at the top of the "ROOT VARIABLES" section in `theme.css`. When you change
`--accent`, `--dark` or `--darkest`, change the matching `--jf-palette-*` values right below as
well. Jellyfin's own header, toolbars and settings use those.

## Good to know

- Jellyfin 12 does not load custom CSS in the admin dashboard, so the theme has no rules for it.
- The home page also gets styles from Media Bar Enhanced, KefinTweaks and Jellyfin Enhanced.
- Browser extensions such as Dark Reader recolour the theme. Turn them off for Jellyfin when
  checking colours.

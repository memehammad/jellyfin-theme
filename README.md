# Jellyfin theme

Theme for Jellyfin 12, for desktop and phones. Dark blue with a coral accent.

| File | Where it goes in Jellyfin |
| --- | --- |
| `theme.css` | Loaded from GitHub Pages, see below |
| `card-hover-grow.js` | JavaScript Injector plugin, script "hover grow" |
| `ambient-backdrop.js` | JavaScript Injector plugin, script "ambient backdrop" |

Dashboard > Branding > Custom CSS code contains only this:

```css
@import url("https://memehammad.github.io/jellyfin-theme/theme.css");
```

A change to `theme.css` on `main` goes live by itself for every user after about 10 to 20 minutes
and a page reload. The two scripts do not update themselves: paste them into the plugin again.

## Changing colours

The colours are at the top of the "ROOT VARIABLES" section in `theme.css`. When you change
`--accent`, `--dark` or `--darkest`, change the matching `--jf-palette-*` values right below as
well. Jellyfin's own header, toolbars and settings use those.

## Good to know

- Jellyfin 12 does not load custom CSS in the admin dashboard, so the theme has no rules for it.
- The home page also gets styles from Media Bar Enhanced, KefinTweaks and Jellyfin Enhanced.
- Browser extensions such as Dark Reader recolour the theme. Turn them off for Jellyfin when
  checking colours.

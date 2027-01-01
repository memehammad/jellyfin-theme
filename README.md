# Jellyfin theme

Theme for Jellyfin 12, for desktop and phones. Dark blue with a coral accent.

| File | Where it goes in Jellyfin |
| --- | --- |
| `theme.css` | Loaded from GitHub Pages, see below |
| `card-hover-grow.js` | JavaScript Injector plugin, script "hover grow" |
| `ambient-backdrop.js` | JavaScript Injector plugin, script "ambient backdrop" |
| `row-refresh.js` | Loaded from GitHub Pages by the JavaScript Injector plugin, script "row refresh", see below |
| `title-page.js` | Colour, picture and motion of the title pages, see below. Loaded by `glass/glass.js` |
| `melt.js` | Phones: a title's picture runs on past its edges, mirrored and blurred. Loaded by `glass/glass.js` |
| `banner-boost.js` | JavaScript Injector plugin, script "banner boost", pasted in, see below |
| `light.js` | A light that shows where things happen, see below. Loaded by `glass/glass.js` |
| `poster-warm.js` | Makes posters ready on the server ahead of time, see below. Loaded by `glass/glass.js` |
| `request.js` | A button in the bar to request films and shows, see below. Loaded by `glass/glass.js` |
| `report.js` | "Report a problem" on the page of a film or episode: fixes damaged files and wrong languages, see below. Needs the add-on in `quick-updates`, version 1.3. Loaded by `glass/glass.js` |
| `invite.js` | "Invite a friend" on the home page, and "Invites" in the menu behind your picture, see below. Needs the add-on in `quick-updates`, version 1.5. Loaded by `glass/glass.js` |
| `seerr.js` | Talks to Seerr for the three files around it, and is the page of a title that is not there yet, see below. Loaded by `glass/glass.js` |
| `on-the-way.js` | Requested titles fill up while they download, see below. Loaded by `glass/glass.js` |
| `whats-new.js` | A short message about what is new, shown once to each person. Its sentences, and the day after which it stops, are at the top of the file. Loaded by `glass/glass.js` |
| `picks.js` | "This week's picks" on the home page: a few films from a list that somebody made by hand, new every Friday, see below. Needs the add-on in `quick-updates`, version 1.5.8. Loaded by `glass/glass.js` |
| `arrived.js` | Says once that something you asked for can be watched, with a Play button. Loaded by `glass/glass.js` |
| `search-more.js` | The search page also finds what can be requested. Loaded by `glass/glass.js` |
| `title-window.js` | The window of a title that is not there yet looks like its page, and becomes it, see below. Loaded by `glass/glass.js` |
| `moonfin/coral_night.theme.json` | The same colours for the Moonfin apps (TV, phone), see below |
| `extras.js` | Colour choice, search page, quick jump, music colours, see below. Loaded by `glass/glass.js` |
| `phone-bar.js` | The floating bar at the bottom of phones, see below. Loaded by `glass/glass.js` |
| `player.js` | Video player: floating controls, title and logo, double tap to skip on touch screens, see below. Loaded by `glass/glass.js` |
| `moves.js` | One page melts into the next instead of flashing empty, going back too. Loaded by `glass/glass.js` |
| `kept.js` | Coming back to the home page shows its rows and posters at once. Loaded by `glass/glass.js` |
| `glass/glass.js` | Loads the scripts above that say so. Goes into the JavaScript Injector plugin, see below |

Dashboard > Branding > Custom CSS code contains only this:

```css
@import url("https://memehammad.github.io/jellyfin-theme/theme.css");
```

A change to `theme.css` on `main` goes live by itself for every user after about a minute, on the second
page reload at the latest. The scripts pasted into the plugin do not update themselves: paste them again.

## Refresh button on the home page rows

`row-refresh.js` puts a small refresh button next to each row's title. With a mouse it shows while the row is hovered,
on phones and TVs always. Add this as a new script in the JavaScript Injector plugin; it updates itself like the theme:

```js
var s = document.createElement('script');
s.src = 'https://memehammad.github.io/jellyfin-theme/row-refresh.js';
document.head.appendChild(s);
```

It is for Jellyfin's own home page. The home screen of KefinTweaks has its own button, and is slower to load.

## Faster banner

`banner-boost.js` makes the banner of Media Bar Enhanced appear about 0.4 s earlier. It starts the plugin as soon as the
user is signed in, and answers its first three requests from the previous visit while it fetches new ones for the next.
The list of random titles is therefore one visit old: a title watched in between can still show up once.

Paste the whole file as a new script into the JavaScript Injector plugin. Loading it from GitHub Pages is too late: it has
to run before the plugin starts. So it does not update itself.

## Title pages

Films, shows, seasons, episodes, people, collections and albums. The styles are in "TITLE PAGES" at the end of `theme.css`,
`title-page.js` does what CSS cannot:

- The page takes a dark colour from the title's picture, and the picture melts into it. The colour comes from the blurhash
  that Jellyfin sends along with every title, so nothing is downloaded for it.
- It brings the picture where Jellyfin shows none: narrow windows, the TV layout, people (their portrait), and collections
  (their newest film's).
- Play says what it starts, such as "S1:E4 · 29 min left".
- A season has a button for each other season. The show's picture and logo stay where they are when it changes.
- Motion: text arrives in order, rows rise as they are scrolled in, the picture steps back. It only moves place, size
  and opacity, nothing runs while the page rests, and it is off for people who set their device to reduced motion.

## The scripts

Add this as a new script in the JavaScript Injector plugin. It loads the rest from GitHub Pages, so
it updates itself like the theme does:

```js
var s = document.createElement('script');
s.src = 'https://memehammad.github.io/jellyfin-theme/glass/glass.js';
document.head.appendChild(s);
```

(The name is from the liquid glass this file once was. Servers ask for it under this address, so it keeps it.)
It also turns off the Dark Reader extension for Jellyfin.

In `theme.css`, never use `:has()` on `html`, `body` or a page. The browser then looks at every element again at each small
change, and phones freeze. Set a class from a script instead.

## Light

`glass/glass.js` loads it, so there is nothing to add in Jellyfin. It is off by default. "Light" at the bottom of the user
settings menu turns it on, for that browser only.

It is one light, in the colours of the poster it comes from:

- Browsing: behind the poster under the mouse, or in focus with a remote. It moves along from one to the next.
- Play: the film's screen opens out of the button. The light stays at the edges of the screen until the film runs, in place
  of the spinner. It comes back when the film has to buffer.
- Search: at the search field while Jellyfin looks, then at the first result.

The small stars mean "not there yet": they show while it moves or waits. Nothing is drawn while nothing moves. It needs WebGL.

## Posters ready ahead of time

The first time a poster is shown in a new size, Jellyfin has to shrink it, and a small server needs a moment for each. It
deletes the small copies after 30 days, also those that are looked at daily. `poster-warm.js` asks for the posters of all
films and shows in the size your browser uses, one after the other, while nobody touches the page and nobody plays anything on any device. It only
runs for administrators, starts after a library was opened, and repeats after a week. The page has to stay open for it.

On a test server with two processor cores, a screen full of posters took 1.3 seconds the first time and 0.1 after that.

## Extras

`extras.js` is loaded by `glass.js`, so there is nothing to add in Jellyfin.

- Colour: Settings (click your picture) has eight accent colours at the bottom, for that browser only.
- Quick jump: Ctrl+K, on a Mac Cmd+K, opens a small search from any page except the video player. It finds titles, libraries
  and settings. Arrow keys and Enter open one. Empty, it shows what you were watching.
- Top bar on computers: the libraries are icons, with their names under the mouse. The page you are on shows its name, and so do
  libraries that share an icon. Search is a field in the middle, in windows from 600 pixels wide. Below 1200 pixels the request button is only a plus and the server's name is left out. On TVs the
  tabs are words with a line under the one you are on.
- Phones: a floating bar at the bottom with Home, Favorites, Libraries and search (`phone-bar.js`). It folds up while you scroll
  down. Libraries opens a sheet above it, with entries of plugins under "More". Tablets held upright have it too. TVs, the player and the dashboard keep Jellyfin's bar.
- Phones, while the bar is folded: what you were watching last (or else the next episode), one tap plays it.
- Video player on touch screens: back, play and ahead in the middle of the picture (`player.js`). Tapping twice on the left or
  right skips, every further tap skips again. The lengths are those of Jellyfin's playback settings.
- Video player on phones, tablets and computers: the controls lie in one floating pane, frosted, and the title (or its logo)
  stands above it, with season and episode. On phones held sideways the pane is a single line. Held upright, the light of the
  picture fills the space around it. TVs keep their own player.
- Libraries show outlines of posters while they load. With only a few titles there are no letters on the right.
- Search page: your last searches (kept in the browser, "Clear" removes them), and Jellyfin's suggestions as posters.
- Titles you started show how much is left, in front of the year or the episode.
- What is playing, and the lyrics: the colours of the cover fill the page. It is five by five dots enlarged, so it costs nothing while it stands.
- TV guide: a line at the present time.

In the TV layout the search page stays Jellyfin's own, and there is no quick jump.

When the home page is still empty after 15 seconds, it says so, gives the reason and offers to try again. On TVs it also shows
the browser's version, because there is no console to look into.

## Changing colours

The colours are at the top of the "ROOT VARIABLES" section in `theme.css`. When you change
`--dark` or `--darkest`, change the matching `--jf-palette-*` values right below as well: Jellyfin's own
header, toolbars and settings use those. `--accent` is written twice, with and without commas (`--accent-channel`). The other colours to choose from are under "ACCENT COLOURS",
and once more in `extras.js` for the dots in the settings.

## Good to know

- Jellyfin 12 does not load custom CSS in the admin dashboard, so the theme has no rules for it.
- The home page also gets styles from Media Bar Enhanced, KefinTweaks and Jellyfin Enhanced.
- Browser extensions such as Dark Reader recolour the theme. Turn them off for Jellyfin when
  checking colours.

## Requesting films and shows

`request.js` puts a button into the bar, beside the search: on phones into the bar at the bottom, on TVs into the row of
words. On the home page it is large and filled, everywhere else a small plus. On phones the large one becomes the plus once the
page is scrolled, and opens up again at the top. On computers a small hint points at it on the very first visit. It opens a panel that searches Seerr, shows what is popular
there, and lists the user's own requests. A film is requested with one press, a show asks which seasons. What the library
already has shows "Watch" instead. `glass.js` loads it, so there is nothing to add in Jellyfin.
On phones its place goes to what was being watched last after three visits, and the button is the plus from the start. With nothing to go on with, it stays large.

The window stays open after a request, for more. A bar at its bottom (on TVs beside the search) collects what was requested: the
poster flies in, and it says which library the title is in and how far its download is. "Show" closes the window and goes to the
new posters, which light up for a moment: on the page that is open, or else on the home page.

`seerr.js` asks Seerr through the Backstage add-on below (from version 1.5.7), on the server, so no address or key of Seerr's is in
this repository or in a browser. Address and key are the ones entered in Jellyfin Enhanced, whose Seerr part has to be switched on.
The add-on remembers them, so the window goes on if an update of that plugin changes or removes its own. Everybody asks as
themselves, with Seerr's rights, limits and approvals, and with Jellyfin's age and tag limits.

Without the add-on, or with an older one, the window and the page of a title run on Jellyfin Enhanced's own code, as they did before. To
compare the two in one browser, enter `localStorage.jfSeerrOld = '1'` in its console, and `delete localStorage.jfSeerrOld` to go back.
One thing only the old way does: Jellyfin Enhanced's "Spoiler Guard" switches itself on for requested shows.

A poster is chosen before it shows, and then stays: the one from the library's own provider (such as Better Posters), or Seerr's if
that one takes longer than 1.2 seconds or does not exist. The popular ones are fetched beforehand while the home page is idle, every
6 hours at most, so they are there when the window opens.

Users have to exist in Seerr: "Auto import
Jellyfin users to Seerr" in the plugin's Seerr settings does that by itself.

`search-more.js` does the same on Jellyfin's search page: below what the library has come the titles that are not there yet, with
their Request buttons and the same language switch. It takes the place of Jellyfin Enhanced's "Discover on Seerr" there. Without
the add-on that row stays.

### On the way

`on-the-way.js` puts requested titles that are already out among the other posters: first in "Recently Added" on the home
page, and in the Movies and Shows libraries where they will stand later (sorted by name) or first (sorted otherwise).

- While Sonarr or Radarr looks for a copy, a light wanders over the grey poster ("Searching"). Once
  the search has ended without a result, the light stops and it says "Not found yet": both take a later release by themselves. The
  add-on reads this from Sonarr and Radarr, which also say when a film is not out yet. Without it two minutes are waited. Then the poster fills up with its colours while it downloads and says how long it still takes.
- Once Jellyfin has the title, its own poster loads underneath and ours fades away from it.
- The title's own window (`seerr.js`, or Jellyfin Enhanced's) looks like Jellyfin's page of a title: same picture, colour, logo and places
  (`title-window.js`). Its button fills up the same way and turns into Play. Once Jellyfin has the title with its picture and
  text, the real page loads behind and the window fades into it. Somebody who reads further down is left alone until they are
  back at the top. Back leads to where the window was opened, also to the search in the Request window. The logo comes from
  the add-on (1.5.5) or, with a TMDB key there, from Jellyfin Enhanced; otherwise the name stands there in letters. Jellyfin's
  bars stay above it, and what is pressed there closes it first. Sizes are written in theme.css twice, in "TITLE PAGES"
  and "A TITLE'S WINDOW": what changes in one has to change in the other.
- A show that is partly there keeps its
  own poster with a small mark, and has the button on its page.
- Progress comes from Sonarr and Radarr, so both have to be set up in Jellyfin Enhanced, and its Requests page has to be
  on. Without them titles say "Requested" until they are there. Seerr is only asked for the list of titles, when a page
  with it opens and after a request.
- By themselves these are slow: Sonarr and Radarr look at the download program once a minute, Jellyfin Enhanced keeps their
  answer for 30 seconds, and Jellyfin waits a minute before it takes in a new file. In between, the level moves on by the
  time that is left. The add-on below makes all of it a matter of seconds.
- Requests show for three days, older ones only while they download. What is not out yet stays under "My requests".

`arrived.js` shows a card with Play once a requested title can be watched, also when that happened while nobody was there, or months
after the request. It waits until a video or window is closed, several titles come as one card, and it goes by itself after 14
seconds. A browser only tells of titles that it has seen on their way.

#### Backstage, a small add-on for the server

In Jellyfin: Dashboard > Plugins > Repositories (or Catalog > the gear), add
`https://memehammad.github.io/jellyfin-theme/quick-updates/manifest.json`, install "Backstage" and restart Jellyfin.
Until version 1.5.3 it was called Quick Updates. Its addresses and files still are, so nothing has to be entered again.
For quick updates there is nothing to set: it uses every Sonarr and Radarr that is entered in Jellyfin Enhanced, and no key leaves the server.
An update of Jellyfin Enhanced can't cut it off (from version 1.5.4): it keeps the last settings it could read there, and uses them while that plugin is
missing, turned off or changed. The add-on's page in the dashboard says so then. The Request window uses them as well (from version 1.5.7).

- While somebody has a page open that waits for a title, it presses the "Refresh" of Sonarr's and Radarr's queue whenever a
  page asks: every 2 seconds after a request, every 3 while it downloads, slowly less often (8 at most), and more often again
  near the end. Many people cost no more than one. While nobody waits it only looks for new files, every 20 seconds.
- An imported film, show or episode is put into Jellyfin at once, by reading its own folder only. A better copy or another
  version of something that is there is left to Jellyfin.
- A requested title looks as it will in its library (from version 1.5.5): the poster of the provider that this library is set to
  (such as Better Posters), and for the second language its name, text and logo too. Nothing of it is saved in Jellyfin; the
  pictures lie in its cache folder until the next start.
- Paths may differ between Sonarr/Radarr and Jellyfin (`/library/movies` and `/media/movies`) as long as the film's folder has the
  same name. Otherwise use "Path mappings" in Jellyfin Enhanced.

##### A second Seerr, for another language

Seerr knows one state for each title, so films in two languages need two Seerrs, each with its own Sonarr and Radarr.
Jellyfin Enhanced knows one of them; the other goes into the add-on: Dashboard > Plugins > Backstage.

- Enter its address and API key, press "Test", tick its libraries ("Filme" and "Serien" are already ticked) and save. Its Sonarr and
  Radarr must be entered in Jellyfin Enhanced too, as for the first. No key reaches a browser other than on that settings page.
- The Request window then has a switch, English | German. A title that is here in English can still be requested in German. The
  switch stays as it was left. For people ticked under "People who get the second language first" it starts there each time. "My requests" has both.
- Moonfin's apps have no switch, and their server plugin Moonbase takes a single Seerr. Enter `http://localhost:8096/QuickUpdates/Moonfin` as its Seerr URL
  (with Jellyfin's own port and base URL, if they are others): the people ticked there get the second Seerr in Moonfin, everybody else the one from Jellyfin
  Enhanced. The address answers only this server. Everybody signs in to Seerr once more after it is entered, as do people whose tick changes.
- Posters from the second Seerr have a mark (DE) and stand in its own libraries and their rows on the home page only.
- People ask as themselves, with that Seerr's limits and approvals. It must know them: import the Jellyfin users there, or let the
  add-on do it with somebody's first request (off by default). Who can't see its libraries, or has a parental limit, gets no switch.
- No switch? For administrators the Request window then says why, with a button to the add-on's settings.
- Sonarrs and Radarrs that share a download program each need a category of their own there. Otherwise they take away each other's downloads.

##### "Report a problem" (from version 1.3)

A small flag on the page of a film or an episode (on a show's page it means the episode that was watched last) asks what is wrong,
and mostly fixes it without you.

- "It won't play": the server reads ten seconds at up to seven places, first where the person stopped. It counts packets and
  decodes only whole pictures, one report at a time, so it costs little. The file is "damaged" only if a place can't be read, is empty or
  is missing twice in a row; then another version is looked for at once. Damage between those places can go unseen, and a slow
  connection or a device that can't play the format is not the file's fault. "It still won't play" sends it to you.
- "Wrong language or no sound": a language that the file has starts right away. Otherwise a version in it is found. Offered are English
  and the title's original language, and in the second language's libraries ("Filme", "Serien") only that one.
- "Something else" goes to you.
- Another version comes from the Sonarr or Radarr that the file came from (the paths have to match): the same quality first, never a
  whole season, a cinema recording or something they refuse for another reason than the file that is there. The old file stays until the
  new one is downloaded, and its release is blocked afterwards. Up to three versions are tried. A version that would lose
  the other offered language, which somebody else may watch it in, is only taken if you ask for it.
- The window shows how far it is and can be closed meanwhile. Everybody who may see the title sees it. It goes on after a restart.
- What needs you is in Dashboard > Backstage, in the sidebar: with buttons for another version, and "Done" to take it off the list.
  Administrators get a note on the home page, and if you enter a Discord webhook or an ntfy topic there, a message. What fixed itself
  sends nothing.
- Limits, except for administrators: three replacements for a title in two weeks, five a day and ten reports an hour for each person.
  Nobody can report what they can't see.
- infinidysk may replace a damaged file too if it is set up to do that. Both go through Sonarr and Radarr.

##### "Invite a friend" (from version 1.5)

A slim strip below the second row of the home page while there are invites left or links nobody has used, and "Invites" in the menu behind everybody's
picture, which always stays.
The strip has a circle for each friend, taken or free. Its X puts it away for good in that browser. The window lists the invites you sent: open one to
see its link again, copy or share it, note who it is for (version 1.5.2), or cancel it. It makes a
link that works once, for seven days. The friend opens it, picks a name and a password, and is signed in. TVs don't have it.

- Everybody has three places, administrators as many as they like. An open link takes a place, and so does a friend whose account
  exists. A link that is cancelled or runs out gives the place back, and so does deleting the friend's account.
- The friend sees the libraries of the person who invited them, with the same permissions for live TV, downloads and the like, but
  can't change or delete anything. If that person sees the second language's libraries ("Filme", "Serien"), a switch decides whether
  the friend does too. It is off, except for people who get that language first. What counts is what the person may see
  when the friend joins.
- Anime works the same way (version 1.5.2): "Include anime" is always off at first, and only people who see an anime library themselves get it.
  Every library with "anime" in its name counts, until you tick others in Dashboard > Backstage.
- New friends can upload a photo of themselves right after signing up (version 1.5.3). It is optional.
  The same page links the official Jellyfin app for their phone, and says how to find it on a TV.
- Their first visit starts with a short guide (`guide.js`): six notes, most of them beside the things they are about. It can be skipped, and shows once.
- People with a limit on age, tags or times can't invite, because the friend's account would be a way around it. Invited friends can't
  either, unless you allow it. A link stops working when the person who made it loses the right to invite.
- The friend gets an account at the usual Seerr (the one in Jellyfin Enhanced), and at the second one if they see its libraries. While a
  Seerr does not answer, this is tried again for about two days. Invited accounts are not listed on the sign-in page.
- Dashboard > Backstage has the number, the days, who invited whom, and the address that links start with. Empty, it is the one that the person
  who invites has open. If you enter a Discord webhook or an ntfy topic there, you get a message when somebody joins.
- The page behind a link is `/Join/CODE` on your server, open to everybody who has the link. A reverse proxy that lets only some paths through
  has to let this one through. The codes are 16 random characters, so they can't be guessed.

`quick-updates/build.sh 1.0.1.0` builds a new version with Docker. Jellyfin offers it as an update once it is on `main`.

The plugin's own windows (seasons, details) get the theme's colours everywhere, also on the search page.

##### "This week's picks" (from version 1.5.8)

Every Friday at 5 in the morning, the home page gets up to seven titles from another list, above the newest films (`picks.js`).

- The lists are made by hand by people on [MDBList](https://mdblist.com), who are named in the row. Almost 60 were looked through and are built in
  (`quick-updates/src/Shelves.cs`), with their own for summer, autumn, Halloween, Christmas and Valentine's. None comes back within a year.
- Films rated under 6.5 are left out, even if they are on a list. Your own list is taken as it is.
- It needs a free API key: sign in at MDBList, copy the key from your preferences into Dashboard > Backstage, and save. The first list comes at once.
- A list that you bring into your MDBList account from elsewhere, such as Letterboxd, comes first. A free account holds one.
- The cross in its corner hides the row until the next Friday, for that person on that device.
- Everybody gets the same titles, all from your library, except what they may not see. Anime libraries and the second language's are left out.
- "Add missing films before they are shown" is off at first. With it, next week's list is chosen on Wednesday, and those of its seven films that
  you don't have are requested in Seerr under its owner's name. They get Radarr's tag for streams ("stream", or what you enter) and none for
  downloads. Without such a tag nothing is requested. What hasn't arrived by Friday is replaced with something you have.
- In Dashboard > Backstage you can also pick another list for this week, or never see one again.

### On a TV

The Jellyfin app for Android TV loads neither themes nor web plugins. Moonfin's app for Android TV can request by itself
(Dashboard > Plugins > Moonbase > Integrations > Seerr on the server, then Settings > Integrations > Seerr in the app).
For the same colours there, upload `moonfin/coral_night.theme.json` under Themes on the Moonbase page, then pick
"Coral Night" under Settings > Appearance > App Theme.

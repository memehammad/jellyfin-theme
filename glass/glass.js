/* =====================================================================================================================
   Loads the theme's scripts. The JavaScript Injector plugin on the server asks for this file, so it keeps its name and its
   place, although the liquid glass it was made for is gone.
   A new script only needs a line in FILES.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfScripts) return;
    window.__jfScripts = true;

    var FILES = [
        'title-page.js',      // the pages of films, shows and people
        'melt.js',            // their picture runs on past its edges, mirrored and blurred
        'light.js',           // a light that shows where things happen, with a switch of its own
        'poster-warm.js',     // posters are made ready on the server (administrators only)
        'seerr.js',           // what the theme asks Seerr, and the page of a title that is not there yet
        'on-the-way.js',      // what was asked for, as it downloads
        'arrived.js',         // says once that it has come
        'title-window.js',    // the window of a title that is not there yet
        'request.js',         // the button that asks Seerr for films and shows
        'search-more.js',     // the search page also finds what can be asked for
        'report.js',          // "Something's wrong" on the pages of films and episodes
        'invite.js',          // "Invite a friend"
        'picks.js',           // a few films for the week, on the home page
        'whats-new.js',       // says once what has changed
        'extras.js',          // colour, search page, quick jump and more
        'phone-bar.js',       // the floating bar at the bottom of phones
        'player.js',          // the video player
        'moves.js',           // one page melts into the next
        'kept.js'             // coming back shows what was there
    ];
    var BASE = document.currentScript.src.replace(/[^/]*$/, '');

    /* Tells the Dark Reader extension that this page is already dark. It recoloured the theme and slowed scrolling. */
    var lock = document.createElement('meta');
    lock.name = 'darkreader-lock';
    document.head.appendChild(lock);

    FILES.forEach(function (file) {
        var s = document.createElement('script');
        s.src = BASE + '../' + file;
        document.head.appendChild(s);
    });

    /* The glass is gone, and so is what it remembered */
    try { ['jfThemeGlass', 'jfThemeGlassLab'].forEach(function (key) { localStorage.removeItem(key); }); } catch (e) { /* storage blocked */ }

    /* Browsers keep these files for 10 minutes. Ask for newer ones once the page is up, so that a change shows on the
       next reload. Unchanged files are not downloaded again. */
    setTimeout(function () {
        ['../theme.css', 'glass.js'].concat(FILES.map(function (file) { return '../' + file; })).forEach(function (file) {
            fetch(new URL(file, BASE), { cache: 'no-cache' }).catch(function () { /* offline: keep the old one */ });
        });
    }, 5000);
}());

/* =====================================================================================================================
   TITLE PAGES for Jellyfin: film, show, season, episode, person, collection, album. Companion to "TITLE PAGES" in theme.css.
   - The page takes its colour from the title's picture. Jellyfin sends a tiny description of every picture along (its
     "blurhash"), so nothing is downloaded or measured for that. Only pictures without one are looked at themselves.
   - The picture itself where Jellyfin shows none: narrow windows, the TV layout, collections (one of their films),
     and people (their portrait).
   - Play says what it starts and how long it still takes: "Resume  S1:E4 · 29 min left".
   - A season's page has a button for each of the other seasons.
   - Reviews, awards and content warnings from Jellyfin Enhanced become rows of the page.
   Loaded by glass/glass.js, so it updates itself.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfTitlePage) return;
    window.__jfTitlePage = true;

    var root = document.documentElement;
    var turn = 0;                // rises with every page, so that a slow answer for an old page is dropped
    var ours = null;             // the picture this script brought
    var guard = null;            // looks at Jellyfin's
    var filled = null;           // waits for Jellyfin to fill the page
    var step = null;             // the way from one season to the next
    var watch = null;            // looks at the page's own buttons
    var colours = new Map();     // picture -> its two colours

    /* ---------- colours ---------- */
    var DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';

    function number(text) {
        for (var i = 0, v = 0; i < text.length; i++) v = v * 83 + DIGITS.indexOf(text[i]);
        return v;
    }

    function linear(v) {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }

    function signedSquare(v) { return v < 0 ? -v * v : v * v; }

    /* 16 x 9 points of the picture a blurhash describes, as linear RGB (https://github.com/woltapp/blurhash) */
    function pointsOfHash(hash) {
        var size = number(hash[0]), nx = size % 9 + 1, ny = Math.floor(size / 9) + 1;
        if (hash.length !== 4 + 2 * nx * ny) return null;
        var most = (number(hash[1]) + 1) / 166, first = number(hash.slice(2, 6));
        var waves = [[linear(first >> 16), linear(first >> 8 & 255), linear(first & 255)]];
        for (var i = 1; i < nx * ny; i++) {
            var v = number(hash.slice(4 + i * 2, 6 + i * 2));
            waves.push([Math.floor(v / 361), Math.floor(v / 19) % 19, v % 19].map(function (d) { return signedSquare((d - 9) / 9) * most; }));
        }
        var points = [];
        for (var y = 0; y < 9; y++) for (var x = 0; x < 16; x++) {
            var p = [0, 0, 0];
            for (var w = 0; w < waves.length; w++) {
                var b = Math.cos(Math.PI * (x + 0.5) / 16 * (w % nx)) * Math.cos(Math.PI * (y + 0.5) / 9 * Math.floor(w / nx));
                for (var c = 0; c < 3; c++) p[c] += waves[w][c] * b;
            }
            points.push(p);
        }
        return points;
    }

    /* The same from the picture itself */
    function pointsOfImage(image) {
        var canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 9;
        var pen = canvas.getContext('2d', { willReadFrequently: true });
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(image, 0, 0, 16, 9);
        var d = pen.getImageData(0, 0, 16, 9).data, points = [];     // throws for a picture from another server
        for (var i = 0; i < d.length; i += 4) points.push([linear(d[i]), linear(d[i + 1]), linear(d[i + 2])]);
        return points;
    }

    /* Oklab: equal steps look equal there, so every page is equally dark whatever its hue */
    function toLab(p) {
        var r = Math.max(0, p[0]), g = Math.max(0, p[1]), b = Math.max(0, p[2]);
        var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return [
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
        ];
    }

    function toRgb(light, chroma, hue) {
        var a = chroma * Math.cos(hue), b = chroma * Math.sin(hue);
        var l = Math.pow(light + 0.3963377774 * a + 0.2158037573 * b, 3);
        var m = Math.pow(light - 0.1055613458 * a - 0.0638541728 * b, 3);
        var s = Math.pow(light - 0.0894841775 * a - 1.291485548 * b, 3);
        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
        ].map(function (v) {
            v = Math.min(1, Math.max(0, v));
            return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
        }).join(', ');
    }

    function coloursOf(points) {
        var a = 0, b = 0, all = 0;
        points.forEach(function (p) {
            var c = toLab(p), weight = c[0] * c[0] + c[1] * c[1] + 0.00001;   // the colourful parts count, not the grey ones
            a += c[0] * weight;
            b += c[1] * weight;
            all += weight;
        });
        a /= all;
        b /= all;
        var chroma = Math.sqrt(a * a + b * b), hue = Math.atan2(b, a);
        return { ground: toRgb(0.2, Math.min(0.042, chroma * 0.55), hue), tint: toRgb(0.82, Math.min(0.08, chroma), hue) };
    }

    /* For the window of a title that is not in the library yet (title-window.js): the colours of any picture */
    window.jfColours = function (url) {
        if (colours.has(url)) return Promise.resolve(colours.get(url));
        return load(url, true).then(function (image) {
            colours.set(url, coloursOf(softened(pointsOfImage(image))));
            return colours.get(url);
        });
    };
    /* As soft as Jellyfin's tiny descriptions are (6 by 4 waves), so that the same picture gives the same colour */
    function softened(points) {
        var soft = points.map(function () { return [0, 0, 0]; });
        for (var wy = 0; wy < 4; wy++) for (var wx = 0; wx < 6; wx++) {
            var basis = points.map(function (p, i) { return Math.cos(Math.PI * wx * (i % 16 + 0.5) / 16) * Math.cos(Math.PI * wy * (Math.floor(i / 16) + 0.5) / 9); });
            for (var c = 0; c < 3; c++) {
                var much = 0;
                points.forEach(function (p, i) { much += p[c] * basis[i]; });
                much *= (wx ? 2 : 1) * (wy ? 2 : 1) / points.length;
                basis.forEach(function (b, i) { soft[i][c] += much * b; });
            }
        }
        return soft;
    }

    function paint(c) {
        root.style.setProperty('--jf-ground', c.ground);
        root.style.setProperty('--jf-tint', c.tint);
    }

    function unpaint() {
        root.style.removeProperty('--jf-ground');
        root.style.removeProperty('--jf-tint');
    }

    /* ---------- the picture ---------- */
    function hashOf(item, kind, tag) {
        var all = item.ImageBlurHashes && item.ImageBlurHashes[kind];
        return all && all[tag];
    }

    /* What stands behind this title: { url, hash, kind }, or null */
    function pictureOf(item, api) {
        var wide = Math.min(3840, Math.round(window.innerWidth * (window.devicePixelRatio || 1)));
        function backdrop(id, tag) {
            return { kind: 'backdrop', hash: hashOf(item, 'Backdrop', tag), url: api.getScaledImageUrl(id, { type: 'Backdrop', maxWidth: wide, tag: tag }) };
        }
        if (item.BackdropImageTags && item.BackdropImageTags.length) return backdrop(item.Id, item.BackdropImageTags[0]);
        if (item.ParentBackdropImageTags && item.ParentBackdropImageTags.length) return backdrop(item.ParentBackdropItemId, item.ParentBackdropImageTags[0]);
        var primary = item.ImageTags && item.ImageTags.Primary;
        if (primary && (item.Type === 'Person' || item.Type === 'MusicArtist')) {
            return { kind: 'portrait', hash: hashOf(item, 'Primary', primary), url: api.getScaledImageUrl(item.Id, { type: 'Primary', maxWidth: 1000, tag: primary }) };
        }
        return null;
    }

    /* A collection without a picture of its own shows the one of its newest title that has one */
    function pictureInside(item, api, user) {
        return api.getItems(user, { ParentId: item.Id, ImageTypes: 'Backdrop', SortBy: 'ProductionYear', SortOrder: 'Descending', Limit: 1, EnableTotalRecordCount: false }).then(function (r) {
            return r.Items[0] ? pictureOf(r.Items[0], api) : null;
        });
    }

    function load(url, elsewhere) {
        return new Promise(function (done, fail) {
            var image = new Image();
            if (elsewhere) image.crossOrigin = 'anonymous';
            image.onload = function () { done(image); };
            image.onerror = fail;
            image.src = url;
        });
    }

    /* The veil the picture melts into the page with (see .jf-veil in theme.css). It lies in the layer above Jellyfin's
       pictures, as does the one this script brings: KefinTweaks throws out whatever is more than two in theirs. */
    function drawVeil() {
        var above = document.querySelector('.backgroundContainer');
        if (!above || above.querySelector('.jf-veil')) return;
        var veil = document.createElement('div');
        veil.className = 'jf-veil';
        above.appendChild(veil);
    }

    function takeAway() {
        if (ours) ours.remove();
        ours = null;
    }

    function tagOf(text) { return (/[?&]tag=(\w+)/.exec(text) || [])[1]; }

    /* Jellyfin has two places for pictures and uses them in turn. What the last title left there sinks into the page's
       colour; a new picture in the same place is this title's again. With several pictures Jellyfin goes from one to the
       next, and the colour goes along. */
    function follow(item, picture) {
        var behind = document.querySelector('.backdropContainer');
        if (guard) guard.disconnect();
        if (!behind) return;
        var mine = picture && tagOf(picture.url), hashes = item.ImageBlurHashes && item.ImageBlurHashes.Backdrop || {}, shown = mine;
        behind.querySelectorAll('.backdropImage').forEach(function (el) {
            var tag = tagOf(el.style.backgroundImage);
            el.jfOld = tag && el.jfLast === el.style.backgroundImage && tag !== mine && !hashes[tag] ? el.style.backgroundImage : null;
            el.classList.toggle('jf-old', !!el.jfOld);
        });
        guard = new MutationObserver(function () {
            behind.querySelectorAll('.backdropImage').forEach(function (el) {
                if (el.jfOld && el.style.backgroundImage !== el.jfOld) {
                    el.jfOld = null;
                    el.classList.remove('jf-old');
                }
            });
            var now = behind.querySelector('.displayingBackdropImage:not(.jf-old)');
            if (!now) return;
            takeAway();
            var tag = tagOf(now.style.backgroundImage), points = tag !== shown && hashes[tag] && pointsOfHash(hashes[tag]);
            if (points) paint(coloursOf(points));
            shown = tag;
        });
        guard.observe(behind, { subtree: true, attributeFilter: ['class', 'style'] });
    }

    function bring(page, item, picture, mine) {
        root.dataset.jfPicture = picture ? picture.kind : 'none';
        page.classList.toggle('jf-plain', !picture);
        follow(item, picture);
        if (!picture) return;

        var known = picture.hash && pointsOfHash(picture.hash);
        if (known) paint(coloursOf(known));
        else if (colours.has(picture.url)) paint(colours.get(picture.url));

        var phone = root.classList.contains('layout-mobile');
        var spot = page.querySelector('.itemBackdrop');
        var behind = document.querySelector('.backdropContainer');
        function shownAlready() {
            return phone ? !spot || /url/.test(spot.style.backgroundImage) : !behind || behind.querySelector('.displayingBackdropImage:not(.jf-old)');
        }
        /* (Jellyfin brings it itself on phones, and in wide windows on a computer) */
        var jellyfins = picture.kind === 'backdrop' && !picture.borrowed && (phone || root.classList.contains('layout-desktop') && window.innerWidth >= 1000);
        if (jellyfins && (known || colours.has(picture.url))) return;

        load(picture.url).then(function (image) {
            if (!known && !colours.has(picture.url)) {
                try { colours.set(picture.url, coloursOf(pointsOfImage(image))); } catch (e) { /* the theme's own colour then */ }
            }
            if (mine !== turn) return;
            if (!known && colours.has(picture.url)) paint(colours.get(picture.url));
            if (jellyfins || shownAlready()) return;
            if (phone) {
                spot.style.backgroundImage = 'url("' + picture.url + '")';
                return;
            }
            takeAway();
            var above = document.querySelector('.backgroundContainer');
            if (!above) return;
            ours = document.createElement('div');
            ours.className = 'backdropImage displayingBackdropImage jf-picture';
            ours.style.backgroundImage = 'url("' + picture.url + '")';
            above.prepend(ours);
        }).catch(function () { /* no picture then */ });
    }

    /* ---------- what Play starts ---------- */
    var LEFT = { en: ['', ' left'], de: ['noch ', ''] };

    function timeLeft(ticks) {
        var minutes = Math.max(1, Math.round(ticks / 600000000)), hours = Math.floor(minutes / 60);
        var words = LEFT[(root.lang || 'en').slice(0, 2)] || ['', ''];
        return words[0] + (hours ? hours + ' h ' : '') + (minutes % 60 || !hours ? minutes % 60 + ' min' : '') .trim() + words[1];
    }

    /* The episode Jellyfin's Play picks: the next one up, or in another season the first that is not seen */
    function nextEpisode(item, api, user) {
        return api.getNextUpEpisodes({ SeriesId: item.SeriesId || item.Id, UserId: user, Limit: 1 }).then(function (r) {
            var next = r.Items[0];
            if (item.Type === 'Series' || next && next.SeasonId === item.Id) return next;
            return api.getEpisodes(item.SeriesId, { SeasonId: item.Id, UserId: user }).then(function (all) {
                return all.Items.filter(function (e) { return !e.UserData.Played && e.LocationType !== 'Virtual'; })[0];
            });
        });
    }

    function label(page, item, episode) {
        var data = (episode || item).UserData || {}, length = (episode || item).RunTimeTicks;
        var begun = data.PlaybackPositionTicks > 0 && length;
        var parts = [];
        if (episode && episode.IndexNumber != null) parts.push('S' + episode.ParentIndexNumber + ':E' + episode.IndexNumber);
        if (begun) parts.push(timeLeft(length - data.PlaybackPositionTicks));
        page.querySelectorAll('.mainDetailButtons > .btnPlay').forEach(function (play) {
            var from = play.getBoundingClientRect().width;
            if (parts.length) play.dataset.more = parts.join(' · ');
            else delete play.dataset.more;
            if (begun) {
                play.dataset.done = '';
                play.style.setProperty('--done', (data.PlaybackPositionTicks / length * 100).toFixed(1) + '%');
            } else {
                delete play.dataset.done;
            }
            grow(play, 'width', from, 600);
        });
    }

    function sayWhatPlays(page, item, api, user, mine) {
        if (item.Type === 'Series' || item.Type === 'Season') {
            nextEpisode(item, api, user).then(function (episode) { if (mine === turn) label(page, item, episode); }).catch(function () { /* just "Play" then */ });
        } else {
            label(page, item.MediaType === 'Video' ? item : {});
        }
    }

    /* ---------- motion ---------- */
    var OUT = 'cubic-bezier(.16, 1, .3, 1)';
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* From one size to another, for what CSS cannot count: a button's words, a text's lines */
    function grow(el, side, from, time) {
        var to = el.getBoundingClientRect()[side];
        if (still.matches || !el.animate || !from || Math.abs(to - from) < 2) return;
        var a = {}, b = {};
        a[side] = from + 'px';
        b[side] = to + 'px';
        a.overflow = b.overflow = 'hidden';
        if (side === 'width') a.minWidth = b.minWidth = '0';
        el.animate([a, b], { duration: time, easing: OUT });
    }

    /* The page starts moving at the very moment Jellyfin fills it, so nothing is held back for it */
    function arrive(page, id) {
        var name = page.querySelector('.nameContainer');
        if (filled) filled.disconnect();
        if (!name || page.jfShown === id) return;              // back on a page that is still there
        if (!step) delete page.dataset.jfIn;
        filled = new MutationObserver(function () {
            if (!name.textContent.trim()) return;
            filled.disconnect();
            page.jfShown = id;
            page.dataset.jfIn = step && step.id === id ? 'side' : 'new';
            page.dataset.jfFresh = '';
            setTimeout(function () { delete page.dataset.jfFresh; }, 700);
        });
        /* KefinTweaks puts a row of episodes into a show's page a little later: it makes its own room, what is below glides */
        var box = page.querySelector('.detailSection');
        if (box && !box.jfSeen) {
            box.jfSeen = new MutationObserver(function (changes) {
                changes.forEach(function (c) {
                    c.addedNodes.forEach(function (n) { if (n.matches && n.matches('.series-episodes-section')) grow(n, 'height', 1, 700); });
                });
            });
            box.jfSeen.observe(box, { childList: true });
        }
        filled.observe(name, { childList: true, subtree: true });
    }

    /* Jellyfin Enhanced writes reviews, awards and content warnings into the text column. They are rows, so they go to the rows: after the
       people, before "More Like This". The plugin finds them there too. */
    function toRows(page) {
        var text = page.querySelector('.detailSectionContent'), last = page.querySelector('#guestCastCollapsible');
        if (!text || !last || text.jfRows) return;
        function move() {
            var above = last;
            ['.je-ddd-section', '.tmdb-reviews-section', '.je-awards-section'].forEach(function (kind) {
                var row = page.querySelector(kind);
                if (!row) return;
                if (row.previousElementSibling !== above) above.after(row);
                above = row;
            });
        }
        text.jfRows = new MutationObserver(move);
        text.jfRows.observe(text, { childList: true });
        move();
    }

    /* "Show more" opens the text instead of jumping */
    document.addEventListener('click', function (e) {
        var more = e.target.closest && e.target.closest('#itemDetailPage .overview-expand');
        var text = more && more.closest('.detailSectionContent').querySelector('.overview');
        if (!text) return;
        var from = text.getBoundingClientRect().height;
        var changed = new MutationObserver(function () {
            changed.disconnect();
            grow(text, 'height', from, 450);
        });
        changed.observe(text, { attributeFilter: ['class'] });
    }, true);

    /* Jellyfin adds its answer to that button again each time it fills the page, which it does twice for a film with several
       versions. Two answers open the text and close it again, so only the newest one counts. */
    function answerOnce(page) {
        var more = page.querySelector('.overview-expand'), add = EventTarget.prototype.addEventListener, last;
        if (!more || more.jfOnce) return;
        more.jfOnce = true;
        more.addEventListener = function (type, answer) {
            if (type === 'click') {
                if (last) more.removeEventListener('click', last);
                last = answer;
            }
            return add.apply(more, arguments);
        };
    }

    /* ---------- from season to season ---------- */
    function seasonBar(all, id) {
        var bar = document.createElement('nav');
        bar.className = 'jf-seasons focuscontainer-x';
        all.forEach(function (season, i) {
            var link = document.createElement('a');
            link.href = '#/details?id=' + season.Id + '&serverId=' + season.ServerId;
            link.textContent = season.Name;
            if (season.Id === id) link.setAttribute('aria-current', 'page');
            link.addEventListener('click', function () {
                var here = bar.querySelector('[aria-current]');
                if (season.Id === id || !here) return;
                step = { id: season.Id, all: all, page: bar.closest('#itemDetailPage'), left: here.offsetLeft, width: here.offsetWidth, scroll: bar.scrollLeft,
                    way: i > all.findIndex(function (s) { return s.Id === id; }) ? 1 : -1 };
            });
            bar.appendChild(link);
        });
        return bar;
    }

    function place(page, bar) {
        var old = page.querySelector('.jf-seasons'), list = page.querySelector('#listChildrenCollapsible');
        if (old) old.remove();
        if (!list || !bar) return;
        list.before(bar);
        var here = bar.querySelector('[aria-current]');
        if (here) bar.scrollLeft = here.offsetLeft - (bar.clientWidth - here.offsetWidth) / 2;
    }

    function seasons(page, item, api, user, mine) {
        if (item.Type !== 'Season') return place(page, null);
        if (step && step.id === item.Id) return;                // it is there already
        api.getSeasons(item.SeriesId, { UserId: user }).then(function (r) {
            if (mine === turn) place(page, r.Items.length > 1 ? seasonBar(r.Items, item.Id) : null);
        }).catch(function () { /* the way over the show is still there */ });
    }

    /* The next season's page starts out as the last one, so that only what differs is seen to change */
    function carryOver(page) {
        var last = step.page;
        if (!last) return;
        if (last !== page) {
            var logo = page.querySelector('.detailLogo'), old = last.querySelector('.detailLogo');
            if (logo && old) {
                logo.className = old.className;
                logo.style.backgroundImage = old.style.backgroundImage;
            }
            /* (the phone's picture itself moves over: a copy would be blank for a moment) */
            var spot = page.querySelector('.itemBackdrop'), before = last.querySelector('.itemBackdrop');
            if (spot && before) {
                var copy = before.cloneNode(true);
                before.replaceWith(copy);
                var melted = copy.nextElementSibling;
                spot.replaceWith(before);
                if (melted && melted.classList.contains('jf-melt')) { melted.classList.add('jf-still'); before.after(melted); }
            }
            ['.nameContainer', '.itemMiscInfo-primary'].forEach(function (part) {
                var a = last.querySelector(part), b = page.querySelector(part);
                if (a && b) b.innerHTML = a.innerHTML;
            });
            var links = page.querySelector('.itemExternalLinks'), others = last.querySelector('.itemExternalLinks');
            if (links && others) {
                links.className = others.className;
                links.innerHTML = others.innerHTML;
            }
            /* (only which buttons there are: what they do belongs to Jellyfin) */
            page.querySelectorAll('.mainDetailButtons > button').forEach(function (button) {
                var name = /btn\w+/.exec(button.className), twin = name && last.querySelector('.mainDetailButtons > .' + name[0]);
                if (!twin) return;
                button.classList.toggle('hide', twin.classList.contains('hide'));
                if (twin.title) button.title = twin.title;
            });
            page.dataset.jfType = 'Season';
            page.dataset.jfIn = 'carried';
        }
        place(page, seasonBar(step.all, step.id));
        page.style.setProperty('--jf-from', step.way * 48 + 'px');
        page.style.setProperty('--jf-below', '0px');
        slide(page.querySelector('.jf-seasons'));
    }

    function slide(bar) {
        var here = bar && bar.querySelector('[aria-current]');
        if (!here || still.matches || !here.animate) return;
        var mark = document.createElement('i');
        mark.style.cssText = 'left:' + here.offsetLeft + 'px;top:' + here.offsetTop + 'px;width:' + here.offsetWidth + 'px;height:' + here.offsetHeight + 'px';
        bar.appendChild(mark);
        mark.animate([{ left: step.left + 'px', width: step.width + 'px' }, { left: here.offsetLeft + 'px', width: here.offsetWidth + 'px' }], { duration: 500, easing: OUT })
            .onfinish = function () { mark.remove(); };
    }

    /* ---------- coming and going ---------- */
    function leave() {
        turn++;
        step = null;
        takeAway();
        if (guard) guard.disconnect();
        guard = null;
        document.querySelectorAll('.backdropImage.jf-old').forEach(function (el) { el.classList.remove('jf-old'); });
        if (filled) filled.disconnect();
        if (watch) watch.disconnect();
        watch = null;
        unpaint();
        root.classList.remove('jf-title', 'jf-title-away');
        delete root.dataset.jfPicture;
    }

    function pageId() { return new URLSearchParams(location.hash.split('?')[1] || '').get('id'); }

    function enter(page) {
        turn++;
        takeAway();
        if (watch) watch.disconnect();
        var mine = turn, api = window.ApiClient;
        var id = pageId();
        root.classList.add('jf-title');
        drawVeil();
        if (!id || !api) return;
        var user = api.getCurrentUserId();
        api.getItem(user, id).then(function (item) {
            if (mine !== turn) return;
            page.dataset.jfType = item.Type;
            var picture = pictureOf(item, api);
            if (picture || item.Type !== 'BoxSet') bring(page, item, picture, mine);
            else {
                pictureInside(item, api, user).then(function (p) {
                    if (p) p.borrowed = true;
                    if (mine === turn) bring(page, item, p, mine);
                }).catch(function () { if (mine === turn) bring(page, item, null, mine); });
            }
            seasons(page, item, api, user, mine);
            sayWhatPlays(page, item, api, user, mine);
            /* Watched or not, and the place it was stopped at: Jellyfin changes its buttons, then ours follow */
            var wait = 0;
            watch = new MutationObserver(function () {
                clearTimeout(wait);
                wait = setTimeout(function () {
                    if (mine !== turn) return;
                    api.getItem(user, id).then(function (now) { if (mine === turn) sayWhatPlays(page, now, api, user, mine); }).catch(function () {});
                }, 400);
            });
            page.querySelectorAll('.mainDetailButtons > .btnPlay, .mainDetailButtons > .btnPlaystate').forEach(function (b) {
                watch.observe(b, { attributeFilter: ['title', 'data-played', 'data-action'] });
            });
        }).catch(function () { /* the page stays as Jellyfin made it */ });
    }

    document.addEventListener('viewbeforeshow', function (e) {
        if (e.target.id !== 'itemDetailPage') leave();
        else {
            root.classList.add('jf-title');
            drawVeil();
            document.querySelectorAll('.backdropContainer > .backdropImage').forEach(function (el) { el.jfLast = el.style.backgroundImage; });
            var id = pageId();
            if (step && step.id !== id) step = null;
            e.target.style.removeProperty('--jf-from');
            e.target.style.removeProperty('--jf-below');
            if (step) carryOver(e.target);
            answerOnce(e.target);
            toRows(e.target);
            arrive(e.target, id);
        }
    }, true);
    document.addEventListener('viewshow', function (e) {
        if (e.target.id === 'itemDetailPage') enter(e.target);
        else leave();
    }, true);

    /* Browsers that cannot tie the picture to the scrolling (Firefox) let it step back in one go */
    if (!(window.CSS && CSS.supports('animation-timeline: scroll()'))) {
        window.addEventListener('scroll', function () {
            root.classList.toggle('jf-title-away', window.scrollY > window.innerHeight * 0.35 && root.classList.contains('jf-title'));
        }, { passive: true });
    }

    var open = document.querySelector('#itemDetailPage:not(.hide)');
    if (open) {
        toRows(open);
        arrive(open, pageId());
        enter(open);
    }
}());

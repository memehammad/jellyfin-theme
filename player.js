/* =====================================================================================================================
   PLAYER on phones, tablets and computers. Looks are in theme.css ("PLAYER"), and hang on jf-player on <html>.
   Adds what is on (the film's lettering or its name) and the number of seconds on the two buttons that skip.
   On phones held upright the empty space around the picture takes on its light.
   Tapping twice on the left or right of the picture skips back or ahead, every further tap skips again. It presses
   Jellyfin's own buttons, so the lengths set in the playback settings count. Twice in the middle is still full screen.
   Loaded by glass/glass.js. Works without the glass.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfPlayer) return;
    window.__jfPlayer = true;

    var AGAIN = 400, REST = 650;
    var last = null, run = null, down = null, touched = false;

    function page() { return document.querySelector('#videoOsdPage:not(.hide)'); }
    function onControl(e) { return !!e.target.closest('button, input, a, .osdControls, .upNextContainer, .skinHeader, .dialogContainer, .dialogBackdrop, .actionSheet, .MuiModal-root'); }
    /* Left and right third of the picture */
    function side(x) { var w = window.innerWidth; return x < w * .36 ? -1 : x > w * .64 ? 1 : 0; }
    function seconds(way) {
        var a = window.ApiClient, user = a && a.getCurrentUserId && a.getCurrentUserId();
        var set = parseInt(localStorage.getItem(user + (way > 0 ? '-skipForwardLength' : '-skipBackLength')), 10);
        return Math.round((set || (way > 0 ? 30000 : 10000)) / 1000);
    }

    /* ---------- the name, and the seconds on the buttons ---------- */
    var root = document.documentElement, shown = '', now = null;
    function line(tag, text) { var e = document.createElement(tag); e.textContent = text; return e; }
    function name(p) {
        /* Jellyfin's heart knows the id of what is on, also after the next episode has started */
        var heart = p.querySelector('.btnUserRating'), id = heart && heart.dataset.id, a = window.ApiClient, box = p.querySelector('.osdControls');
        if (!id || !box || !a) return;
        if (!now) { now = document.createElement('div'); now.className = 'jf-title-now'; }
        if (now.parentNode !== box) box.insertBefore(now, box.firstChild);
        if (shown === id) return;
        shown = id;
        now.textContent = '';
        a.getItem(a.getCurrentUserId(), id).then(function (item) {
            if (shown !== id) return;
            var tag = item.ImageTags && item.ImageTags.Logo || item.ParentLogoImageTag, of = item.ImageTags && item.ImageTags.Logo ? id : item.ParentLogoItemId;
            var title = item.SeriesName || item.Name, number = item.IndexNumber != null && item.ParentIndexNumber != null ? 'S' + item.ParentIndexNumber + ':E' + item.IndexNumber : '';
            var words = line('b', title);
            now.textContent = '';
            now.classList.toggle('jf-logo', !!tag);
            if (tag) {
                var img = document.createElement('img');
                img.alt = title;
                img.onerror = function () { now.classList.remove('jf-logo'); img.remove(); };
                img.src = a.getUrl('Items/' + of + '/Images/Logo', { maxHeight: 200, quality: 90, tag: tag });
                now.appendChild(img);
            }
            now.appendChild(words);
            var more = item.SeriesName ? [number, item.Name] : [item.Type === 'TvChannel' ? item.CurrentProgram && item.CurrentProgram.Name : item.ProductionYear];
            more = more.filter(Boolean).join(' \u00b7 ');
            if (more) now.appendChild(line('span', more));
        }, function () { if (shown === id) shown = ''; });
    }
    function dress() {
        var p = page(), on = !!p && !root.classList.contains('layout-tv');
        if (root.classList.contains('jf-player') !== on) root.classList.toggle('jf-player', on);
        if (!on) { shown = ''; return; }
        [['.btnRewind', -1], ['.btnFastForward', 1]].forEach(function (x) {
            var b = p.querySelector(x[0]), s = String(seconds(x[1]));
            if (b && b.dataset.s !== s) { b.dataset.s = s; b.firstElementChild.dataset.s = s; }
        });
        name(p);
        room(p);
        around();
    }

    /* ---------- plugins add buttons of their own: room for all of them ---------- */
    function seen(e) { return getComputedStyle(e).display !== 'none'; }
    function room(p) {
        var row = p.querySelector('.videoOsdBottom .buttons'), phone = root.classList.contains('layout-mobile'), w = window.innerWidth;
        if (!row) return;
        var all = [].filter.call(row.children, function (e) { return e.matches('button') && seen(e); }).length;
        /* Upright: as many equal rows as it takes */
        var fit = Math.max(1, Math.floor((Math.min(560, w - 24) - 16) / 46)), columns = String(Math.ceil(all / Math.ceil(all / fit)) || 1);
        if (row.style.getPropertyValue('--pl-columns') !== columns) row.style.setProperty('--pl-columns', columns);
        /* Computers: do those on the right reach the play button in the middle? */
        var rating = row.querySelector(':scope > span'), side = all * 46 + (rating ? rating.offsetWidth || 60 : 0);
        var crowd = !phone && side > (Math.min(940, w * .948) - 44) / 2 - 100;
        if (root.classList.contains('jf-crowd') !== crowd) root.classList.toggle('jf-crowd', crowd);
        /* The name ends before the buttons at the top */
        if (!now) return;
        var left = w;
        if (phone) document.querySelectorAll('.videoOsd-appBar button, .videoOsd-appBar a').forEach(function (b) {
            var r = b.getBoundingClientRect();
            if (r.width && r.left > 90) left = Math.min(left, r.left);
        });
        now.style.right = phone && left < w ? Math.round(w - left + 8) + 'px' : '';
    }

    /* ---------- the picture's light around it ---------- */
    var light = null, beat = 0;
    var upright = window.matchMedia('(orientation: portrait) and (max-width: 700px)');
    function around() {
        var v = document.querySelector('.videoPlayerContainer > video');
        var want = v && upright.matches && root.classList.contains('layout-mobile') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!want) { if (light) { light.remove(); light = null; } clearInterval(beat); beat = 0; return; }
        if (light && light.parentNode === v.parentNode) return;
        if (light) light.remove();
        light = document.createElement('canvas');
        light.className = 'jf-around';
        light.width = 32;
        light.height = 18;
        v.parentNode.insertBefore(light, v);
        clearInterval(beat);
        beat = setInterval(glow, 120);
    }
    /* A few small pictures a second, each laid thinly over the last: the light changes softly and costs next to nothing */
    function glow() {
        var v = light && light.parentNode && light.parentNode.querySelector('video');
        if (!v) { around(); return; }
        if (document.hidden || v.readyState < 2 || v.paused && light.dataset.lit) return;
        try {
            var c = light.getContext('2d');
            c.globalAlpha = light.dataset.lit ? .14 : 1;
            c.drawImage(v, 0, 0, 32, 18);
            light.dataset.lit = '1';
        } catch (e) { clearInterval(beat); }
    }

    var timer = 0;
    function soon() {
        if (timer) return;
        timer = setTimeout(function () { timer = 0; dress(); }, 60);
    }
    new MutationObserver(function (all) {
        /* (At once the first time: otherwise the controls are seen in their old places for a moment) */
        if (!root.classList.contains('jf-player') && page()) { dress(); return; }
        if (all.some(function (m) { return m.type === 'childList' ? m.target.matches('.videoOsdBottom .buttons') : m.target.matches('.videoOsdBottom .buttons > button'); }) && page()) room(page());
        if (page() || root.classList.contains('jf-player')) if (all.some(function (m) { return m.type === 'childList' || m.target.matches('.btnUserRating, #videoOsdPage, .videoOsdBottom .buttons > button'); })) soon();
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id', 'class'] });
    document.addEventListener('viewshow', soon);
    window.addEventListener('hashchange', soon);
    upright.addEventListener('change', soon);
    window.addEventListener('resize', soon);

    function skip(way, x, y) {
        var p = page(), button = p && p.querySelector(way > 0 ? '.btnFastForward' : '.btnRewind');
        if (!button || button.disabled) return;
        button.click();
        if (!run || run.way !== way) {
            if (run) end();
            var box = document.createElement('div');
            box.className = 'jf-skip ' + (way > 0 ? 'jf-ahead' : 'jf-back');
            box.innerHTML = '<i></i><span class="material-icons ' + (way > 0 ? 'fast_forward' : 'fast_rewind') + '" aria-hidden="true"></span><b></b>';
            document.body.appendChild(box);
            run = { way: way, box: box, sum: 0 };
        }
        run.sum += seconds(way);
        run.at = Date.now();
        run.box.lastChild.textContent = run.sum + ' s';
        var r = run.box.getBoundingClientRect(), wave = run.box.firstChild.cloneNode();
        wave.style.left = x - r.left + 'px';
        wave.style.top = y - r.top + 'px';
        run.box.replaceChild(wave, run.box.firstChild);
        clearTimeout(run.timer);
        run.timer = setTimeout(end, REST);
    }
    function end() {
        if (!run) return;
        var box = run.box;
        clearTimeout(run.timer);
        run = null;
        box.classList.add('jf-gone');
        setTimeout(function () { box.remove(); }, 220);
    }

    /* While skipping, further taps are not taps that show or hide the controls */
    window.addEventListener('pointerdown', function (e) {
        down = null;
        touched = e.pointerType === 'touch';
        if (!touched || !e.isPrimary || !page() || onControl(e)) return;
        down = { x: e.clientX, y: e.clientY, t: Date.now() };
        if (run && side(e.clientX) === run.way) e.stopPropagation();
    }, true);
    window.addEventListener('pointerup', function (e) {
        var d = down;
        down = null;
        if (!d || !page() || Math.abs(e.clientX - d.x) > 14 || Math.abs(e.clientY - d.y) > 14 || Date.now() - d.t > 350) { last = null; return; }
        var way = side(e.clientX), now = Date.now();
        if (way && (run && run.way === way || last && last.way === way && now - last.t < AGAIN)) {
            last = null;
            skip(way, e.clientX, e.clientY);
        } else last = { way: way, t: now };
    }, true);
    /* A phone reports two taps as a double click too, which would mean full screen */
    document.addEventListener('dblclick', function (e) {
        if (page() && touched && !onControl(e) && side(e.clientX)) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('hashchange', end);
}());

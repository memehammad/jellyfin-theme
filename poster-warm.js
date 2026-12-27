/* =====================================================================================================================
   POSTERS READY AHEAD OF TIME
   Jellyfin shrinks every poster to the size a screen asks for the first time it is shown, which keeps a small server
   busy for a moment per poster. It keeps the small copy for 30 days, then deletes it, however often it was looked at.
   This asks for the posters of all films and shows in the size this browser uses, one at a time, while nobody touches
   the page and nothing plays. Only the headers come back, so it costs next to no data.
   Only for administrators, so that a visitor's phone does not make the server work. Loaded by glass/glass.js.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfPosterWarm) return;
    window.__jfPosterWarm = true;

    var KEY = 'jfPosterWarm';               // { "384x256x96": time of the last full round }
    var AGAIN = 7 * 24 * 3600e3;            // a round is repeated after a week: copies that are still there cost ~10 ms each
    var IDLE = 8000;                        // ms without input before it goes on
    var ENOUGH = 8;                         // posters of one size on a page before that size counts as "this browser's"
    var PAGE = 300;
    var ACCEPT = 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'; // the copy depends on it

    var seen = {};
    var queue = [];
    var running = false;
    var touched = Date.now();

    function rounds() {
        try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
    }
    function finished(size) {
        var all = rounds();
        all[size] = Date.now();
        /* The four newest sizes: a window that was dragged once should not be remembered forever */
        Object.keys(all).sort(function (a, b) { return all[b] - all[a]; }).slice(4).forEach(function (k) { delete all[k]; });
        try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage blocked: it starts again next time */ }
    }

    function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }
    /* Whether anybody plays anything, on any device: their film may need the whole server. Asked twice a minute at most. */
    var playing = Promise.resolve(false), asked = 0;
    function played(api) {
        if (Date.now() - asked > 30000) {
            asked = Date.now();
            playing = api.getSessions({ ActiveWithinSeconds: 300 }).then(function (all) {
                return all.some(function (session) { return session.NowPlayingItem; });
            });
        }
        return playing;
    }
    function quiet(api) {
        if (document.hidden || Date.now() - touched < IDLE) return wait(2000).then(function () { return quiet(api); });
        return played(api).then(function (yes) { return yes ? wait(30000).then(function () { return quiet(api); }) : undefined; });
    }

    /* Resolves to whether it worked */
    function ready(api, item, size) {
        var s = size.split('x');
        var url = api.getUrl('Items/' + item.Id + '/Images/Primary', { fillHeight: s[0], fillWidth: s[1], quality: s[2], tag: item.ImageTags.Primary });
        var start = performance.now();
        /* no-store: the browser may have the picture, but the question is whether the server still has it */
        return fetch(url, { method: 'HEAD', headers: { Accept: ACCEPT }, cache: 'no-store' }).then(function (r) { return r.status < 500; }, function () { return false; })
            .then(function (ok) {
                /* As long a rest as the server worked, so that at most half of one core is taken */
                return wait(Math.min(2000, performance.now() - start)).then(function () { return ok; });
            });
    }

    function round(api, size) {
        var failed = 0;     // in a row: one broken picture is passed over, a server that is down ends the round
        function page(start) {
            return api.getItems(api.getCurrentUserId(), {
                IncludeItemTypes: 'Movie,Series', Recursive: true, SortBy: 'DateCreated,SortName', SortOrder: 'Descending', ImageTypeLimit: 1,
                EnableImageTypes: 'Primary', EnableUserData: false, EnableTotalRecordCount: false, StartIndex: start, Limit: PAGE
            }).then(function (result) {
                return result.Items.reduce(function (before, item) {
                    return before.then(function (ok) {
                        if (!ok || !item.ImageTags || !item.ImageTags.Primary) return ok;
                        return quiet(api).then(function () { return ready(api, item, size); }).then(function (worked) {
                            failed = worked ? 0 : failed + 1;
                            return failed < 5;
                        });
                    });
                }, Promise.resolve(true)).then(function (ok) {
                    if (!ok) return false;
                    return result.Items.length < PAGE || page(start + PAGE);
                });
            });
        }
        return page(0);
    }

    function next() {
        if (running || !queue.length) return;
        running = true;
        var api = window.ApiClient;
        var size = queue.shift();
        api.getCurrentUser().then(function (user) {
            if (!user.Policy.IsAdministrator) { queue = []; watch.disconnect(); return; }
            return quiet(api).then(function () { return round(api, size); }).then(function (ok) { if (ok) finished(size); });
        }).catch(function () { /* signed out or offline: next visit */ }).then(function () { running = false; next(); });
    }

    var watch = new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (entry) {
            var m = /\/Images\/Primary\?.*?fillHeight=(\d+)&fillWidth=(\d+)&quality=(\d+)/.exec(entry.name);
            /* Our own requests come by here too, but only after their size has been taken in */
            if (!m || +m[2] >= +m[1]) return;
            var size = m[1] + 'x' + m[2] + 'x' + m[3];
            seen[size] = (seen[size] || 0) + 1;
            if (seen[size] !== ENOUGH || Date.now() - (rounds()[size] || 0) < AGAIN || !window.ApiClient) return;
            queue.push(size);
            next();
        });
    });

    if ((navigator.connection || {}).saveData) return;
    ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (type) {
        document.addEventListener(type, function () { touched = Date.now(); }, { passive: true, capture: true });
    });
    watch.observe({ type: 'resource', buffered: true });
}());

/* =====================================================================================================================
   BANNER BOOST (companion to the Media Bar Enhanced plugin, tested with 3.14)
   The banner starts late for two reasons, and the loading screen waits for it:
   1. The plugin only checks every half second whether the user is signed in. Here that check runs right away.
   2. It then asks the server three questions one after the other before it loads the first title: which libraries there
      are (two requests) and which random titles to show. Here they are answered at once from the previous visit, and
      asked again in the background for the next visit. So each visit still gets a new random set.
   The titles themselves, with watched and favourite state, always come fresh from the server.
   When the plugin changes and nothing matches anymore, the banner simply loads at its normal speed.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__bannerBoost) return;
    window.__bannerBoost = true;

    var PREFIX = 'jfBannerBoost:';
    var MAX_AGE = 7 * 24 * 60 * 60 * 1000; // ms after which an answer is too old to use
    var REFRESH_DELAY = 4000;              // ms until the next visit's answers are fetched, when the page has settled
    var CHECK_EVERY = 25;                  // ms between checks for the sign-in

    /* The parts of the plugin's own functions that identify its two sign-in checks */
    var SIGN_IN_CHECKS = /Starting slideshow initialization|Stopping slideshow/;
    var VIEWS = 0, TITLES = 2; // positions in the list below
    var QUESTIONS = [
        /\/Users\/[^/?]+\/Views(\?|$)/i,
        /\/Items\?IncludeItemTypes=CollectionFolder&/i,
        /\/Items\?.*hasOverview=true.*sortBy=Random/i
    ];

    function userId() {
        try {
            var api = window.ApiClient;
            return api && api.accessToken() && api.getCurrentUserId() || null;
        } catch (e) {
            return null;
        }
    }

    /* 1. Run the sign-in checks as soon as the user is signed in. The plugin's own timer keeps running as well. */
    var originalSetInterval = window.setInterval;
    window.setInterval = function (callback, delay) {
        var id = originalSetInterval.apply(window, arguments);
        if (delay >= 500 && typeof callback === 'function' && SIGN_IN_CHECKS.test(Function.prototype.toString.call(callback))) {
            var tries = 0;
            var early = originalSetInterval.call(window, function () {
                if (userId()) callback();
                if (userId() || ++tries > 400) clearInterval(early);
            }, CHECK_EVERY);
        }
        return id;
    };

    /* 2. Answer the plugin's questions from the previous visit. */
    function read(key) {
        try {
            var entry = JSON.parse(localStorage.getItem(key));
            return entry && Date.now() - entry.time < MAX_AGE ? entry.body : null;
        } catch (e) {
            return null;
        }
    }

    function store(key, question, response) {
        if (!response.ok) return;
        response.clone().text().then(function (body) {
            var items = JSON.parse(body).Items;
            if (!Array.isArray(items) || (question === TITLES && !items.length)) return;
            /* Only one answer per question, so changed settings or another user leave nothing behind */
            Object.keys(localStorage).forEach(function (other) {
                if (other.indexOf(PREFIX + question + ':') === 0) localStorage.removeItem(other);
            });
            localStorage.setItem(key, JSON.stringify({ time: Date.now(), body: body }));
        }).catch(function () { /* full or blocked storage: no boost next time */ });
    }

    var originalFetch = window.fetch;
    window.fetch = function (url, options) {
        var args = arguments, self = this;
        function ask() { return originalFetch.apply(self, args); }

        var question = typeof url === 'string' ? QUESTIONS.findIndex(function (q) { return q.test(url); }) : -1;
        if (question < 0) return ask();
        /* Jellyfin itself and other plugins ask for the libraries too. They get the server's answer. */
        if (question === VIEWS && !/mediaBarEnhanced/i.test(new Error().stack)) return ask();
        var user = userId();
        if (!user) return ask();

        var key = PREFIX + question + ':' + user + ':' + url;
        var body = read(key);
        if (!body) {
            return ask().then(function (response) {
                store(key, question, response);
                return response;
            });
        }
        setTimeout(function () {
            ask().then(function (response) { store(key, question, response); }, function () { /* keep the old answer */ });
        }, REFRESH_DELAY);
        return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
    };
})();

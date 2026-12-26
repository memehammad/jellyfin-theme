/* =====================================================================================================================
   TITLE PAGE PICTURE for Jellyfin's TV layout (also used by the Jellyfin Desktop app)
   In the TV layout Jellyfin only shows the picture behind a title when "Backdrops" is switched on in the display
   settings, and that setting also puts changing pictures behind the libraries. This shows it on title pages only.
   Loaded by glass/glass.js, so it updates itself.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__jfTvBackdrop) return;
    window.__jfTvBackdrop = true;

    var shown = null;       // the element that carries our picture
    var turn = 0;           // rises with every page, so that a slow answer for an old page is dropped

    function clear() {
        turn++;
        if (!shown) return;
        shown.style.backgroundImage = 'none';
        shown.classList.remove('displayingBackdropImage');
        document.querySelector('.backgroundContainer').classList.remove('withBackdrop');
        shown = null;
    }

    function pictureOf(item, api) {
        var options = { type: 'Backdrop', maxWidth: Math.min(3840, Math.round(window.innerWidth * (window.devicePixelRatio || 1))) };
        if (item.BackdropImageTags && item.BackdropImageTags.length) {
            options.tag = item.BackdropImageTags[0];
            return api.getScaledImageUrl(item.Id, options);
        }
        if (item.ParentBackdropImageTags && item.ParentBackdropImageTags.length) {
            options.tag = item.ParentBackdropImageTags[0];
            return api.getScaledImageUrl(item.ParentBackdropItemId, options);
        }
        return null;
    }

    function show() {
        clear();
        var mine = turn;
        var api = window.ApiClient;
        var id = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
        if (!id || !api || !document.documentElement.classList.contains('layout-tv')) return;
        api.getItem(api.getCurrentUserId(), id).then(function (item) {
            var url = pictureOf(item, api);
            if (!url || mine !== turn) return;
            var image = new Image();
            image.onload = function () {
                var layer = document.querySelector('.backdropImage');
                // Jellyfin shows one itself when "Backdrops" is on
                if (mine !== turn || !layer || document.querySelector('.displayingBackdropImage')) return;
                layer.style.backgroundImage = 'url("' + url + '")';
                layer.classList.add('displayingBackdropImage');
                document.querySelector('.backgroundContainer').classList.add('withBackdrop');
                shown = layer;
            };
            image.src = url;
        }).catch(function () { /* no picture then */ });
    }

    document.addEventListener('viewshow', function (e) {
        if (e.target.id === 'itemDetailPage') show(); else clear();
    }, true);
    if (document.querySelector('#itemDetailPage:not(.hide)')) show();
}());

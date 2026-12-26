/* =====================================================================================================================
   ROW REFRESH (companion to the CSS block "ROW REFRESH")
   Adds a small refresh button next to the title of every row on Jellyfin's own home page. It reloads just that row,
   through the row's own loader, so it shows exactly what a page reload would show there.
   Rows of the KefinTweaks home screen are left alone: they bring their own button.
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window.__rowRefresh) return;
    window.__rowRefresh = true;

    var MIN_SPIN = 500;    // ms the icon turns at least, so a fast reload is still visible
    var SHOW_RESULT = 1500; // ms the check mark (or error sign) stays

    var LABEL = /^de/i.test(document.documentElement.lang || navigator.language) ? 'Aktualisieren' : 'Refresh';

    function wait(ms) { return new Promise(function (done) { setTimeout(done, ms); }); }

    function refresh(button, row) {
        if (button.classList.contains('is-busy')) return;
        var icon = button.firstElementChild;
        button.classList.add('is-busy');

        Promise.all([row.refreshItems(), wait(MIN_SPIN)]).then(function () { return 'check'; }, function (error) {
            console.error('[Row refresh]', error);
            return 'error_outline';
        }).then(function (result) {
            button.classList.remove('is-busy');
            button.classList.add('is-done');
            icon.classList.replace('refresh', result);
            return wait(SHOW_RESULT).then(function () {
                icon.classList.replace(result, 'refresh');
                button.classList.remove('is-done');
            });
        });
    }

    function createButton(row) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'jf-row-refresh paper-icon-button-light';
        if (document.documentElement.classList.contains('layout-tv')) button.classList.add('show-focus');
        button.title = LABEL;
        button.setAttribute('aria-label', LABEL);
        button.innerHTML = '<span class="material-icons refresh" aria-hidden="true"></span>';
        button.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            refresh(button, row);
        });
        return button;
    }

    function addButtons() {
        document.querySelectorAll('.homeSectionsContainer .verticalSection').forEach(function (section) {
            if (section.querySelector('.jf-row-refresh, .section-refresh-button')) return;
            var row = section.querySelector('.itemsContainer');
            /* fetchData is set by Jellyfin once the row can load itself */
            if (!row || !row.fetchData || !row.refreshItems) return;
            /* Rows without a link in the title have a bare heading instead of a title bar */
            var title = section.querySelector('.sectionTitleContainer') || section.querySelector('.sectionTitle');
            if (title) title.appendChild(createButton(row));
        });
    }

    var queued = false;
    function queue() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
            queued = false;
            addButtons();
        });
    }

    new MutationObserver(queue).observe(document.documentElement, { childList: true, subtree: true });
    queue();
})();

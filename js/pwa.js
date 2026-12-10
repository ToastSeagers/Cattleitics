/**
 * Cattleitics - install and offline support (pwa.js)
 * An external file (no inline script, because of the Content-Security-Policy).
 *  - Registers the service worker (sw.js), only on https or localhost.
 *  - Drives the "Install on your phone" row in Settings.
 */
(function () {
    'use strict';

    var host = window.location.hostname;
    var isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
    var secureEnough = window.location.protocol === 'https:' || (window.location.protocol === 'http:' && isLocalHost);

    if ('serviceWorker' in navigator && secureEnough) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(function (err) {
                console.warn('Cattleitics: offline support could not start:', err && err.message);
            });
        });
    }

    // ----- Install row in Settings -----
    var deferredPrompt = null;

    function isInstalled() {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    }

    function refreshInstallRow() {
        var button = document.getElementById('btn-install-app');
        var steps = document.getElementById('install-steps');
        var done = document.getElementById('install-done');
        if (!button || !steps || !done) return;
        var installed = isInstalled();
        done.hidden = !installed;
        button.hidden = installed || !deferredPrompt;
        steps.hidden = installed || !!deferredPrompt;
    }

    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferredPrompt = e;
        refreshInstallRow();
    });
    window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        refreshInstallRow();
        if (typeof showToast === 'function') showToast('Cattleitics is installed on this phone.', 'success');
    });

    var installButton = document.getElementById('btn-install-app');
    if (installButton) {
        installButton.addEventListener('click', function () {
            if (!deferredPrompt) return;
            var promptEvent = deferredPrompt;
            deferredPrompt = null;
            refreshInstallRow();
            promptEvent.prompt();
        });
    }
    refreshInstallRow();
})();

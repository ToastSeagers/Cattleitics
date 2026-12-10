(function () {
    // Show / hide password buttons
    document.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-toggle-password]') : null;
        if (!btn) return;
        var input = document.getElementById(btn.getAttribute('data-toggle-password'));
        if (!input) return;
        var show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-pressed', show ? 'true' : 'false');
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        var icon = btn.querySelector('i');
        if (icon) icon.className = show ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
    });

    // "Take photo": hand the picture to the normal gallery input so the existing photo code runs
    var cam = document.getElementById('form-file-photo-camera');
    var gallery = document.getElementById('form-file-photo');
    if (cam && gallery) {
        cam.addEventListener('change', function () {
            if (!cam.files || !cam.files.length || typeof DataTransfer === 'undefined') return;
            var dt = new DataTransfer();
            dt.items.add(cam.files[0]);
            gallery.files = dt.files;
            cam.value = '';
            gallery.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }

    // Birth, purchase and sale dates cannot be in the future
    function todayLocal() {
        var d = new Date();
        var m = String(d.getMonth() + 1).padStart(2, '0');
        var day = String(d.getDate()).padStart(2, '0');
        return d.getFullYear() + '-' + m + '-' + day;
    }
    function applyMaxToday() {
        var t = todayLocal();
        document.querySelectorAll('input[data-max-today]').forEach(function (el) { el.max = t; });
    }
    applyMaxToday();
    document.addEventListener('focusin', function (e) {
        if (e.target && e.target.hasAttribute && e.target.hasAttribute('data-max-today')) applyMaxToday();
    });
})();

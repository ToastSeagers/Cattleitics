(function () {
    var BREEDS = ['Afrikaner', 'Angus', 'Beefmaster', 'Bonsmara', 'Boran', 'Brahman', 'Brangus',
                  'Crossbreed', 'Drakensberger', 'Hereford', 'Nguni', 'Santa Gertrudis', 'Simmentaler'];

    function uniqueSorted(list) {
        var seen = {};
        return list.filter(function (b) {
            var k = String(b || '').trim().toLowerCase();
            if (!k || k === 'other' || seen[k]) return false;
            seen[k] = true;
            return true;
        }).sort(function (a, b) { return a.localeCompare(b); });
    }

    function fill(select, breeds, withOther) {
        if (!select) return;
        var keep = select.value;
        // keep the first option of the filter ("All Breeds"), clear the rest
        var first = select.id === 'filter-breed' ? select.options[0] : null;
        select.innerHTML = '';
        if (first) select.appendChild(first);
        breeds.forEach(function (b) {
            var o = document.createElement('option');
            o.value = b;
            o.textContent = b;
            select.appendChild(o);
        });
        if (withOther) {
            var other = document.createElement('option');
            other.value = 'Other';
            other.textContent = 'Other (type it in)';
            select.appendChild(other);
        }
        if (keep) select.value = keep;
    }

    window.setBreedOptions = function (extra) {
        var all = uniqueSorted(BREEDS.concat(extra || []));
        fill(document.getElementById('filter-breed'), all, false);
        fill(document.getElementById('form-breed'), all, true);
    };
    window.setBreedOptions([]);

    // Show the "type the breed" box only when Other is chosen
    var formBreed = document.getElementById('form-breed');
    var otherBox = document.getElementById('form-breed-other');
    if (formBreed && otherBox) {
        formBreed.addEventListener('change', function () {
            var isOther = formBreed.value === 'Other';
            otherBox.hidden = !isOther;
            otherBox.required = isOther;
            if (isOther) otherBox.focus();
        });
    }
})();

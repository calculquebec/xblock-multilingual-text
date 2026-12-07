/* global CustomEvent */
function MultilingualTextXBlock(runtime, element) { // eslint-disable-line no-unused-vars
    'use strict';

    var root = element.querySelector ? element : element[0];
    var block = root.querySelector('.multilingual-text');
    if (!block) {
        return;
    }

    var dropdown = block.querySelector('.multilingual-text__dropdown');
    if (!dropdown) {
        return;
    }

    var trigger = dropdown.querySelector('.multilingual-text__trigger');
    var triggerValue = dropdown.querySelector('.multilingual-text__value');
    var listbox = dropdown.querySelector('.multilingual-text__options');
    var options = Array.prototype.slice.call(dropdown.querySelectorAll('.multilingual-text__option'));
    var courseId = block.getAttribute('data-course-id');
    var storageKey = 'multilingual_text:' + courseId + ':language';
    var eventName = 'multilingual-text:language-change';
    var panels = Array.prototype.slice.call(block.querySelectorAll('.multilingual-text__content'));
    var available = panels.map(function (panel) {
        return panel.getAttribute('data-language');
    });

    var cookiePattern = /(?:^|;\s*)openedx-language-preference=([^;]+)/;
    var seenPrefKey = 'multilingual_text:' + courseId + ':seen_pref';

    function getPlatformLanguage() {
        try {
            var match = (document.cookie || '').match(cookiePattern);
            if (match) {
                return decodeURIComponent(match[1]).trim().toLowerCase() || null;
            }
            if (window.parent && window.parent !== window) {
                var parentMatch = (window.parent.document.cookie || '').match(cookiePattern);
                if (parentMatch) {
                    return decodeURIComponent(parentMatch[1]).trim().toLowerCase() || null;
                }
            }
        } catch (e) {
            // cookies unavailable or cross-origin iframe
        }
        return null;
    }

    function getOptionCandidates() {
        return options.map(function (option) {
            return {
                code: option.getAttribute('data-language-option'),
                label: (option.textContent || '').trim(),
            };
        });
    }

    function matchLanguage(targetLang) {
        if (!targetLang) {
            return null;
        }
        var normTarget = String(targetLang).trim().toLowerCase().replace(/_/g, '-');
        var baseTarget = normTarget.split('-')[0];
        var candidates = getOptionCandidates();
        var i;
        var normCode;

        // 1a. Exact code/tag match (e.g. pt-pt -> pt-pt)
        for (i = 0; i < candidates.length; i++) {
            normCode = String(candidates[i].code || '').trim().toLowerCase().replace(/_/g, '-');
            if (normCode === normTarget) {
                return candidates[i].code;
            }
        }

        // 1b. Exact base language code match (e.g. pt-pt -> pt)
        for (i = 0; i < candidates.length; i++) {
            normCode = String(candidates[i].code || '').trim().toLowerCase().replace(/_/g, '-');
            if (normCode === baseTarget) {
                return candidates[i].code;
            }
        }

        // 1c. Same base language subtag fallback (e.g. pt-pt -> pt-br, pt -> pt-br)
        for (i = 0; i < candidates.length; i++) {
            normCode = String(candidates[i].code || '').trim().toLowerCase().replace(/_/g, '-');
            if (normCode.split('-')[0] === baseTarget) {
                return candidates[i].code;
            }
        }

        // 2. Match against localized language display names (e.g. "Français", "French", "English", "Anglais")
        var exactNames = [];
        var baseNames = [];
        var addUnique = function (list, val) {
            if (val) {
                var low = val.toLowerCase();
                if (low !== normTarget && low !== baseTarget && list.indexOf(low) === -1) {
                    list.push(low);
                }
            }
        };
        if (typeof Intl !== 'undefined' && Intl.DisplayNames) {
            var dnEn = null;
            try {
                dnEn = new Intl.DisplayNames(['en'], {type: 'language'});
            } catch (e) {
                // ignore Intl errors
            }
            if (normTarget !== baseTarget) {
                try {
                    if (dnEn) {
                        addUnique(exactNames, dnEn.of(normTarget));
                    }
                    var dnSelf = new Intl.DisplayNames([normTarget], {type: 'language'});
                    addUnique(exactNames, dnSelf.of(normTarget));
                } catch (e) {
                    // ignore Intl errors for subtag
                }
            }
            try {
                if (dnEn) {
                    addUnique(baseNames, dnEn.of(baseTarget));
                }
                var dnBase = new Intl.DisplayNames([baseTarget], {type: 'language'});
                addUnique(baseNames, dnBase.of(baseTarget));
            } catch (e) {
                // ignore Intl errors for base language
            }
        }

        // Common dictionary fallbacks in case Intl is unavailable or non-standard
        var fallbacks = {
            fr: ['french', 'français', 'francais'],
            en: ['english', 'anglais'],
            es: ['spanish', 'español', 'espanol'],
            de: ['german', 'deutsch'],
        };
        if (fallbacks[baseTarget]) {
            fallbacks[baseTarget].forEach(function (n) {
                addUnique(baseNames, n);
            });
        }

        var allNames = exactNames.slice();
        baseNames.forEach(function (n) {
            if (allNames.indexOf(n) === -1) {
                allNames.push(n);
            }
        });

        var j;
        var k;
        var label;
        var code;
        var n;

        // 2a. Exact match on display name / code (preferring full-tag names, then base names)
        for (k = 0; k < allNames.length; k++) {
            n = allNames[k];
            for (j = 0; j < candidates.length; j++) {
                label = (candidates[j].label || '').toLowerCase();
                code = (candidates[j].code || '').toLowerCase();
                if (label === n || code === n) {
                    return candidates[j].code;
                }
            }
        }

        // 2b. Prefix match fallback on display name / code
        for (k = 0; k < allNames.length; k++) {
            n = allNames[k];
            for (j = 0; j < candidates.length; j++) {
                label = (candidates[j].label || '').toLowerCase();
                code = (candidates[j].code || '').toLowerCase();
                if ((label && label.indexOf(n) === 0) || (code && code.indexOf(n) === 0)) {
                    return candidates[j].code;
                }
            }
        }

        return null;
    }

    function storedLanguage() {
        var stored = null;
        var lastSeen = null;
        try {
            stored = window.localStorage.getItem(storageKey);
            lastSeen = window.localStorage.getItem(seenPrefKey);
        } catch (e) {
            // Browser privacy settings may disable localStorage.
        }

        var platform = getPlatformLanguage();

        // Preserve existing choice for learners who picked a language before sync was added
        if (stored && lastSeen === null) {
            try {
                window.localStorage.setItem(seenPrefKey, platform || '');
            } catch (e) {
                // Ignore localStorage access errors.
            }
            return stored;
        }

        // If the platform preference changed since last visit, update to it if available
        if (platform && platform !== lastSeen) {
            var matched = matchLanguage(platform);
            if (matched) {
                try {
                    window.localStorage.setItem(seenPrefKey, platform);
                } catch (e) {
                    // Ignore localStorage access errors.
                }
                remember(matched);
                return matched;
            }
        }

        return stored;
    }

    function remember(language) {
        try {
            window.localStorage.setItem(storageKey, language);
        } catch (error) {
            // Browser privacy settings may disable localStorage; switching still works.
        }
    }

    function show(language) {
        var selected = available.indexOf(language) === -1 ? available[0] : language;
        options.forEach(function (option) {
            var isSelected = option.getAttribute('data-language-option') === selected;
            option.setAttribute('aria-selected', isSelected ? 'true' : 'false');
            option.classList.toggle('multilingual-text__option--selected', isSelected);
            if (isSelected) {
                triggerValue.textContent = option.textContent;
            }
        });
        panels.forEach(function (panel) {
            panel.hidden = panel.getAttribute('data-language') !== selected;
        });
        return selected;
    }

    function closeDropdown(returnFocus) {
        listbox.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        block.style.minHeight = '';
        if (returnFocus) {
            trigger.focus();
        }
    }

    function openDropdown() {
        listbox.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        var blockRect = block.getBoundingClientRect();
        var overflow = listbox.getBoundingClientRect().bottom - blockRect.bottom;
        if (overflow > 0) {
            block.style.minHeight = blockRect.height + overflow + 'px';
        }
        (options.find(function (option) {
            return option.getAttribute('aria-selected') === 'true';
        }) || options[0]).focus();
    }

    function choose(language) {
        var selected = show(language);
        remember(selected);
        try {
            if (window.localStorage.getItem(seenPrefKey) === null) {
                window.localStorage.setItem(seenPrefKey, getPlatformLanguage() || '');
            }
        } catch (e) {
            // Ignore localStorage access errors.
        }
        window.dispatchEvent(new CustomEvent(eventName, {
            detail: {courseId: courseId, language: selected},
        }));
    }

    show(storedLanguage());

    trigger.addEventListener('click', function () {
        if (listbox.hidden) {
            openDropdown();
        } else {
            closeDropdown(true);
        }
    });

    options.forEach(function (option) {
        option.addEventListener('click', function () {
            choose(option.getAttribute('data-language-option'));
            closeDropdown(true);
        });
    });

    listbox.addEventListener('keydown', function (event) {
        var index = options.indexOf(document.activeElement);
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            index = event.key === 'ArrowDown'
                ? (index + 1) % options.length
                : (index - 1 + options.length) % options.length;
            options[index].focus();
        } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            options[event.key === 'Home' ? 0 : options.length - 1].focus();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            closeDropdown(true);
        } else if (event.key === 'Tab') {
            closeDropdown(false);
        }
    });

    trigger.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openDropdown();
        }
    });

    document.addEventListener('click', function (event) {
        if (!dropdown.contains(event.target)) {
            closeDropdown(false);
        }
    });

    window.addEventListener(eventName, function (event) {
        if (event.detail && event.detail.courseId === courseId) {
            show(event.detail.language);
        }
    });
}

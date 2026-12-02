/* globals DOMConsole */
if (window.Loader && window.Loader.dataJson === null) document.getElementById('preview').style.display = 'block';

// The Volvo screensaver overlay, shared by the LKB app and the navigation menu wrapper
// (mvision-templates custom/volvo/explorer-navigation-menu-v2/menu). Started as a copy of that
// menu's screensaver-overlay; adds the video, the centre phrases and the button styles.
// A transparent, full-screen catcher placed in a FRONT zone ABOVE the screensaver video zone.
// The player gives no "zone tapped" callback, so interactivity must come from a template's own
// DOM: any touch/tap here means the user is back -> send `ss-dismiss` so the host (LKB app or
// menu wrapper) deletes this zone and the video zone, revealing what is underneath. On boot it
// announces its video with `ss-video:<id>` (empty = none) so the host plays it in the video zone
// below. Send-only on the shared channel (anonymous callback -> never receives).
var CLIENT_ID = 'VolvoScreensaverOverlay' + String(Math.random()).slice(2);
var CHANNEL = 'InteractiveCloseButtonChannel';
var SS_DISMISS = 'ss-dismiss';
var SS_VIDEO_PREFIX = 'ss-video:';
var dismissed = false;

var FADE_MS = 900;            // centre phrase in/out; matches the #ss-text transitions in style.css
var OUTLINE_CYCLE_MS = 2000;  // one draw + erase of the outline (reference video: ~2 s)
var SVG_NS = 'http://www.w3.org/2000/svg';
// Bumped on every render: the editor preview can render again (setComponents), and the old
// phrase timers / outline loop must then stop instead of running alongside the new ones.
var renderGeneration = 0;

(function () {
    'use strict';

    window.mvTemplate = {
        setComponents: function (components) {
            window.Loader.setComponents(components);
            this.render();
        },
        render: function () {
            init();
        }
    };

    var init = function () {
        window.Loader.getComponents().then(function (components) {
            document.getElementById('preview').style.display = 'none';
            function p(componentName, paramName) {
                try {
                    var result = components.filter(function (component) {
                        return component.name === componentName;
                    })[0];
                    if (paramName) result = result.params.filter(function (param) {
                        return param.name === paramName;
                    })[0].value;
                    return result;
                } catch (e) {
                    return undefined;
                }
            }

            if (p('Debug Options', 'Show Console')) DOMConsole();

            // Decoration only, so it must never stop what follows (the video and tap-to-dismiss),
            // e.g. if this script ever runs against an older index.html without #ss-text.
            try {
                decorate(p);
            } catch (e) {
                console.warn('screensaver decoration failed: ' + e);
            }

            // Media id kept opaque (a number-coerced id silently plays nothing).
            var videoParam = p('Screensaver Settings', 'Screensaver Video');
            var video = Array.isArray(videoParam) ? videoParam[0] : videoParam;
            var videoId = video === undefined || video === null ? '' : String(video).trim();
            // One string per line: the on-screen console shows only the first argument.
            console.log('Screensaver Video param: ' + JSON.stringify(videoParam));

            window.Loader.ready();

            window.Loader.isStarted().then(function () {
                // Send-only participant on the channel (anonymous callback, never receives).
                window.Loader.joinChannel(CLIENT_ID, CHANNEL, function () { });
                try {
                    window.Loader.sendChannelMessage(CLIENT_ID, CHANNEL, SS_VIDEO_PREFIX + videoId);
                    console.log('sent ' + SS_VIDEO_PREFIX + videoId);
                } catch (e) {
                    console.warn('ss-video send failed: ' + e);
                }
                // Diagnostics: is the video actually downloaded to this player?
                if (videoId) {
                    try {
                        window.Loader.areMediaFilesAvailable([video]).then(function (result) {
                            console.log('video ' + videoId + ' on this device: ' + JSON.stringify(result));
                        }, function (e) {
                            console.warn('could not check video ' + videoId + ': ' + e);
                        });
                    } catch (e) {
                        console.warn('could not check video ' + videoId + ': ' + e);
                    }
                }

                document.addEventListener('touchstart', dismiss);
                document.addEventListener('mousedown', dismiss);
            });
        });
    };

    init();
}());

// Centre phrases + the informational button, from the params (p = param reader).
function decorate(p) {
    var generation = ++renderGeneration;

    // Centre phrases, one at a time. A missing param (older instance) or an empty list = no text.
    var textEl = document.getElementById('ss-text');
    var phrases = toList(p('Text Settings', 'Texts')).filter(function (s) {
        return s !== null && s !== undefined;
    }).map(function (s) {
        return fixMojibake(String(s)).trim();
    }).filter(function (s) { return s; });
    var seconds = parseFloat(p('Text Settings', 'Text Duration'));
    if (!(seconds > 0)) seconds = 5;
    textEl.style.color = p('Text Settings', 'Text Color') || '';
    textEl.className = '';
    textEl.textContent = '';
    textEl.hidden = !phrases.length;
    if (phrases.length) rotatePhrases(textEl, phrases, seconds, generation);

    // Informational button. Shown unless turned off (an older instance without the param counts
    // as on); the text falls back to the design's when left empty.
    var button = document.getElementById('ss-button');
    var label = button.querySelector('.ss-label');
    var text = p('Button Settings', 'Button Text');
    label.textContent = fixMojibake(text ? String(text) : 'Tryck för att börja');
    button.hidden = String(p('Button Settings', 'Show Button')) === 'false';
    // left = X% of the screen, shifted back by X% of the button: 0 = flush left, 50 = centred,
    // 100 = flush right - the button can never leave the screen.
    var x = percent(p('Button Settings', 'Position X'), 50);
    var y = percent(p('Button Settings', 'Position Y'), 88);
    button.style.left = x;
    button.style.top = y;
    button.style.transform = 'translate(-' + x + ', -' + y + ')';
    button.style.color = p('Button Settings', 'Text Color') || '';
    // Button Style: 'Filled' (the original look; also a missing param) or 'Animated outline'
    // (reference video) - no fill; the outline is drawn in the label's colour (currentColor).
    var outline = String(p('Button Settings', 'Button Style') || '').toLowerCase() === 'animated outline';
    var oldSvg = button.querySelector('svg');
    if (oldSvg) button.removeChild(oldSvg);
    label.style.opacity = '';
    label.style.transform = '';
    button.className = outline ? 'outline' : '';
    button.style.backgroundColor = outline ? '' : (p('Button Settings', 'Background Color') || '');
    if (outline && !button.hidden) animateOutline(button, label, generation);
}

// An 'array' param as a list; a lone string counts as one item, anything else as none.
function toList(value) {
    if (Array.isArray(value)) return value;
    return typeof value === 'string' && value ? [value] : [];
}

// Shows the phrases in turn: each is on screen for `seconds` counted from the start of its entrance,
// then goes out (FADE_MS) and the next one comes in. The look of each state is in style.css (#ss-text, .visible, .leaving).
// A single phrase just stays. Stops when a newer render takes over.
function rotatePhrases(el, phrases, seconds, generation) {
    var i = 0;
    (function show() {
        if (generation !== renderGeneration) return;
        el.className = 'reset'; // back to the incoming state at once (no transition)
        el.textContent = phrases[i];
        void el.offsetWidth; // apply that state first, so the class change animates
        el.className = 'visible';
        if (phrases.length < 2) return;
        setTimeout(function () {
            if (generation !== renderGeneration) return;
            el.className = 'leaving';
            setTimeout(function () {
                i = (i + 1) % phrases.length;
                show();
            }, FADE_MS);
        }, seconds * 1000);
    })();
}

// The "Animated outline" button: a pill outline drawn from the top centre clockwise, held, then
// erased in the same direction, while the label brightens and grows slightly as it completes.
// requestAnimationFrame rather than CSS keyframes: the perimeter depends on the button's size,
// which changes once the web font loads, so it is re-measured as it runs.
function animateOutline(button, label, generation) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    var path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    // The button's colour: always matches the label, and an unparsable Text Color param falls
    // back to the CSS colour for both instead of leaving the outline invisible.
    path.setAttribute('stroke', 'currentColor');
    svg.appendChild(path);
    button.appendChild(svg);

    var start = null;
    var width = -1;
    var height = -1;
    var perimeter = 0;
    function frame(now) {
        if (generation !== renderGeneration) return;
        if (start === null) start = now;
        if (button.offsetWidth !== width || button.offsetHeight !== height) {
            width = button.offsetWidth;
            height = button.offsetHeight;
            perimeter = drawPill(svg, path, width, height);
        }
        // 0-45 % of the cycle: draw; 45-55 %: complete; 55-100 %: erase from the start.
        var t = ((now - start) % OUTLINE_CYCLE_MS) / OUTLINE_CYCLE_MS;
        var drawn;
        var offset;
        if (t < 0.45) {
            drawn = easeInOut(t / 0.45);
            offset = perimeter * (1 - drawn);
        } else if (t < 0.55) {
            drawn = 1;
            offset = 0;
        } else {
            var erased = easeInOut((t - 0.55) / 0.45);
            drawn = 1 - erased;
            offset = -perimeter * erased;
        }
        path.style.strokeDashoffset = String(offset);
        label.style.opacity = String(0.55 + 0.45 * drawn);
        label.style.transform = 'scale(' + (1 + 0.04 * drawn) + ')';
        window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
}

// Lays the pill path over a w x h button, starting at the top centre and running clockwise, and
// dashes it as one dash + one gap of the full perimeter (offset P = nothing, 0 = all, -P = erased).
// Returns the perimeter.
function drawPill(svg, path, w, h) {
    var stroke = Math.max(1, 2 * Math.min(window.innerWidth, window.innerHeight) / 1080);
    var x = stroke / 2;
    var y = stroke / 2;
    var iw = Math.max(0, w - stroke);
    var ih = Math.max(0, h - stroke);
    var r = ih / 2;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    path.setAttribute('stroke-width', String(stroke));
    path.setAttribute('d',
        'M' + (x + iw / 2) + ' ' + y +
        'H' + (x + iw - r) +
        'A' + r + ' ' + r + ' 0 0 1 ' + (x + iw - r) + ' ' + (y + ih) +
        'H' + (x + r) +
        'A' + r + ' ' + r + ' 0 0 1 ' + (x + r) + ' ' + y +
        'Z');
    var perimeter = 2 * Math.max(0, iw - ih) + Math.PI * ih;
    path.style.strokeDasharray = perimeter + ' ' + perimeter;
    return perimeter;
}

function easeInOut(x) {
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

// A 0..100 position param as a CSS percentage; missing or unparsable -> the default.
function percent(value, fallback) {
    var n = parseFloat(value);
    if (!isFinite(n)) n = fallback;
    return Math.min(100, Math.max(0, n)) + '%';
}

// Some players hand over param strings as UTF-8 bytes read as single-byte text ("fÃ¶r" for
// "för"). Swedish å/ä/ö are 2-byte characters, which this undoes; anything it can't decode is
// left as it was.
function fixMojibake(s) {
    if (!/[\u00c3\u00c2]/.test(s)) return s;
    try {
        return decodeURIComponent(escape(s));
    } catch (e) {
        return s;
    }
}

// One dismiss per instance — the wrapper deletes this zone right after, and a duplicate
// synthesized mousedown after touchstart is absorbed.
function dismiss() {
    if (dismissed) return;
    dismissed = true;
    try {
        window.Loader.sendChannelMessage(CLIENT_ID, CHANNEL, SS_DISMISS);
    } catch (e) {
        console.warn('ss-dismiss send failed:', e);
    }
}

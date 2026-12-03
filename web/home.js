/*
 * The TopazeOS home screen for web-app TVs (LG webOS, Samsung Tizen):
 *  - the glass bar near the bottom with six apps (the shelf), and the next row of apps peeking out under it;
 *  - ↓ on the bar slides it to the top and opens the grid of every other app, where the weather, the prices, the inputs
 *    and the settings are apps too; ↑ on the grid's first row or Back closes it;
 *  - ↑ on the bar goes to the profile pill (the time and a round that opens Home Settings);
 *  - a night look from sunset to sunrise; a screensaver after a few idle minutes.
 * The remote's arrows, OK and Back move the focus; a pointer (LG's Magic Remote) focuses what it points at.
 */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  function sym(name, parent, size) {
    var s = el('span', 'sym', parent);
    s.style.webkitMaskImage = 'url(symbols/' + name + '.png)';
    s.style.maskImage = 'url(symbols/' + name + '.png)';
    if (size) { s.style.width = size + 'px'; s.style.height = size + 'px'; }
    return s;
  }

  function coin(i, parent) {
    var c = window.COINS && window.COINS[i];
    if (!c) return;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    for (var k = 0; k < c.length; k++) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', c[k]);
      p.setAttribute('fill-rule', 'evenodd');
      svg.appendChild(p);
    }
    parent.appendChild(svg);
  }

  function hasClass(e, c) { return (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0; }
  function setClass(e, c, on) {
    if (!e) return;
    if (on && !hasClass(e, c)) e.className = (e.className + ' ' + c).replace(/^\s+/, '');
    else if (!on && hasClass(e, c)) e.className = (' ' + e.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
  }

  var stage = $('stage'), body = document.body;

  /**
   * The 1920 × 1080 stage fits the window, whatever its size or shape: scaled to the largest size that holds it and
   * centered (on the TV it already is 1920 × 1080, so nothing changes there). Called again when the window changes.
   */
  function fit() {
    // Android TV's WebView lays the page out 1920 wide (the viewport tag) but shows only the screen's width of it.
    var v = window.TopazeAndroid && window.visualViewport ? window.visualViewport : window;
    var w = v.width || v.innerWidth, h = v.height || v.innerHeight;
    var s = Math.min(w / 1920, h / 1080);
    var x = Math.round((w - 1920 * s) / 2), y = Math.round((h - 1080 * s) / 2);
    stage.style.webkitTransform = stage.style.transform =
        s === 1 && !x && !y ? '' : 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')';
  }

  // MARK: - Apps on the shelf

  /** Shelf apps in this order when installed, like the Android app: key, LG app id, name on the TV, brand gradient. */
  var SHELF = [
    ['netflix', /^netflix$/, /netflix/i, ['#0A0A0A', '#000000']],
    ['youtube', /youtube/, /^youtube$/i, ['#1C1C1E', '#09090A']],
    ['prime', /^amazon$/, /prime video|amazon/i, ['#2AA8FF', '#0A68D4']],
    ['disney', /disney/, /disney/i, ['#173584', '#08143F']],
    ['max', /hbo|wbd/, /^(hbo )?max$|hbo max/i, ['#5C30E8', '#221684']],
    ['appletv', /appletv|apple\.tv/, /apple tv/i, ['#1C1C1E', '#000000']],
    ['hulu', /^hulu/, /hulu/i, ['#1CE783', '#0B8F4E']],
    ['paramount', /paramount|cbs/, /paramount/i, ['#0064FF', '#002A86']],
    ['peacock', /peacock/, /peacock/i, ['#1C1C1E', '#000000']],
    ['nfl', /nfl/, /^nfl/i, ['#013369', '#00163D']],
    ['globoplay', /globoplay/, /globoplay/i, ['#FF8A1F', '#FF2D5A']],
    ['jellyfin', /jellyfin/i, /jellyfin/i, ['#AA5CC3', '#00A4DC']],
    ['spotify', /spotify/, /spotify/i, ['#1DB954', '#0F7A36']]
  ];
  // Apps shown at once on the bar: 6 tiles of 250 x 150; the bar scrolls for the rest.
  var SHELF_VISIBLE = 6, FEW_APPS = 6;

  function shelfKey(app) {
    for (var i = 0; i < SHELF.length; i++) if (SHELF[i][1].test(app.id) || SHELF[i][2].test(app.title)) return SHELF[i];
    return null;
  }

  function darken(hex, f) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#161618';
    var n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return 'rgb(' + Math.round(r * f) + ',' + Math.round(g * f) + ',' + Math.round(b * f) + ')';
  }

  /** A name that fits the tile on one line (the font shrinks for long names). */
  function wordFit(title, width, max) {
    return Math.max(18, Math.min(max, Math.floor(width * 0.8 / (Math.max(4, title.length) * 0.56))));
  }

  // MARK: - Logos

  // The TV's icons are small squares with their own background (white behind Netflix, black behind Max). Like the
  // Android app does with the TV art, the logo is lifted off it once: the background goes transparent and the rest is
  // cropped to the logo, which then fills the tile on the brand's color.
  var lifted = {};   // icon url -> {src, bg: [r, g, b], ink: luminance histogram} or false (keep the icon as it is)
  var LIFT_SIZE = 240;

  // sRGB (0-255) to linear light, computed once: lift() needs it for every pixel, and old TVs are slow at Math.pow.
  var LINEAR = [];
  for (var li = 0; li < 256; li++) LINEAR[li] = li <= 10 ? li / 255 / 12.92 : Math.pow((li / 255 + 0.055) / 1.055, 2.4);

  /** Relative luminance (0-1) of an sRGB color (whole numbers, as read from the canvas). */
  function luminance(r, g, b) {
    return 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];
  }

  function rgbOf(color) {
    var m = /^#?([0-9a-f]{6})$/i.exec(color || '');
    if (m) { var n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(color || '');
    return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
  }

  function lift(img) {
    var w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return false;
    var f = Math.min(1, LIFT_SIZE / Math.max(w, h));
    w = Math.max(1, Math.round(w * f));
    h = Math.max(1, Math.round(h * f));
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var g = canvas.getContext('2d');
    var data;
    try {
      g.drawImage(img, 0, 0, w, h);
      data = g.getImageData(0, 0, w, h);
    } catch (e) {
      return false;   // a TV that doesn't let the page read its icons
    }
    var px = data.data;
    // The background: the most common color a little inside the edges (rounded icons have transparent corners).
    var votes = {}, best = null, bestN = 0, inset = Math.round(Math.min(w, h) * 0.08);
    for (var s = 0; s < 64; s++) {
      var t = s % 16 / 16, side = s >> 4;
      var x = side < 2 ? Math.round(inset + t * (w - 2 * inset)) : side === 2 ? inset : w - 1 - inset;
      var y = side < 2 ? (side === 0 ? inset : h - 1 - inset) : Math.round(inset + t * (h - 2 * inset));
      var i = (y * w + x) * 4;
      var key = px[i + 3] < 128 ? 'clear' : (px[i] >> 4) + ',' + (px[i + 1] >> 4) + ',' + (px[i + 2] >> 4);
      votes[key] = (votes[key] || 0) + 1;
      if (votes[key] > bestN) { bestN = votes[key]; best = key === 'clear' ? null : [px[i], px[i + 1], px[i + 2]]; }
    }
    var minX = w, minY = h, maxX = -1, maxY = -1, ink = [0, 0, 0, 0, 0, 0, 0, 0], inkSum = 0;
    for (var p = 0; p < w * h; p++) {
      var j = p * 4, a = px[j + 3] / 255;
      if (best) {
        // color to alpha: how far each channel is from the background, as a share of how far it could go, so the
        // anti-aliased edges come out as the logo's color, partly clear, without a fringe of the background
        var k = 0, c;
        for (c = 0; c < 3; c++) {
          var v = px[j + c], o = best[c];
          k = Math.max(k, v > o ? (v - o) / Math.max(1, 255 - o) : (o - v) / Math.max(1, o));
        }
        k = Math.max(0, Math.min(1, (k - 0.1) / 0.9));   // compression noise stays clear
        if (k > 0 && k < 1) {
          for (c = 0; c < 3; c++) px[j + c] = Math.max(0, Math.min(255, best[c] + (px[j + c] - best[c]) / k));
        }
        a *= k;
      }
      px[j + 3] = Math.round(a * 255);
      if (a > 0.3) {
        var px0 = p % w, py0 = (p / w) | 0;
        if (px0 < minX) minX = px0;
        if (px0 > maxX) maxX = px0;
        if (py0 < minY) minY = py0;
        if (py0 > maxY) maxY = py0;
        ink[Math.min(7, Math.floor(Math.sqrt(luminance(px[j], px[j + 1], px[j + 2])) * 8))] += a;
        inkSum += a;
      }
    }
    // Nothing left, or nothing taken away (a picture rather than a logo on a background): keep the icon.
    if (maxX < 0 || (maxX - minX > w * 0.96 && maxY - minY > h * 0.96)) return false;
    var crop = document.createElement('canvas');
    crop.width = maxX - minX + 1;
    crop.height = maxY - minY + 1;
    g.putImageData(data, 0, 0);
    crop.getContext('2d').drawImage(canvas, minX, minY, crop.width, crop.height, 0, 0, crop.width, crop.height);
    for (var b = 0; b < 8; b++) ink[b] /= inkSum;
    try {
      return {src: crop.toDataURL('image/png'), bg: best, ink: ink};
    } catch (e2) {
      return false;
    }
  }

  /**
   * Share of the logo that hardly shows on a tile of this luminance (YouTube's black type on a dark tile). Each bin
   * of the histogram holds the ink whose square-root luminance falls in it.
   */
  function unseen(ink, tileLum) {
    var share = 0;
    for (var b = 0; b < 8; b++) {
      var l = Math.pow((b + 0.5) / 8, 2);
      if ((Math.max(l, tileLum) + 0.05) / (Math.min(l, tileLum) + 0.05) < 1.8) share += ink[b];
    }
    return share;
  }

  function paint(box, top, bottom) {
    box.style.background = '-webkit-linear-gradient(top, ' + top + ', ' + bottom + ')';
    box.style.background = 'linear-gradient(' + top + ', ' + bottom + ')';
  }

  /** A color that is clearly a hue (Crunchyroll's orange), not black, white or a gray. */
  function colorful(rgb) {
    return Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]) >= 96;
  }

  /** own: the tile has the TV's color for the app, not one of SHELF's. */
  function showLogo(img, box, top, bottom, logo, own) {
    img.className = 'logo';
    img.src = logo.src;
    var a = rgbOf(top), z = rgbOf(bottom);
    var tileLum = (luminance(a[0], a[1], a[2]) + luminance(z[0], z[1], z[2])) / 2;
    // The tile takes the icon's background when the logo only reads on it, and when that background is the brand's
    // color: LG's bgColor isn't always the icon's (Crunchyroll's is black, on an orange icon).
    if (logo.bg && ((own && colorful(logo.bg)) || unseen(logo.ink, tileLum) > 0.35)) {
      var bg = 'rgb(' + logo.bg.join(',') + ')';
      var hex = '#' + ((1 << 24) | (logo.bg[0] << 16) | (logo.bg[1] << 8) | logo.bg[2]).toString(16).slice(1);
      paint(box, bg, darken(hex, 0.93));
    }
  }

  // MARK: - Pictures: a PNG in the icones folder replaces a tile's whole face

  /** The name a picture is found by: lower case letters and digits, "+" as "plus" (Canal+ is canalplus). */
  function pictureName(text) {
    return String(text || '').toLowerCase().replace(/\+/g, 'plus').replace(/[^a-z0-9]/g, '');
  }

  // Apps whose picture has another name than theirs: the TV's browser wears Safari's compass, Apple Music its note.
  var PICTURE_OF = {'com.webos.app.browser': 'safari', 'org.tizen.browser': 'safari', 'com.apple.applemusic': 'music'};

  /** The picture for an app, by its title then its id; '' when there is none. */
  function pictureFor(app) {
    var names = CONFIG.tiles || [], byTitle = pictureName(app.title), byId = pictureName(app.id);
    if (names.indexOf(byTitle) >= 0) return byTitle;
    if (names.indexOf(byId) >= 0) return byId;
    return PICTURE_OF[app.id] || '';
  }

  /** An input's picture: the antenna's, or the port's with or without a device on it (hdmi1, nohdmi1). */
  function inputPicture(input) {
    if (!input.key) return '';
    return input.key === 'live' ? 'livetv' : input.connected === false ? 'no' + input.key : input.key;
  }

  /** Fills a face with a picture; false when the file is missing, and the tile keeps its own face. */
  function pictureFace(box, name) {
    if (!name || (CONFIG.tiles || []).indexOf(name) < 0) return false;
    el('img', 'art', box).src = 'tiles/' + name + '.png';
    return true;
  }

  /** An app's face: its logo on its brand color (or its name, when the icon can't be read). */
  function face(app, box, wordSize) {
    if (pictureFace(box, pictureFor(app))) return;
    var k = shelfKey(app);
    var top = k ? k[3][0] : app.color ? darken(app.color, 0.92) : '#2A2A2E';
    var bottom = k ? k[3][1] : app.color ? darken(app.color, 0.62) : '#161618';
    paint(box, top, bottom);
    var word = el('div', 'word', box, app.title);
    if (wordSize) word.style.fontSize = wordSize + 'px';
    if (app.icon) {
      var img = el('img', '', box), url = app.icon;
      word.style.visibility = 'hidden';
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); word.style.visibility = ''; };
      if (lifted[url]) { showLogo(img, box, top, bottom, lifted[url], !k); return; }
      if (lifted[url] !== false) {
        img.onload = function () {
          img.onload = null;
          if (lifted[url] === undefined) lifted[url] = lift(img);
          if (lifted[url]) showLogo(img, box, top, bottom, lifted[url], !k);
        };
      }
      img.src = url;
    }
  }

  var apps = [], shelf = [], others = [], inputs = [];

  /** shelf_apps in config.properties: the shelf in that order, by id or name (part of it). */
  var WANTED = (CONFIG.shelfApps || []).map(function (s) { return s.toLowerCase(); });

  function pickShelf() {
    if (WANTED.length && Prefs.shelfConfig() !== WANTED.join(',')) {
      Prefs.set('shelf', null);
      Prefs.set('shelfConfig', WANTED.join(','));
    }
    var chosen = Prefs.shelf(), out = [];
    if (chosen) {
      var extras = builtins();   // the inputs, weather, prices and settings can sit on the bar too, by key
      for (var i = 0; i < chosen.length; i++) {
        for (var j = 0; j < apps.length; j++) if (apps[j].id === chosen[i]) out.push(apps[j]);
        for (var b = 0; b < extras.length; b++) if (extras[b].key === chosen[i]) out.push(extras[b]);
      }
      if (!out.length) out = apps.slice(0, FEW_APPS);
    } else if (WANTED.length) {
      for (var w = 0; w < WANTED.length; w++) {
        for (var k = 0; k < apps.length; k++) {
          var id = apps[k].id.toLowerCase(), title = apps[k].title.toLowerCase();
          if ((id.indexOf(WANTED[w]) >= 0 || title.indexOf(WANTED[w]) >= 0) && out.indexOf(apps[k]) < 0) { out.push(apps[k]); break; }
        }
      }
      if (!out.length) out = apps.slice(0, FEW_APPS);
    } else {
      for (var s = 0; s < SHELF.length && out.length < FEW_APPS; s++) {
        for (var a = 0; a < apps.length; a++) {
          if ((SHELF[s][1].test(apps[a].id) || SHELF[s][2].test(apps[a].title)) && out.indexOf(apps[a]) < 0) { out.push(apps[a]); break; }
        }
      }
      if (!out.length) out = apps.slice(0, FEW_APPS);
    }
    // Each entry of the bar is a grid-style item: {key, title, app} for an app, or a built-in tile (symbol, run).
    shelf = out.slice(0, SHELF_VISIBLE).map(function (x) { return x.key ? x : {key: x.id, app: x, title: x.title}; });
    others = apps.filter(function (x) { return !shelf.some(function (e) { return e.app === x; }); });
  }

  /** What the bar shows of its entries, so it is rebuilt only when that changed (a new weather symbol, an input's signal). */
  function shelfSignature() {
    return shelf.map(function (e) { return e.key + '|' + e.title + '|' + (e.symbol || '') + '|' + (e.live ? 1 : 0); }).join(',');
  }

  // MARK: - Focus

  var Z = {SHELF: 'shelf', GRID: 'grid', PROFILE: 'profile', MENU: 'menu', INFO: 'info', SETTINGS: 'settings', EDIT: 'edit', LANG: 'lang'};
  // back: where Back lands when a sheet closes. info: which info sheet is open (weather or prices).
  var st = {zone: Z.SHELF, back: Z.SHELF, shelf: 0, grid: 0, row: 0, edit: 0, lang: 0, menu: 0, info: ''};
  // The grid: 6 tiles a row, 3 rows in view, rows 260 apart. Closed, it sits 694 lower so only its first row peeks out
  // under the bar. gridMode: the bar is at the top and the grid is open. gridFirst: the row at the top of the view.
  var COLS = 6, ROWS = 3, ROW_STEP = 260, PEEK = 694, GRID_TOP = 360;
  // The whole screen scrolls this much further when the focused app is on the bottom row, so its name ends 62px above the screen's
  // edge, the same gap as the sides.
  var LAST_ROW_LIFT = 70;
  var gridMode = false, gridFirst = 0;

  // The 3 key lifts the focused app (shelf or grid): the arrows or the pointer then move it, OK, Back or 3 drops it.
  var carrying = false;

  function sheetOpen() { return st.zone === Z.INFO || st.zone === Z.SETTINGS || st.zone === Z.EDIT || st.zone === Z.LANG || st.zone === Z.MENU; }

  function updateFocus() {
    var i, list;
    list = $('tiles').children;
    for (i = 0; i < list.length; i++) {
      setClass(list[i], 'focus', st.zone === Z.SHELF && st.shelf === i);
      setClass(list[i], 'lift', carrying && st.zone === Z.SHELF && st.shelf === i);
    }
    setClass($('tiles'), 'on', st.zone === Z.SHELF);
    setClass($('platter'), 'on', st.zone === Z.SHELF);
    revealShelf();
    list = $('grid').children;
    for (i = 0; i < list.length; i++) {
      setClass(list[i], 'focus', st.zone === Z.GRID && st.grid === i);
      setClass(list[i], 'lift', carrying && st.zone === Z.GRID && st.grid === i);
    }
    setClass($('grid'), 'on', st.zone === Z.GRID);
    if (st.zone === Z.GRID) {
      var rows = Math.ceil(items.length / COLS), r = Math.floor(st.grid / COLS);
      gridFirst = Math.max(0, Math.min(rows - ROWS, r - 1));
    }
    placeGrid();
    setClass($('profile'), 'focus', st.zone === Z.PROFILE);
    setClass($('profile'), 'open', st.zone === Z.MENU);
    setClass($('pmenu'), 'open', st.zone === Z.MENU);
    list = $('pmenu').children;
    for (i = 0; i < list.length; i++) setClass(list[i], 'focus', st.zone === Z.MENU && st.menu === i);
    focusRows($('settings'), st.row, st.zone === Z.SETTINGS, SETTINGS_ROWS, SETTINGS_STEP);
    focusRows($('shelfedit'), st.edit, st.zone === Z.EDIT, SETTINGS_ROWS, SETTINGS_STEP);
    focusRows($('langpick'), st.lang, st.zone === Z.LANG, SETTINGS_ROWS, SETTINGS_STEP);
    if (langHint) langHint.textContent = (st.lang + 1) + ' / ' + languageChoices().length + '  ·  ' + tr('OK picks, Back cancels.');
    setClass(body, 'grid-mode', gridMode);
    setClass(body, 'grid-low', onLastRow());
  }

  /** The focused app is on the bottom row of the view: the whole screen (bar and grid) scrolls LAST_ROW_LIFT further. */
  function onLastRow() {
    return gridMode && st.zone === Z.GRID && Math.floor(st.grid / COLS) - gridFirst === ROWS - 1;
  }

  function placeGrid() {
    var y = (gridMode ? 0 : PEEK) - gridFirst * ROW_STEP, g = $('grid');
    if (onLastRow()) y -= LAST_ROW_LIFT;
    g.style.webkitTransform = g.style.transform = 'translateY(' + y + 'px)';
  }

  /** The rows of a sheet, the one at `index` focused; `visible` rows show at once, `step` px apart (a list scrolls past them). */
  function focusRows(sheet, index, on, visible, step) {
    var rows = sheet.querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) setClass(rows[i], 'focus', on && i === index);
    var holder = sheet.querySelector('.rows');
    if (!holder) return;
    visible = visible || 7;
    step = step || 78;
    var first = Math.max(0, Math.min(rows.length - visible, index - Math.floor(visible / 2)));
    holder.style.webkitTransform = holder.style.transform = 'translateY(' + (-first * step) + 'px)';
  }

  // MARK: - Background

  var bgUrl = null, bgFront = 'bgA';

  /** The first pick's photo (with a TMDB key) as the background: drawn tiny and stretched, it's already as soft as a heavy blur. */
  function backdrop(url) {
    if (url === bgUrl) return;
    bgUrl = url;
    var next = bgFront === 'bgA' ? 'bgB' : 'bgA';
    if (!url) {
      setClass($('bgA'), 'on', false);
      setClass($('bgB'), 'on', false);
      return;
    }
    var img = new Image();
    img.onload = function () {
      if (bgUrl !== url) return;
      var canvas = $(next), ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setClass(canvas, 'on', true);
      setClass($(bgFront), 'on', false);
      bgFront = next;
    };
    img.src = url;
  }

  var BACKGROUNDS = CONFIG.backgrounds || [];

  /** The background photo's file name: the one picked in Home Settings, else the build's, else the first; null for none. */
  function backgroundName() {
    var b = Prefs.background();
    if (b === 'none') return null;
    return BACKGROUNDS.indexOf(b) >= 0 ? b : BACKGROUNDS[0] || null;
  }

  /** "Mon-Photo_2.jpg" as "Mon Photo 2". */
  function backgroundLabel(name) {
    return name ? name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') : tr('shelf|Off');
  }

  var photoShown = null;

  /** Shows the chosen photo once it has loaded (a large one takes a moment on a TV); none fades it out. */
  function applyBackground() {
    var name = backgroundName(), layer = $('photo');
    setClass(body, 'has-photo', !!name);
    if (name === photoShown) return;
    photoShown = name;
    if (!name) { setClass(layer, 'on', false); return; }
    var url = 'backgrounds/' + encodeURIComponent(name), img = new Image();
    img.onload = function () {
      if (photoShown !== name) return;
      layer.style.backgroundImage = 'url(' + url + ')';
      setClass(layer, 'on', true);
    };
    img.src = url;
  }

  function renderBackground() {
    applyBackground();
    if (backgroundName()) { backdrop(''); return; }
    var list = Data.picks(null);
    backdrop(list.length ? Data.image(list[0].backdrop, 'w300') : '');
  }

  // MARK: - Profile pill: the time and a round that opens Home Settings

  function renderClock() {
    $('profile').firstChild.textContent = formatDate('format|h:mm', Date.now());
  }

  /** On the minute, so the clock never runs late (the 30-second refresh could, by up to 30 s). */
  function tickClock() {
    renderClock();
    setTimeout(tickClock, 60000 - Date.now() % 60000 + 50);
  }

  // MARK: - Shelf

  var shelfFirst = 0, tileStep = 0, tileLeft = 0, shelfSig = '';

  function renderShelf() {
    var n = Math.min(shelf.length, SHELF_VISIBLE), gap = 48, pad = 40, tw = 250, th = 150;
    var width = n * tw + Math.max(0, n - 1) * gap, left = (1920 - width) / 2;
    var platter = $('platter');
    platter.style.display = n ? '' : 'none';
    platter.style.left = (left - pad) + 'px';
    platter.style.width = (width + 2 * pad) + 'px';
    var tiles = $('tiles');
    tiles.innerHTML = '';
    shelfSig = shelfSignature();
    tileStep = tw + gap;
    tileLeft = left;
    shelfFirst = Math.max(0, Math.min(shelfFirst, shelf.length - n));
    for (var i = 0; i < shelf.length; i++) {
      var t = el('div', 'tile', tiles);
      t.key = shelf[i].key;
      t.style.top = (784 + pad) + 'px';
      if (shelf[i].app) face(shelf[i].app, el('div', 'face', t), wordFit(shelf[i].title, tw, 30));
      else symbolFace(shelf[i], el('div', 'face', t));
      hover(t, Z.SHELF, i);
    }
    // More apps than fit: a small arrow inside the glass's edge on each side that has more, where no tile reaches
    // even focused (inside the screen's safe area).
    platter.innerHTML = '';
    for (var a = 0; a < 2; a++) {
      var arrow = sym('chevron_right', platter);
      arrow.className += a ? ' more' : ' more back';
      arrow.style.left = (a ? width + 2 * pad - 14 : 14) - 8.5 + 'px';
      arrow.style.top = (pad + th / 2 - 8.5) + 'px';
    }
    st.shelf = Math.min(st.shelf, Math.max(0, shelf.length - 1));
    placeTiles();
  }

  /** The row slides (a transform on #tiles, which old TVs animate), and the apps it takes past the glass fade out. */
  function placeTiles() {
    var row = $('tiles'), tiles = row.children, n = Math.min(shelf.length, SHELF_VISIBLE);
    for (var i = 0; i < shelf.length; i++) {
      var shown = i >= shelfFirst && i < shelfFirst + n;
      tiles[i].style.left = (tileLeft + i * tileStep) + 'px';
      tiles[i].style.opacity = shown ? '' : '0';
      tiles[i].style.pointerEvents = shown ? '' : 'none';
    }
    row.style.webkitTransform = row.style.transform = 'translateX(' + (-shelfFirst * tileStep) + 'px)';
    var arrows = $('platter').children;
    arrows[0].style.visibility = shelfFirst > 0 ? '' : 'hidden';
    arrows[1].style.visibility = shelfFirst + n < shelf.length ? '' : 'hidden';
  }

  /** Scrolls the shelf, one app at a time, so the focused app is shown. */
  function revealShelf() {
    var n = Math.min(shelf.length, SHELF_VISIBLE);
    var first = Math.max(0, Math.min(Math.max(shelfFirst, st.shelf - n + 1), Math.min(st.shelf, shelf.length - n)));
    if (first === shelfFirst || !shelf.length) return;
    shelfFirst = first;
    placeTiles();
  }

  // MARK: - Grid: every app that isn't on the bar, with TopazeOS's own tiles first

  var items = [], gridKey = '';

  /** Weather, prices, the inputs and the settings as apps: a symbol on a color, a name, and what OK does. */
  function builtins() {
    var out = [], coins = Data.activeCoins(), w = Data.weather, i;
    if (Prefs.weather()) {
      out.push({key: 'weather', title: tr('Weather'), symbol: w ? Data.symbol(w.code, w.isDay) : 'partly_cloudy_day', colors: ['#4DA3FF', '#1E5FD1'],
        run: function () { openInfo('weather'); }});
    }
    if (coins.length) {
      out.push({key: 'crypto', title: tr('Crypto'), symbol: 'bitcoin', colors: ['#F7A21B', '#B85F00'], run: function () { openInfo('prices'); }});
    }
    for (i = 0; i < inputs.length; i++) {
      out.push({key: 'input:' + inputs[i].id, title: inputs[i].label || tr('Live TV'), symbol: inputs[i].symbol, picture: inputPicture(inputs[i]), colors: ['#3C3F48', '#1D1F25'], live: !!inputs[i].connected,
        run: launcher(inputs[i].id, inputs[i].label)});
    }
    out.push({key: 'home-settings', title: tr('Settings'), symbol: 'settings', picture: 'reglage', colors: ['#78B5D6', '#3F7FA3'], run: openSettings});
    out.push({key: 'tv-settings', title: tr('TV Settings'), symbol: 'tv_settings', picture: 'reglagetv', colors: ['#6C6C74', '#38383E'], run: tvSettings});
    return out;
  }

  function symbolFace(item, box) {
    if (pictureFace(box, item.picture)) return;
    paint(box, item.colors[0], item.colors[1]);
    sym(item.symbol, box).className += ' bsym';
    el('div', 'bname', box, item.title).style.fontSize = wordFit(item.title, 250, 27) + 'px';
    if (item.live) el('div', 'live', box);
  }

  /** The tiles in the order moving them left them; those it doesn't know (a new app) follow in the default order. */
  function inSavedOrder(list) {
    var saved = Prefs.gridOrder() || [], out = [], i, j;
    for (i = 0; i < saved.length; i++) {
      for (j = 0; j < list.length; j++) if (list[j].key === saved[i] && out.indexOf(list[j]) < 0) out.push(list[j]);
    }
    for (j = 0; j < list.length; j++) if (out.indexOf(list[j]) < 0) out.push(list[j]);
    return out;
  }

  /** Rebuilds the grid when what it holds changed (or force: a new language). */
  function renderGrid(force) {
    var onBar = builtins().filter(function (b) { return !shelf.some(function (e) { return e.key === b.key; }); });
    var list = inSavedOrder(onBar.concat(others.map(function (a) { return {key: a.id, app: a, title: a.title}; })));
    var key = list.map(function (x) { return x.title + '|' + (x.app ? x.app.id : x.symbol + (x.picture || '')); }).join(',');
    if (!force && key === gridKey) return;
    gridKey = key;
    items = list;
    var grid = $('grid');
    grid.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i], t = el('div', 'tile', grid), f = el('div', 'face', t);
      t.key = it.key;
      t.style.left = (90 + (i % COLS) * 298) + 'px';
      t.style.top = (GRID_TOP + Math.floor(i / COLS) * ROW_STEP) + 'px';
      if (it.app) face(it.app, f, wordFit(it.title, 250, 30));
      else symbolFace(it, f);
      el('div', 'label', t, it.title);
      hover(t, Z.GRID, i);
    }
    st.grid = Math.min(st.grid, Math.max(0, items.length - 1));
    if (!items.length && st.zone === Z.GRID) { leaveGrid(); return; }
    updateFocus();
  }

  function enterGrid() {
    if (!items.length) return;
    gridMode = true;
    gridFirst = 0;
    st.grid = Math.min(items.length - 1, Math.max(0, Math.min(COLS - 1, st.shelf - shelfFirst)));
    st.zone = Z.GRID;
    updateFocus();
  }

  /** Back to the bar, on the app above the column the grid had the focus on. */
  function leaveGrid() {
    gridMode = false;
    gridFirst = 0;
    st.zone = Z.SHELF;
    st.shelf = Math.max(0, Math.min(shelf.length - 1, shelfFirst + st.grid % COLS));
    updateFocus();
  }

  function moveGrid(dx, dy) {
    var g = st.grid, n = items.length, r = Math.floor(g / COLS);
    if (dx) {
      if (g + dx >= 0 && g + dx < n && Math.floor((g + dx) / COLS) === r) st.grid = g + dx;
    } else if (dy < 0) {
      if (r === 0) { leaveGrid(); return; }
      st.grid = g - COLS;
    } else if (dy > 0) {
      var down = g + COLS;
      if (down >= n && Math.floor((n - 1) / COLS) > r) down = n - 1;   // a shorter last row: its last app
      if (down < n) st.grid = down;
    }
    updateFocus();
  }

  // MARK: - Info sheets: the weather and the prices, opened from their tiles

  function openInfo(kind) {
    if (!sheetOpen()) st.back = st.zone;
    st.zone = Z.INFO;
    st.info = kind;
    renderInfo();
    openSheet('info');
    updateFocus();
  }

  function renderInfo() {
    var sheet = $('info');
    while (sheet.children.length > 1) sheet.removeChild(sheet.lastChild);
    var panel = el('div', 'panel glass', sheet);
    panel.id = st.info === 'prices' ? 'prices' : 'weather';
    panel.style.left = '160px';
    panel.style.width = '1600px';
    if (st.info === 'prices') renderPrices(panel, Data.activeCoins());
    else renderWeather(panel);
  }

  function refreshInfo() {
    if (st.zone === Z.INFO) renderInfo();
  }

  function closeSheets() {
    setClass($('info'), 'open', false);
    setClass($('settings'), 'open', false);
    setClass($('settings'), 'under', false);
    setClass($('shelfedit'), 'open', false);
    setClass($('langpick'), 'open', false);
    langHint = null;
    st.zone = st.back;
    updateFocus();
  }

  function renderWeather(card) {
    el('div', 'head', card, Data.city || tr('Weather'));
    var w = Data.weather;
    if (!w) {
      el('div', 'cond', card, tr('No weather data right now.')).style.top = '96px';
      return;
    }
    var now = el('div', 'now', card);
    sym(Data.symbol(w.code, w.isDay), now);
    el('span', 'temp', now, Data.degrees(w.temp));
    el('div', 'cond', card, Data.condition(w.code, w.isDay));
    el('div', 'range', card, trf('H:{max}', {max: Data.degrees(w.max)}) + '   ' + trf('L:{min}', {min: Data.degrees(w.min)}));
    el('div', 'split', card);
    // Home Settings → Forecast: the next 6 hours or the next 5 days (the hours until a forecast has days).
    var days = Prefs.forecast() === 'days' && w.days && w.days.length > 0, list = days ? w.days : w.hours, n = days ? 5 : 6;
    var hours = el('div', 'hours', card), width = parseFloat(card.style.width) - 30 - 422, hw = width / n;
    for (var i = 0; list && i < list.length && i < n; i++) {
      var h = el('div', 'hour', hours), x = list[i];
      h.style.left = (hw * i) + 'px';
      h.style.width = hw + 'px';
      el('div', 't', h, days ? Data.weekday(x.at) : Data.hour(x.at));
      sym(Data.symbol(x.code, days || x.day), h);
      var t = el('div', 'd', h, Data.degrees(days ? x.max : x.temp));
      if (days) el('span', 'low', t, Data.degrees(x.min));
    }
    var sun = el('div', 'sun', card);
    if (w.sunrise) { var a = el('span', '', sun); sym('sunrise', a); a.appendChild(document.createTextNode(trf('Sunrise {time}', {time: Data.time(w.sunrise)}))); }
    if (w.sunset) { var b = el('span', '', sun); sym('sunset', b); b.appendChild(document.createTextNode(trf('Sunset {time}', {time: Data.time(w.sunset)}))); }
  }

  function renderPrices(card, coins) {
    el('div', 'head', card, tr('Crypto'));
    var stale = Data.staleness(Data.pricesAt, 5 * 60000);
    el('div', 'side', card, stale ? trf('quotes|{ago}', {ago: stale}) : tr('24h change'));
    for (var j = 0; j < coins.length; j++) {
      var i = coins[j], row = el('div', 'coin', card);
      row.style.top = (86 + 52 * j) + 'px';
      coin(i, row);
      el('span', 'n', row, Data.coinName(i));
      el('span', 'p', row, Data.money(Data.prices[i]));
      var ch = Data.changes[i];
      if (!isNaN(ch)) el('span', 'c ' + (ch >= 0 ? 'up' : 'down'), row, Data.change(ch));
    }
  }

  // MARK: - Home Settings

  function settingRows() {
    var unit = Prefs.temperature(), theme = Prefs.theme();
    var auto = tr('Automatic'), picked = pickedLanguage();
    var rows = [
      {label: tr('Language'), value: picked === 'auto' ? auto : I18N.languageName(picked), opens: true, language: true,
        step: function (d) { if (d >= 0) openLanguages(); }},
      {label: tr('Temperature'), value: unit === 'C' ? '°C' : unit === 'F' ? '°F' : tr('unit|Automatic'),
        step: function (d) { cycle('temperature', ['auto', 'C', 'F'], unit, d); refreshInfo(); }},
      {label: tr('Theme'), value: theme === 'light' ? tr('Light') : theme === 'dark' ? tr('Dark') : auto,
        step: function (d) { cycle('theme', ['auto', 'light', 'dark'], theme, d); checkNight(); }},
      {label: tr('Background'), value: backgroundLabel(backgroundName()), hidden: !BACKGROUNDS.length,
        step: function (d) { cycle('background', BACKGROUNDS.concat(['none']), backgroundName() || 'none', d); renderBackground(); }},
      {label: tr('Weather widget'), toggle: Prefs.weather(),
        step: function () { Prefs.set('weather', !Prefs.weather()); renderGrid(); }},
      {label: tr('Forecast'), value: Prefs.forecast() === 'days' ? tr('Next days') : tr('Next hours'),
        step: function (d) { cycle('forecast', ['hours', 'days'], Prefs.forecast(), d); refreshInfo(); }},
      {label: tr('Quotes widget'), toggle: Prefs.quotes(),
        step: function () { Prefs.set('quotes', !Prefs.quotes()); Data.settingsChanged(); }}
    ];
    var names = ['Bitcoin', 'Ethereum', 'Solana', tr('Dollar')];
    var count = Data.currency === 'BRL' ? 4 : 3;
    for (var i = 0; i < count; i++) {
      (function (i) {
        rows.push({label: names[i], toggle: Prefs.quotes() && Prefs.coin(i), dim: !Prefs.quotes(),
          step: function () { if (Prefs.quotes()) { Prefs.setCoin(i, !Prefs.coin(i)); Data.settingsChanged(); } }});
      })(i);
    }
    rows.push({label: tr('Shelf'), value: '›', step: function (d) { if (d >= 0) openShelfEdit(); }});
    if (TV.name === 'webos') rows.push({label: tr('All TV apps'), value: '›', step: function (d) { if (d >= 0) allowTvApps(); }});
    rows.push({label: tr('TV Settings'), value: '›', step: function (d) { if (d >= 0) tvSettings(); }});
    return rows.filter(function (r) { return !r.hidden; });
  }

  /** LG, webOS 6 and newer: the TV lists all its apps only once it has allowed that, on a request it shows on screen. */
  function allowTvApps() {
    toast(tr('Accept the request on the TV'));
    TV.allowApps(function (ok) {
      if (!ok) { toast(tr("The TV didn't allow it")); return; }
      loadApps(function () { renderShelf(); renderGrid(); });
    });
  }

  function cycle(name, values, current, d) {
    var i = values.indexOf(current);
    Prefs.set(name, values[(i + (d || 1) + values.length) % values.length]);
  }

  var rowsNow = [];

  // The Settings page (Figma's Settings App): a title, the mark on the left and 12 rows of 60 px, 72 apart, on the right.
  var SETTINGS_ROWS = 12, SETTINGS_STEP = 72;

  /** Opens a sheet: what was just rendered is committed first, so its menu slides in from where it was drawn (off screen). */
  function openSheet(id) {
    var sheet = $(id);
    void sheet.offsetWidth;
    setClass(sheet, 'open', true);
  }

  // The list scrolls under the title: its zone reaches the top of the screen, and the rows start SETTINGS_TOP down.
  var SETTINGS_TOP = 183;

  function listHeight(count) { return Math.min(count, SETTINGS_ROWS) * SETTINGS_STEP + SETTINGS_TOP; }

  /**
   * The zone the rows scroll in, and over its top Figma's Frame 321, the header: its picture (frame321.png) over a
   * progressive blur of five layers, each blurrier and shorter than the last, so rows going up turn soft, then vanish.
   */
  function zone(box) {
    var z = el('div', 'zone', box);
    var f = el('div', 'fade', box);
    for (var i = 0; i < 5; i++) el('i', '', f);
    el('u', '', f);
    return z;
  }

  /** The brand mark on the left of Settings. */
  function mark(box) {
    var m = el('div', 'mark', box), img = document.createElement('img');
    img.src = 'bo.png';
    img.alt = '';
    m.appendChild(img);
  }

  function renderSettings() {
    var box = $('settings').firstChild;
    box.innerHTML = '';
    el('div', 'title', box, tr('Settings'));
    mark(box);
    var list = el('div', 'list', zone(box)), holder = el('div', 'rows', list);
    rowsNow = settingRows();
    list.style.height = listHeight(rowsNow.length) + 'px';
    for (var i = 0; i < rowsNow.length; i++) {
      var r = rowsNow[i], row = el('div', 'row' + (r.dim ? ' dim' : ''), holder, r.label);
      if (r.toggle !== undefined) setClass(el('div', 'toggle', row), 'on', r.toggle);
      else {
        var v = el('span', 'value', row);
        if (r.value === '›') v.textContent = '›';
        else if (r.opens) { v.appendChild(document.createTextNode(r.value)); el('span', 'chev', v, '›'); }
        else { el('span', 'chev', v, '‹'); v.appendChild(document.createTextNode(r.value)); el('span', 'chev', v, '›'); }
      }
      hover(row, Z.SETTINGS, i);
    }
    updateFocus();
  }

  function openSettings() {
    if (!sheetOpen()) st.back = st.zone;
    st.zone = Z.SETTINGS;
    st.row = 0;
    renderSettings();
    void $('settings').offsetWidth;
    setClass($('settings'), 'under', false);
    setClass($('settings'), 'open', true);
    updateFocus();
  }

  // MARK: - Language: a list of every catalogue in its own name, as on Android (moving through it doesn't switch the app)

  var langHint = null;

  function languageChoices() {
    return ['auto'].concat(I18N.languages());
  }

  /** The language in use: "auto", or the catalogue the setting resolved to ("pt-BR" in config.properties is "pt"). */
  function pickedLanguage() {
    return Prefs.language() === 'auto' ? 'auto' : I18N.lang;
  }

  function renderLanguages() {
    var box = $('langpick').firstChild, choices = languageChoices(), current = choices.indexOf(pickedLanguage());
    box.innerHTML = '';
    el('div', 'title', box, tr('Language'));
    var list = el('div', 'list', zone(box)), holder = el('div', 'rows', list);
    list.style.height = listHeight(choices.length) + 'px';
    for (var i = 0; i < choices.length; i++) {
      var row = el('div', 'row', holder, choices[i] === 'auto' ? tr('Automatic') : I18N.languageName(choices[i]));
      if (i === current) sym('check', el('span', 'value', row));
      hover(row, Z.LANG, i);
    }
    langHint = el('div', 'hint', box);
    updateFocus();
  }

  function openLanguages() {
    st.zone = Z.LANG;
    st.lang = Math.max(0, languageChoices().indexOf(pickedLanguage()));
    renderLanguages();
    setClass($('settings'), 'under', true);
    openSheet('langpick');
    updateFocus();
  }

  /** OK: the language under the focus; Back: none. Either way, back to Home Settings, on the Language row. */
  function closeLanguages(pick) {
    setClass($('langpick'), 'open', false);
    langHint = null;
    var code = languageChoices()[st.lang];
    if (pick && code !== pickedLanguage()) {
      Prefs.set('language', code);
      I18N.set(Prefs.language());
      renderAll();
      Data.refresh();   // the picks' titles and genres come in the new language
    }
    openSettings();
    for (var i = 0; i < rowsNow.length; i++) if (rowsNow[i].language) st.row = i;
    updateFocus();
  }

  // MARK: - Shelf editor: which apps, in what order

  function editList() {
    var ids = shelf.map(function (a) { return a.key; });
    return {ids: ids, rows: apps.slice().sort(function (a, b) {
      var ia = ids.indexOf(a.id), ib = ids.indexOf(b.id);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return a.title.toLowerCase() < b.title.toLowerCase() ? -1 : 1;
    })};
  }

  function renderShelfEdit() {
    var box = $('shelfedit').firstChild, e = editList();
    box.innerHTML = '';
    el('div', 'title', box, tr('Shelf'));
    var list = el('div', 'list', zone(box)), holder = el('div', 'rows', list);
    list.style.height = listHeight(e.rows.length) + 'px';
    for (var i = 0; i < e.rows.length; i++) {
      var a = e.rows[i], at = e.ids.indexOf(a.id), row = el('div', 'row', holder, a.title);
      var place = el('span', 'value', row, at >= 0 ? '#' + (at + 1) : tr('shelf|Off'));
      if (at >= 0) sym('check', place).style.marginLeft = '16px';   // on the shelf: a check, as in the pickers
      hover(row, Z.EDIT, i);
    }
    el('div', 'hint', box, tr('OK adds or removes an app. ← → change the order.'));
    updateFocus();
  }

  function openShelfEdit() {
    st.zone = Z.EDIT;
    st.edit = 0;
    renderShelfEdit();
    setClass($('settings'), 'under', true);
    openSheet('shelfedit');
    updateFocus();
  }

  function editShelf(dx) {
    var e = editList(), app = e.rows[st.edit];
    if (!app) return;
    var ids = e.ids.slice(), at = ids.indexOf(app.id);
    if (dx === 0) {
      if (at >= 0) ids.splice(at, 1);
      else if (ids.length >= SHELF_VISIBLE) { toast(tr('The bar holds 6 apps at most')); return; }
      else ids.push(app.id);
    } else {
      if (at < 0) return;
      var to = Math.max(0, Math.min(ids.length - 1, at + dx));
      ids.splice(at, 1);
      ids.splice(to, 0, app.id);
    }
    Prefs.set('shelf', ids);
    pickShelf();
    renderShelf();
    renderGrid();
    var again = editList();
    for (var i = 0; i < again.rows.length; i++) if (again.rows[i].id === app.id) st.edit = i;
    renderShelfEdit();
  }

  // MARK: - Opening things

  function launcher(id, name) {
    return function () {
      TV.launch(id, null, function (ok) {
        if (!ok) toast(trf("Couldn't open {app}.", {app: name || id}));
      });
    };
  }

  function tvSettings() {
    TV.settings(function (ok) {
      if (!ok) toast(tr("Couldn't open TV Settings"));
    });
  }

  // MARK: - Moving an app (the 3 key)

  /** The remote's 3 key (the number row, or the keypad's), which lifts the focused tile and drops it again. */
  var KEY_MOVE = 51, KEY_MOVE_PAD = 99;

  /** Whether the focused tile can be lifted: an app on the shelf, or a tile of the grid. */
  function movable() {
    return !carrying && ((st.zone === Z.SHELF && !!shelf[st.shelf]) || (st.zone === Z.GRID && !!items[st.grid]));
  }

  function pickUp() {
    if (!movable()) return;
    carrying = true;
    toast(tr('Move with the arrows, OK to drop'));
    updateFocus();
  }

  function drop() {
    carrying = false;
    setClass($('toast'), 'on', false);
    updateFocus();
  }

  /** Where each tile of `holder` sits, by key: taken before a move, so the tiles can slide from there. */
  function snapshot(holder) {
    var out = {}, tiles = holder.children;
    for (var i = 0; i < tiles.length; i++) out[tiles[i].key] = [parseFloat(tiles[i].style.left), parseFloat(tiles[i].style.top)];
    return out;
  }

  /** After the tiles of `holder` were rebuilt: they slide from where `before` had them; the tile `pop` (new here) grows in. */
  function slide(holder, before, pop) {
    var tiles = holder.children, moving = [], i, t, p, dx, dy, s;
    for (i = 0; i < tiles.length; i++) {
      t = tiles[i];
      p = before[t.key];
      dx = p ? p[0] - parseFloat(t.style.left) : 0;
      dy = p ? p[1] - parseFloat(t.style.top) : 0;
      if (!dx && !dy && t.key !== pop) continue;
      s = (' ' + t.className + ' ').indexOf(' lift ') >= 0 ? 1.32 : (' ' + t.className + ' ').indexOf(' focus ') >= 0 ? 1.224 : 1;
      t.style.webkitTransition = t.style.transition = 'none';
      t.style.webkitTransform = t.style.transform = 'translate(' + dx + 'px, ' + dy + 'px) scale(' + (t.key === pop ? s * 0.6 : s) + ')';
      if (t.key === pop) t.style.opacity = '0';
      moving.push(t);
    }
    if (!moving.length) return;
    void holder.offsetWidth;   // commits the start before it is released
    var glide = 'transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1), box-shadow 0.2s, opacity 0.3s';
    for (i = 0; i < moving.length; i++) {
      t = moving[i];
      t.style.webkitTransition = t.style.transition = glide;
      t.style.webkitTransform = t.style.transform = '';
      if (t.key === pop) t.style.opacity = '';
    }
    setTimeout(function () {
      for (var j = 0; j < moving.length; j++) moving[j].style.webkitTransition = moving[j].style.transition = '';
    }, 400);
  }

  /** Puts the carried app at position `to` of its row of apps (the shelf, or the grid) and saves the order. */
  function carryTo(to) {
    var keys, holder = st.zone === Z.SHELF ? $('tiles') : $('grid'), before = snapshot(holder);
    if (st.zone === Z.SHELF) {
      to = Math.max(0, Math.min(shelf.length - 1, to));
      if (to === st.shelf) return;
      keys = shelf.map(function (a) { return a.key; });
      keys.splice(to, 0, keys.splice(st.shelf, 1)[0]);
      Prefs.set('shelf', keys);
      pickShelf();
      renderShelf();
      st.shelf = to;
    } else {
      to = Math.max(0, Math.min(items.length - 1, to));
      if (to === st.grid) return;
      keys = items.map(function (x) { return x.key; });
      keys.splice(to, 0, keys.splice(st.grid, 1)[0]);
      Prefs.set('gridOrder', keys);
      renderGrid(true);
      st.grid = to;
    }
    updateFocus();
    slide(st.zone === Z.SHELF ? $('tiles') : $('grid'), before, null);
  }

  /** The carried tile goes from the grid up into the bar, at `at` (default: above the column it was in). */
  function carryToShelf(at) {
    var it = items[st.grid];
    if (!it) return;
    var ids = shelf.map(function (a) { return a.key; }), onShelf = snapshot($('tiles')), inGrid = snapshot($('grid'));
    var full = ids.length >= SHELF_VISIBLE, swapped = null;
    if (at === undefined) at = st.grid % COLS;
    at = Math.max(0, Math.min(full ? ids.length - 1 : ids.length, at));
    if (full) {   // the bar holds 6 at most: the tile lands in the place of the one it reaches, which takes its place in the grid
      swapped = shelf[at];
      ids[at] = it.key;
      var keys = items.map(function (x) { return x.key; });
      keys[st.grid] = swapped.key;
      Prefs.set('gridOrder', keys);
    } else {
      ids.splice(at, 0, it.key);
    }
    Prefs.set('shelf', ids);
    pickShelf();
    renderShelf();
    renderGrid(true);
    gridMode = false;
    gridFirst = 0;
    st.zone = Z.SHELF;
    st.shelf = at;
    updateFocus();
    slide($('tiles'), onShelf, it.key);
    slide($('grid'), inGrid, swapped && swapped.key);
  }

  /** The carried app goes from the bar down into the grid, which opens; it lands at `at` (default: the column it was over). */
  function carryToGrid(at) {
    if (shelf.length < 2) return;   // the bar keeps at least one app
    var app = shelf[st.shelf], ids = shelf.map(function (a) { return a.key; }), keys = items.map(function (x) { return x.key; });
    var onShelf = snapshot($('tiles')), inGrid = snapshot($('grid'));
    if (at === undefined) at = Math.max(0, Math.min(COLS - 1, st.shelf - shelfFirst));
    at = Math.max(0, Math.min(keys.length, at));
    ids.splice(st.shelf, 1);
    keys.splice(at, 0, app.key);
    Prefs.set('shelf', ids);
    Prefs.set('gridOrder', keys);
    pickShelf();
    renderShelf();
    renderGrid(true);
    gridMode = true;
    gridFirst = 0;
    st.zone = Z.GRID;
    st.grid = at;
    updateFocus();
    slide($('tiles'), onShelf, null);
    slide($('grid'), inGrid, app.key);
  }

  function activate() {
    if (carrying) { drop(); return; }
    switch (st.zone) {
      case Z.SHELF:
        var tile = shelf[st.shelf];
        if (!tile) return;
        if (tile.run) tile.run();
        else launcher(tile.app.id, tile.title)();
        return;
      case Z.GRID:
        var it = items[st.grid];
        if (!it) return;
        if (it.run) it.run();
        else launcher(it.app.id, it.title)();
        return;
      case Z.PROFILE:
        openProfileMenu();
        return;
      case Z.MENU:
        profileItems()[st.menu].run();
        return;
      case Z.INFO:
        closeSheets();
        return;
      case Z.SETTINGS:
        if (rowsNow[st.row]) { rowsNow[st.row].step(1); if (st.zone === Z.SETTINGS) renderSettings(); }
        return;
      case Z.EDIT:
        editShelf(0);
        return;
      case Z.LANG:
        closeLanguages(true);
        return;
      default:
        throw new Error('Unhandled zone: ' + st.zone);
    }
  }

  function move(dx, dy) {
    if (carrying) {
      if (st.zone === Z.SHELF) { if (dy > 0) carryToGrid(); else if (dx) carryTo(st.shelf + dx); }
      else if (dy < 0 && st.grid < COLS) carryToShelf();
      else carryTo(st.grid + dx + dy * COLS);
      return;
    }
    switch (st.zone) {
      case Z.SHELF:
        if (dx) st.shelf = Math.max(0, Math.min(shelf.length - 1, st.shelf + dx));
        else if (dy > 0) { enterGrid(); return; }
        else if (dy < 0) st.zone = Z.PROFILE;
        break;
      case Z.GRID:
        moveGrid(dx, dy);
        return;
      case Z.PROFILE:
        if (dy > 0) st.zone = Z.SHELF;
        break;
      case Z.MENU:
        // two columns, two rows
        var col = Math.max(0, Math.min(1, st.menu % 2 + dx)), line = Math.max(0, Math.min(1, Math.floor(st.menu / 2) + dy));
        st.menu = line * 2 + col;
        break;
      case Z.INFO:
        break;
      case Z.SETTINGS:
        if (dy) st.row = Math.max(0, Math.min(rowsNow.length - 1, st.row + dy));
        else if (dx && rowsNow[st.row]) {
          var r = rowsNow[st.row];
          if (r.value !== '›') { r.step(dx); if (st.zone === Z.SETTINGS) renderSettings(); }
        }
        break;
      case Z.EDIT:
        if (dy) st.edit = Math.max(0, Math.min(apps.length - 1, st.edit + dy));
        else if (dx) editShelf(dx);
        break;
      case Z.LANG:
        if (dy) st.lang = Math.max(0, Math.min(languageChoices().length - 1, st.lang + dy));
        break;
      default:
        throw new Error('Unhandled zone: ' + st.zone);
    }
    updateFocus();
  }

  function back() {
    if (carrying) { drop(); return; }
    if (st.zone === Z.EDIT) { setClass($('shelfedit'), 'open', false); openSettings(); st.row = rowsNow.length - 2; updateFocus(); return; }
    if (st.zone === Z.LANG) { closeLanguages(false); return; }
    if (st.zone === Z.MENU) { closeProfileMenu(); return; }
    if (st.zone === Z.PROFILE) { st.zone = Z.SHELF; updateFocus(); return; }
    if (sheetOpen()) { closeSheets(); return; }
    if (st.zone === Z.GRID) { leaveGrid(); return; }
    TV.back();
  }

  var pointer = null;

  /** True when the pointer really moved: a tile sliding under a still pointer must not steal the focus. */
  function pointerMoved(e) {
    var moved = pointer !== null && (pointer[0] !== e.clientX || pointer[1] !== e.clientY);
    pointer = [e.clientX, e.clientY];
    return moved;
  }

  /** The pointer focuses what it's over (the Magic Remote, or a mouse when previewing). */
  function hover(node, zone, index) {
    function focus() {
      if (carrying) {   // the pointer drags the carried app to the tile it reaches
        if (zone === st.zone && (zone === Z.SHELF || zone === Z.GRID)) carryTo(index);
        else if (zone === Z.SHELF && st.zone === Z.GRID) carryToShelf(index);
        else if (zone === Z.GRID && st.zone === Z.SHELF) carryToGrid(index);
        return;
      }
      var sheetRow = zone === Z.SETTINGS || zone === Z.EDIT || zone === Z.LANG || zone === Z.MENU;
      if (saverOn || sheetOpen() !== sheetRow) return;
      st.zone = zone;
      if (zone === Z.GRID) {
        gridMode = true;
        st.grid = index;
      } else {
        gridMode = false;
        gridFirst = 0;
        if (zone === Z.SHELF) st.shelf = index;
        else if (zone === Z.SETTINGS) st.row = index;
        else if (zone === Z.EDIT) st.edit = index;
        else if (zone === Z.LANG) st.lang = index;
        else if (zone === Z.MENU) st.menu = index;
      }
      updateFocus();
    }
    node.onmousemove = function (e) { if (pointerMoved(e)) focus(); };
    node.onclick = function (e) {
      pointerMoved(e);
      focus();
      activate();
    };
  }

  // MARK: - Profile menu: the pill grows when focused (↑ from the bar); OK opens a menu of quick actions out of it

  var network = null;   // {kind, name}: what the TV says of its network, asked each time the menu opens

  function networkLine() {
    if (!network) return '';
    if (network.kind === 'wifi') return network.name;
    if (network.kind === 'wired') return tr('Wired');
    if (network.kind === 'none') return tr('Not connected');
    return '';
  }

  function profileItems() {
    function settings() { closeProfileMenu(); TV.settings(function (ok) { if (!ok) toast(tr("Couldn't open TV Settings")); }); }
    return [
      {key: 'power', label: tr('Power Off'), icon: 'menu-power.svg', run: function () {
        closeProfileMenu();
        TV.powerOff(function (ok) { if (!ok) toast(tr("Couldn't turn the TV off")); });
      }},
      {key: 'saver', label: tr('Screensaver'), icon: 'menu-saver.svg', run: function () { closeProfileMenu(); showSaver(); }},
      {key: 'audio', label: tr('Audio'), icon: 'menu-audio.svg', run: settings},
      {key: 'wifi', label: tr('Wi-Fi'), sub: networkLine(), icon: 'menu-wifi.svg', run: settings}
    ];
  }

  function renderProfileMenu() {
    var box = $('pmenu'), items = profileItems();
    box.innerHTML = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i], tile = el('div', 'pm-tile pm-' + it.key, box);
      var img = el('img', 'pm-icon', tile);
      img.src = 'icons/' + it.icon;
      img.alt = '';
      if (it.key === 'wifi') {
        var text = el('div', 'pm-text', tile);
        el('div', 'pm-name', text, it.label);
        el('div', 'pm-sub', text, it.sub);
      } else {
        el('div', 'pm-name' + (it.label.length > 14 ? ' long' : ''), tile, it.label);   // a long name takes a smaller size
      }
      hover(tile, Z.MENU, i);
    }
  }

  function openProfileMenu() {
    network = null;
    st.menu = 0;
    renderProfileMenu();
    st.zone = Z.MENU;
    updateFocus();
    TV.network(function (n) {
      network = n;
      if (st.zone === Z.MENU) { renderProfileMenu(); updateFocus(); }
    });
  }

  var popTimer = 0;

  function closeProfileMenu() {
    var pill = $('profile');
    setClass(pill, 'pop', true);   // the pill bounces back in as the menu shrinks into it
    clearTimeout(popTimer);
    popTimer = setTimeout(function () { setClass(pill, 'pop', false); }, 600);
    st.zone = Z.PROFILE;
    updateFocus();
  }

  hover($('profile'), Z.PROFILE, 0);

  // MARK: - Toast

  var toastTimer = 0;
  function toast(text) {
    var t = $('toast');
    t.textContent = text;
    setClass(t, 'on', true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { setClass(t, 'on', false); }, 6000);
  }

  // MARK: - Night, clock, screensaver

  var lastNight = null;

  function checkNight() {
    var night = Data.isNight(Date.now());
    setClass(body, 'night', night);
    if (night === lastNight) return;
    lastNight = night;
    document.documentElement.style.background = night ? '#0B0B0D' : '';
    try { localStorage.setItem('fmtv.night', night ? 'true' : 'false'); } catch (e) {}   // for index.html, next start
  }

  /** The remote's 1 key (the number row, or the keypad's) starts the screensaver at once. */
  var KEY_SLEEP = 49, KEY_SLEEP_PAD = 97;
  var KEY_NEXT = 50, KEY_NEXT_PAD = 98;   // the 2 key: the next photo, while the photos screensaver shows
  var SAVER_EVERY = 10 * 60000;           // the screensaver's photo changes every ten minutes
  var saverAt = 0;   // where the video stopped, in seconds: the next screensaver goes on from there
  var saverStep = null, saverPhoto = 0, saverChangedAt = 0;   // the photos' slideshow: the one to change picture, which one, since when
  var saverOn = false, idleAt = Date.now(), saverIndex = 0, saverTimer = 0, SAVER_AFTER = 5 * 60000;

  /** The screensaver's photos: picks with an app on the TV. */
  function saverPhotos() {
    return Data.showcase().filter(function (p) { return p.backdrop && Data.appFor(p.app); });
  }

  /**
   * The photos of the screensaver folder, one at a time as they are (cover, no zoom), crossfading. The photo changes after
   * ten minutes on screen, or with the 2 key; a new screensaver goes on with the photo the last one left, unless that one
   * has had its ten minutes.
   */
  function photoSlideshow(s, names) {
    var layers = [el('div', 'photo', s), el('div', 'photo', s)], front = -1;
    function show() {
      var back = front === 0 ? 1 : 0;
      layers[back].style.backgroundImage = 'url("screensaver/' + encodeURIComponent(names[saverPhoto]) + '")';
      setClass(layers[back], 'on', true);
      if (front >= 0) setClass(layers[front], 'on', false);
      front = back;
    }
    function schedule(wait) {
      clearTimeout(saverTimer);
      saverTimer = setTimeout(function () { saverStep(1); }, wait);
    }
    saverStep = function (step) {
      saverPhoto = (saverPhoto + step + names.length) % names.length;
      saverChangedAt = Date.now();
      show();
      schedule(SAVER_EVERY);
    };
    var shownFor = saverChangedAt ? Date.now() - saverChangedAt : 0;
    if (shownFor >= SAVER_EVERY) { saverStep(1); return; }
    if (!saverChangedAt) saverChangedAt = Date.now();
    show();
    schedule(SAVER_EVERY - shownFor);
  }

  /** The 2 key moves on to the next photo of the screensaver; false when none is showing (the key wakes the screen then). */
  function nextPhoto() {
    if (!saverOn || !saverStep) return false;
    saverStep(1);
    return true;
  }

  /** The screensaver: the folder's photos; else the config's video, looping; else the picks' photos. The clock is the home screen's pill, kept above. */
  function showSaver() {
    if (st.zone === Z.PROFILE || st.zone === Z.MENU) { st.zone = Z.SHELF; updateFocus(); }   // the pill isn't left lit under the photos
    saverOn = true;
    setClass(body, 'saver-on', true);
    var s = $('saver');
    s.innerHTML = '';
    setClass(s, 'on', true);
    if (CONFIG.screensaverPhotos && CONFIG.screensaverPhotos.length) {
      photoSlideshow(s, CONFIG.screensaverPhotos);
      return;
    }
    if (CONFIG.screensaver) {
      var v = el('video', '', s);
      v.muted = true; v.loop = true;
      v.addEventListener('loadedmetadata', function () {
        if (saverAt > 0 && saverAt < v.duration) v.currentTime = saverAt;
        v.play();
      });
      v.src = 'videos/' + CONFIG.screensaver;
      return;
    }
    var photos = saverPhotos();
    var a = el('div', 'photo', s), b = el('div', 'photo', s);
    var front = a;
    function next() {
      if (!saverOn) return;
      var p = photos.length ? photos[saverIndex++ % photos.length] : null;
      var back = front === a ? b : a;
      if (p) {
        back.style.backgroundImage = 'url(' + Data.image(p.backdrop, 'original') + ')';
        back.style.webkitTransform = back.style.transform = 'scale(1.0)';
        setTimeout(function () {
          setClass(back, 'on', true);
          setClass(front, 'on', false);
          back.style.webkitTransform = back.style.transform = 'scale(1.08) translateX(-1.5%)';
          front = back;
        }, 60);
      }
      saverTimer = setTimeout(next, 12000);
    }
    next();
  }

  function hideSaver() {
    saverOn = false;
    saverStep = null;
    clearTimeout(saverTimer);
    setClass(body, 'saver-on', false);
    setClass($('saver'), 'on', false);
    var v = $('saver').querySelector('video');
    if (v) { if (v.readyState > 0) saverAt = v.currentTime; v.pause(); }
  }

  function poke() {
    idleAt = Date.now();
    if (saverOn) { hideSaver(); return true; }
    return false;
  }

  // MARK: - Keys

  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if ((k === KEY_NEXT || k === KEY_NEXT_PAD) && nextPhoto()) { idleAt = Date.now(); e.preventDefault(); return; }
    if (poke()) { e.preventDefault(); return; }   // the first press only wakes the screen
    if (k === TV.keys.left) move(-1, 0);
    else if (k === TV.keys.right) move(1, 0);
    else if (k === TV.keys.up) move(0, -1);
    else if (k === TV.keys.down) move(0, 1);
    else if (k === TV.keys.ok) activate();
    else if (k === KEY_SLEEP || k === KEY_SLEEP_PAD) { if (carrying) drop(); showSaver(); }
    else if (k === KEY_MOVE || k === KEY_MOVE_PAD) { if (carrying) drop(); else pickUp(); }
    else if (k === TV.keys.back || k === 27 || k === 8) back();
    else return;
    e.preventDefault();
  });
  document.addEventListener('mousemove', function () { poke(); });

  // MARK: - Start

  function renderAll() {
    renderBackground();
    renderShelf();
    renderGrid(true);
    renderClock();
    checkNight();
    if (st.zone === Z.SETTINGS) renderSettings();
    updateFocus();
  }

  /** hide_apps in config.properties: left out of the shelf, All Apps and the picks, by id or name (part of it). */
  var HIDE = (CONFIG.hideApps || []).map(function (s) { return s.toLowerCase(); });
  function hidden(app) {
    var id = (app.id || '').toLowerCase(), title = (app.title || '').toLowerCase();
    for (var i = 0; i < HIDE.length; i++) if (id.indexOf(HIDE[i]) >= 0 || title.indexOf(HIDE[i]) >= 0) return true;
    return false;
  }

  function loadApps(done) {
    TV.apps(function (list) {
      apps = list.filter(function (a) { return !hidden(a); });
      Data.setApps(apps);
      pickShelf();
      TV.inputs(function (list2) {
        inputs = list2;
        pickShelf();   // again: the inputs are known now, and the bar may hold some
        if (done) done();
      });
    });
  }

  /** Back to the home screen (the app was opened again): the bar, everything closed. */
  function reset() {
    hideSaver();
    closeSheets();
    gridMode = false;
    gridFirst = 0;
    st.zone = Z.SHELF;
    st.shelf = 0;
    updateFocus();
  }

  Data.onChange(function () {
    renderBackground();
    pickShelf();
    if (shelfSignature() !== shelfSig) renderShelf();
    renderGrid();
    refreshInfo();
    checkNight();
  });

  function reopened() {
    // LG: with handlesRelaunch the app has to come to the front itself, or opening it again while it runs shows nothing.
    if (window.PalmSystem && window.PalmSystem.activate) window.PalmSystem.activate();
    reset();
    loadApps(function () { renderShelf(); renderGrid(); Data.refresh(); });
  }

  window.addEventListener('resize', fit);
  // Nothing here scrolls, yet a page that is hidden by overflow can still be scrolled by the system: Android's WebView
  // brings the focused element into view when coming back from TV Settings, and the whole screen stays shifted.
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if (t && t !== document && (t.scrollTop || t.scrollLeft)) { t.scrollTop = 0; t.scrollLeft = 0; }
    else if (window.pageYOffset || window.pageXOffset) window.scrollTo(0, 0);
  }, true);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  document.addEventListener('webOSRelaunch', reopened);   // LG: opened again while running
  window.addEventListener('appcontrol', reopened);        // Samsung: the same
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hideSaver(); return; }
    idleAt = Date.now();
    loadApps(function () { renderShelf(); renderGrid(); updateFocus(); Data.refresh(); });
  });

  I18N.set(Prefs.language());
  checkNight();   // now, from the last forecast: not after the TV lists its apps, with the day look until then
  // LG's screensaver waits only when ours will show: not under a sheet (ours waits there), and not without photos.
  TV.holdScreenSaver(function () { return !sheetOpen() && saverPhotos().length > 0; });
  fit();
  tickClock();
  loadApps(function () {
    renderAll();
    Data.refresh();
  });
  setInterval(function () {
    checkNight();
    Data.refresh();
    if (!saverOn && !sheetOpen() && Date.now() - idleAt > SAVER_AFTER) showSaver();
  }, 30000);

  // For the browser preview and tests.
  window.TopazeOS = {state: st, move: move, activate: activate, back: back, showSaver: showSaver, hideSaver: hideSaver, toast: toast};
})();

"""What the LG (webos/build.py) and Samsung (tizen/build.py) packages share: the settings and the web app's files.

The settings come from config.properties, the same file as the Android build. --generic leaves it out (the GitHub
release is built that way): no TMDB key, and the TV's time zone picks the city, the currency and the region.
"""
import json
import os
import re
import shutil
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import translate  # noqa: E402  (the catalogues and the keys the web app uses)

GENERIC = {'tmdbKey': '', 'tmdbRegion': '', 'latitude': '', 'longitude': '', 'city': '', 'language': 'auto',
           'currency': '', 'temperature': 'auto', 'theme': 'auto', 'showCrypto': True, 'hideAnimation': False, 'hideApps': [],
           'shelfApps': [], 'background': '', 'backgrounds': [], 'screensaver': '', 'screensaverPhotos': [], 'tiles': []}
PHOTO_TYPES = ('.jpg', '.jpeg', '.png', '.webp')
VIDEO_TYPES = ('.mp4', '.mov')


def backgrounds():
    """The photos in the backgrounds folder (JPG, PNG or WebP), by file name: what Home Settings → Background offers."""
    folder = os.path.join(ROOT, 'backgrounds')
    if not os.path.isdir(folder):
        return []
    return [n for n in sorted(os.listdir(folder)) if n.lower().endswith(PHOTO_TYPES)]


def tile_pictures():
    """The pictures in the icones folder (PNG), {name a tile finds it by: file name}: lower case letters and digits,
    "+" as "plus" and no accents, so Canal+.png is canalplus and Réglage.png is reglage. web/home.js does the same to a title."""
    folder = os.path.join(ROOT, 'icones')
    if not os.path.isdir(folder):
        return {}
    out = {}
    for n in sorted(os.listdir(folder)):
        if n.lower().endswith('.png'):
            plain = unicodedata.normalize('NFKD', n[:-4]).encode('ascii', 'ignore').decode().lower().replace('+', 'plus')
            out[re.sub('[^a-z0-9]', '', plain)] = n
    return out


def screensaver_photos():
    """The photos in the screensaver folder (JPG, PNG or WebP), by file name. They are sent as they are, never resized."""
    folder = os.path.join(ROOT, 'screensaver')
    if not os.path.isdir(folder):
        return []
    return [n for n in sorted(os.listdir(folder), key=str.lower) if n.lower().endswith(PHOTO_TYPES)]


def screensaver(values):
    """The screensaver video's file name in the videos folder (MP4 or MOV): config's screensaver, else the first one, else ''."""
    folder = os.path.join(ROOT, 'videos')
    names = [n for n in sorted(os.listdir(folder)) if n.lower().endswith(VIDEO_TYPES)] if os.path.isdir(folder) else []
    want = values.get('screensaver', '')
    if want and want not in names:
        sys.exit('config.properties: screensaver %s is not in the videos folder' % want)
    return want or (names[0] if names else '')


def config_from_args(args):
    """The settings for these command-line arguments (--generic, --config PATH or config.properties)."""
    if '--generic' in args:
        return dict(GENERIC)
    path = os.path.join(ROOT, 'config.properties')
    if '--config' in args:
        path = os.path.abspath(args[args.index('--config') + 1])
    return read_config(path)


def read_config(path):
    if not os.path.exists(path):
        shutil.copy(os.path.join(ROOT, 'config.example.properties'), path)
        print('Created config.properties: add your TMDB key and your city there (optional), then build again.')
    values = {}
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            values[key.strip()] = value.strip().strip('"')

    def number(key, default):
        v = values.get(key, '') or default
        if not re.match(r'^-?\d+(\.\d+)?$', v):
            sys.exit('config.properties: %s must be a number (got "%s")' % (key, v))
        return v

    photos = screensaver_photos()
    return {
        'tmdbKey': values.get('tmdb_key', ''),
        'tmdbRegion': values.get('tmdb_region', 'US') or 'US',
        'latitude': number('latitude', '40.7128'),
        'longitude': number('longitude', '-74.0060'),
        'city': values.get('city', ''),
        'language': values.get('language', 'auto') or 'auto',
        'currency': values.get('currency', 'USD') or 'USD',
        'temperature': values.get('temperature', 'auto') or 'auto',
        'theme': values.get('theme', 'auto') or 'auto',
        'showCrypto': values.get('show_crypto', 'true').lower() != 'false',
        'hideAnimation': values.get('hide_animation', 'false').lower() == 'true',
        'hideApps': [s.strip() for s in values.get('hide_apps', '').split(',') if s.strip()],
        'shelfApps': [s.strip() for s in values.get('shelf_apps', '').split(',') if s.strip()],
        'background': values.get('background', ''),
        'backgrounds': backgrounds(),
        'screensaver': '' if photos else screensaver(values),   # photos take the place of the video
        'screensaverPhotos': photos,
        'tiles': sorted(tile_pictures()),
    }


def coins():
    """The coins' logos from the Android app's vector drawables, as SVG paths (BTC, ETH, SOL, USDT)."""
    out = []
    for name in ('btc', 'eth', 'sol', 'usdt'):
        with open(os.path.join(ROOT, 'app', 'res', 'drawable', 'coin_%s.xml' % name), encoding='utf-8') as f:
            out.append(re.findall(r'android:pathData="([^"]+)"', f.read()))
    return out


def catalogues():
    """Each language's catalogue (app/assets/i18n), with only the keys the web app uses: {lang: {key: text}}."""
    keys = translate.web_keys()
    return {lang: {k: v for k, v in sorted(translate.load(lang).items()) if k in keys} for lang in translate.languages()}


def files(config, made_by):
    """The web app's files, {path inside the app: bytes}: web/, the settings, the background photos, the catalogues, the app's symbols and font."""
    out = {}
    web = os.path.join(ROOT, 'web')
    for name in sorted(os.listdir(web)):
        if os.path.isdir(os.path.join(web, name)):
            continue
        with open(os.path.join(web, name), 'rb') as f:
            out[name] = f.read()
    for name in config['backgrounds']:
        with open(os.path.join(ROOT, 'backgrounds', name), 'rb') as f:
            out['backgrounds/' + name] = f.read()
    for name in config['screensaverPhotos']:
        with open(os.path.join(ROOT, 'screensaver', name), 'rb') as f:
            out['screensaver/' + name] = f.read()
    if config['screensaver']:
        with open(os.path.join(ROOT, 'videos', config['screensaver']), 'rb') as f:
            out['videos/' + config['screensaver']] = f.read()
    for name, file in tile_pictures().items():
        with open(os.path.join(ROOT, 'icones', file), 'rb') as f:
            out['tiles/' + name + '.png'] = f.read()
    icons = os.path.join(web, 'icons')
    for name in sorted(os.listdir(icons)):
        with open(os.path.join(icons, name), 'rb') as f:
            out['icons/' + name] = f.read()
    out['config.js'] = ('/* Generated by %s. */\nwindow.CONFIG = %s;\n'
                        % (made_by, json.dumps(config, ensure_ascii=False))).encode('utf-8')
    out['coins.js'] = ('window.COINS = %s;\n' % json.dumps(coins())).encode('utf-8')
    out['i18n.js'] = ('/* Generated by %s from app/assets/i18n. */\nwindow.I18N_CATALOGUES = %s;\n'
                      % (made_by, json.dumps(catalogues(), ensure_ascii=False, separators=(',', ':')))).encode('utf-8')
    symbols = os.path.join(ROOT, 'app', 'assets', 'symbols')
    for name in sorted(os.listdir(symbols)):
        if name.endswith('.png') or name.startswith('LICENSE'):
            with open(os.path.join(symbols, name), 'rb') as f:
                out['symbols/' + name] = f.read()
    for name in ('InterVariable.ttf', 'OFL.txt'):
        with open(os.path.join(ROOT, 'app', 'assets', 'fonts', name), 'rb') as f:
            out['fonts/' + name] = f.read()
    return out


def preview(app, out_dir):
    """Leaves the app's files in out_dir, to open index.html in a browser."""
    if os.path.isdir(out_dir):
        shutil.rmtree(out_dir)
    for path, content in app.items():
        target = os.path.join(out_dir, path)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, 'wb') as f:
            f.write(content)

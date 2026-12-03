package io.freemytv;

import android.content.Context;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Bundled TopazeOS pictures (same folders the webOS pack uses): backgrounds/, tiles/, screensaver/.
 */
final class TopazeAssets {
    private TopazeAssets() {}

    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final Map<String, Bitmap> TILES = new HashMap<>();
    private static String builtBg;
    private static Backdrop backdrop;

    /** Wallpaper file names in assets/backgrounds, sorted. */
    static List<String> backgrounds(Context c) {
        return list(c, "backgrounds");
    }

    /** Screensaver photo file names in assets/screensaver, sorted. */
    static List<String> screensaver(Context c) {
        return list(c, "screensaver");
    }

    /**
     * Chosen wallpaper file name: Prefs, else Config.BACKGROUND, else the first bundled one; null when Off
     * ("none") or the folder is empty.
     */
    static String backgroundName(Context c) {
        List<String> all = backgrounds(c);
        if (all.isEmpty()) return null;
        String b = Prefs.background();
        if ("none".equals(b)) return null;
        if (all.contains(b)) return b;
        if (!Config.BACKGROUND.isEmpty() && all.contains(Config.BACKGROUND)) return Config.BACKGROUND;
        return all.get(0);
    }

    static boolean hasBackground(Context c) {
        return backgroundName(c) != null;
    }

    /**
     * Home wallpaper as a Backdrop (own path), or null. Builds off the UI thread; `ready` runs when a new one is ready.
     */
    static synchronized Backdrop backdrop(Context c, Runnable ready) {
        String name = backgroundName(c);
        if (name == null) {
            backdrop = null;
            builtBg = null;
            return null;
        }
        if (name.equals(builtBg) && backdrop != null) return backdrop;
        final String want = name;
        worker.execute(() -> {
            Backdrop b = null;
            try {
                Bitmap src = decode(c, "backgrounds/" + want, 1920, 1080);
                if (src != null) b = Backdrop.make(src, true, true);
            } catch (RuntimeException | OutOfMemoryError e) {
                AppLog.w("topaze background: " + e.getMessage());
            }
            synchronized (TopazeAssets.class) {
                if (b == null) return;
                backdrop = b;
                builtBg = want;
            }
            if (ready != null) main.post(ready);
        });
        return name.equals(builtBg) ? backdrop : null;
    }

    /** Full-face shelf/grid tile for a key (netflix, hdmi1, livetv…), or null. */
    static Bitmap tile(Context c, String key) {
        if (key == null || key.isEmpty()) return null;
        String slug = slug(key);
        synchronized (TILES) {
            if (TILES.containsKey(slug)) return TILES.get(slug);
        }
        Bitmap b = decode(c, "tiles/" + slug + ".png", HomeApps.TILE_W, HomeApps.TILE_H);
        if (b != null && (b.getWidth() != HomeApps.TILE_W || b.getHeight() != HomeApps.TILE_H)) {
            Bitmap scaled = Bitmap.createScaledBitmap(b, HomeApps.TILE_W, HomeApps.TILE_H, true);
            if (scaled != b) b.recycle();
            b = scaled;
        }
        synchronized (TILES) {
            TILES.put(slug, b);
        }
        return b;
    }

    /** Decode a bundled screensaver photo (as-is, for DreamView / Photos). */
    static Bitmap screensaverBitmap(Context c, String name) {
        return decode(c, "screensaver/" + name, Photos.W, Photos.H);
    }

    /** Same slug rule as tools/webapp.py tile_pictures / web pictureName. */
    static String slug(String text) {
        String lower = text.toLowerCase(Locale.ROOT).replace("+", "plus");
        StringBuilder out = new StringBuilder(lower.length());
        for (int i = 0; i < lower.length(); i++) {
            char ch = lower.charAt(i);
            if (ch >= 'a' && ch <= 'z' || ch >= '0' && ch <= '9') out.append(ch);
        }
        return out.toString();
    }

    private static List<String> list(Context c, String folder) {
        try {
            String[] names = c.getAssets().list(folder);
            if (names == null || names.length == 0) return Collections.emptyList();
            List<String> out = new ArrayList<>();
            for (String n : names) {
                String low = n.toLowerCase(Locale.ROOT);
                if (low.endsWith(".jpg") || low.endsWith(".jpeg") || low.endsWith(".png") || low.endsWith(".webp")) {
                    out.add(n);
                }
            }
            Collections.sort(out, String.CASE_INSENSITIVE_ORDER);
            return out;
        } catch (IOException e) {
            return Collections.emptyList();
        }
    }

    private static Bitmap decode(Context c, String path, int maxW, int maxH) {
        AssetManager am = c.getAssets();
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            try (InputStream in = am.open(path)) {
                BitmapFactory.decodeStream(in, null, bounds);
            }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = 1;
            while (bounds.outWidth / (opts.inSampleSize * 2) >= maxW
                    && bounds.outHeight / (opts.inSampleSize * 2) >= maxH) {
                opts.inSampleSize *= 2;
            }
            try (InputStream in = am.open(path)) {
                return BitmapFactory.decodeStream(in, null, opts);
            }
        } catch (IOException e) {
            return null;
        }
    }
}

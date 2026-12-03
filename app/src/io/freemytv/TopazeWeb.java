package io.freemytv;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * The TopazeOS home screen on Android TV: the very same web page as the LG webOS app (web/, assets/index.html),
 * in a WebView. tv.js talks to the TV through {@link Bridge} here, as it talks to Luna on LG: the apps, opening one,
 * the inputs, Settings, the network, standby.
 */
final class TopazeWeb extends FrameLayout {
    private static final String PAGE = "file:///android_asset/index.html";
    /** Where the page asks for an app's icon: answered here, never from the network. */
    private static final String ICON_HOST = "appicon.topaze";

    private final Activity activity;
    private final WebView web;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    TopazeWeb(Activity activity) {
        super(activity);
        this.activity = activity;
        setBackgroundColor(Color.BLACK);
        web = new WebView(activity);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowUniversalAccessFromFileURLs(true);   // the page is a file: it still asks the weather and picks APIs
        s.setUseWideViewPort(false);
        s.setLoadWithOverviewMode(false);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (ICON_HOST.equals(u.getHost())) return icon(u.getLastPathSegment());
                return null;
            }
        });
        web.addJavascriptInterface(new Bridge(), "TopazeAndroid");
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        addView(web, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        web.loadUrl(PAGE);
        web.requestFocus();
    }

    // MARK: - Lifecycle (called by HomeActivity)

    void resume() {
        web.onResume();
        web.requestFocus();
    }

    void pause() {
        web.onPause();
    }

    void destroy() {
        removeView(web);
        web.destroy();
    }

    /** The Home button again: back to the first screen, as when LG opens the app a second time. */
    void reset() {
        js("document.dispatchEvent(new Event('webOSRelaunch'));");
    }

    /** The remote's Back key is not given to the page by WebView: it arrives there as Escape. */
    boolean onKey(KeyEvent event) {
        if (event.getKeyCode() != KeyEvent.KEYCODE_BACK) return false;
        if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
            js("(function(){var e=new KeyboardEvent('keydown',{bubbles:true,cancelable:true});"
                    + "Object.defineProperty(e,'keyCode',{get:function(){return 27;}});document.dispatchEvent(e);})();");
        }
        return true;
    }

    private void js(String code) {
        web.post(() -> web.evaluateJavascript(code, null));
    }

    // MARK: - Icons

    private WebResourceResponse icon(String file) {
        if (file == null) return null;
        String pkg = file.endsWith(".png") ? file.substring(0, file.length() - 4) : file;
        try {
            Drawable d = activity.getPackageManager().getApplicationIcon(pkg);
            int size = 192;
            Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(b);
            d.setBounds(0, 0, size, size);
            d.draw(c);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
            b.recycle();
            return new WebResourceResponse("image/png", null, new ByteArrayInputStream(out.toByteArray()));
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            return null;
        }
    }

    // MARK: - The TV, for tv.js

    /** What tv.js calls (`window.TopazeAndroid`), on the WebView's own thread: results go back as JSON text. */
    private final class Bridge {
        @JavascriptInterface public String apps() {
            List<String[]> list = HomeApps.launchable(activity);
            Collections.sort(list, (a, b) -> a[1].toLowerCase(Locale.ROOT).compareTo(b[1].toLowerCase(Locale.ROOT)));
            JSONArray out = new JSONArray();
            try {
                for (String[] a : list) {
                    out.put(new JSONObject().put("id", a[0]).put("title", a[1])
                            .put("icon", "https://" + ICON_HOST + "/" + a[0] + ".png").put("color", ""));
                }
            } catch (JSONException ignored) {
            }
            return out.toString();
        }

        @JavascriptInterface public String inputs() {
            JSONArray out = new JSONArray();
            try {
                for (HomeApps.Item it : HomeApps.allInputs(activity)) {
                    boolean live = it.kind == HomeApps.LIVE_TV;
                    out.put(new JSONObject().put("id", live ? "live" : it.inputId).put("key", live ? "live" : it.key)
                            .put("label", live ? JSONObject.NULL : it.label).put("symbol", live ? "live_tv" : it.symbol)
                            .put("connected", it.connected));
                }
            } catch (JSONException ignored) {
            }
            return out.toString();
        }

        /** An app (package name), Live TV ("live") or an HDMI input (its input id). */
        @JavascriptInterface public boolean launch(String id) {
            HomeApps.Item item = null;
            for (HomeApps.Item it : HomeApps.allInputs(activity)) {
                if (it.kind == HomeApps.LIVE_TV ? "live".equals(id) : id.equals(it.inputId)) item = it;
            }
            if (item == null) item = HomeApps.app(id, id);
            return open(item);
        }

        @JavascriptInterface public boolean settings() {
            return start(new Intent(Settings.ACTION_SETTINGS));
        }

        @JavascriptInterface public String network() {
            String kind = "none", name = "";
            ConnectivityManager cm = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network active = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities caps = active == null ? null : cm.getNetworkCapabilities(active);
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                kind = "wifi";
                name = ssid();
            } else if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
                kind = "wired";
            } else if (caps != null) {
                kind = "unknown";
            }
            try {
                return new JSONObject().put("kind", kind).put("name", name).toString();
            } catch (JSONException e) {
                return "{\"kind\":\"unknown\",\"name\":\"\"}";
            }
        }

        /** Standby, the way the sleep timer does it. Answers at once; the page only needs to know it was tried. */
        @JavascriptInterface public boolean powerOff() {
            new Thread(() -> {
                try (Adb adb = Adb.connect(activity, 10_000, null)) {
                    adb.shell("input keyevent KEYCODE_SLEEP");
                } catch (IOException e) {
                    AppLog.w("TopazeOS standby: " + e.getMessage());
                }
            }).start();
            return true;
        }
    }

    private String ssid() {
        try {
            WifiManager wm = (WifiManager) activity.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            WifiInfo info = wm == null ? null : wm.getConnectionInfo();
            String s = info == null ? "" : info.getSSID();
            if (s == null || s.contains("unknown ssid")) return "";
            return s.length() > 1 && s.startsWith("\"") && s.endsWith("\"") ? s.substring(1, s.length() - 1) : s;
        } catch (RuntimeException e) {
            return "";
        }
    }

    private boolean start(Intent intent) {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            activity.startActivity(intent);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** HomeApps.open wants the UI thread; the page waits for its answer a moment. */
    private boolean open(HomeApps.Item item) {
        boolean[] ok = new boolean[1];
        CountDownLatch done = new CountDownLatch(1);
        activity.runOnUiThread(() -> {
            View from = web;
            ok[0] = HomeApps.open(activity, item, from, from.getWidth() / 2, from.getHeight() / 2, 1, 1);
            done.countDown();
        });
        try {
            done.await(3, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return ok[0];
    }
}

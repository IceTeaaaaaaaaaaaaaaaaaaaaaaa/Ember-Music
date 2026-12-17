package com.iceteaaaa.embermusic;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Dialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The bridge to YouTube Music. A hidden music.youtube.com WebView (behind the app's own UI) does the
 * playing and the API calls; Ember's engine drives it with exec(). Sign-in happens once in a visible
 * WebView that presents itself as Firefox, which Google accepts.
 */
@CapacitorPlugin(name = "YTBridge")
public class YTBridgePlugin extends Plugin {
    static final String ORIGIN = "https://music.youtube.com";
    static final String FIREFOX_UA = "Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0";
    static final String HIDE_CHROMIUM = "try { delete Object.getPrototypeOf(navigator).userAgentData; } catch (e) {}";
    static final String ALWAYS_VISIBLE =
        "try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });" +
        " Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });" +
        " window.addEventListener('visibilitychange', e => e.stopImmediatePropagation(), true); } catch (e) {}";

    static YTBridgePlugin instance;

    private WebView yt;
    private final Map<String, PluginCall> pending = new ConcurrentHashMap<>();
    private final Handler main = new Handler(Looper.getMainLooper());
    private Dialog signInDialog;
    private PluginCall signInCall;

    @Override
    public void load() {
        instance = this;
    }

    /** Forwarded from the notification and lock screen. */
    void media(String action, Double position) {
        JSObject o = new JSObject();
        o.put("action", action);
        if (position != null) o.put("position", position);
        notifyListeners("media", o);
    }

    private String desktopChromeUA() {
        String def = WebSettings.getDefaultUserAgent(getContext());
        String major = "140";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("Chrome/(\\d+)").matcher(def);
        if (m.find()) major = m.group(1);
        return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Safari/537.36";
    }

    @SuppressLint({ "SetJavaScriptEnabled", "AddJavascriptInterface" })
    private void ensurePlayer() {
        if (yt != null) return;
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        // Reject non-essential cookies on the EU consent wall (the most privacy-preserving choice).
        cm.setCookie("https://www.youtube.com", "SOCS=CAI; Domain=.youtube.com; Path=/; Secure; Max-Age=31536000");
        yt = new WebView(getActivity());
        cm.setAcceptThirdPartyCookies(yt, true);
        WebSettings s = yt.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(desktopChromeUA());
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(yt, ALWAYS_VISIBLE, Collections.singleton(ORIGIN));
        }
        yt.addJavascriptInterface(new Native(), "EmberNative");
        yt.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                JSObject o = new JSObject();
                o.put("url", url);
                notifyListeners("pageLoaded", o);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                // Stay on YouTube Music; never open other sites in the hidden player.
                return !req.getUrl().toString().startsWith(ORIGIN);
            }
        });
        // Behind the app's own WebView: it plays, but is never seen.
        ViewGroup root = getActivity().findViewById(android.R.id.content);
        root.addView(yt, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        yt.loadUrl(ORIGIN + "/");
    }

    @PluginMethod
    public void start(PluginCall call) {
        main.post(() -> {
            ensurePlayer();
            askNotifications();
            call.resolve();
        });
    }

    @PluginMethod
    public void reload(PluginCall call) {
        main.post(() -> {
            ensurePlayer();
            yt.loadUrl(ORIGIN + "/");
            call.resolve();
        });
    }

    @PluginMethod
    public void exec(PluginCall call) {
        String code = call.getString("code", "null");
        String id = UUID.randomUUID().toString();
        pending.put(id, call);
        String js = "(async () => { return (" + code + "); })().then(" +
            "v => EmberNative.done('" + id + "', JSON.stringify(v === undefined ? null : v))," +
            "e => EmberNative.fail('" + id + "', String((e && e.message) || e)))";
        main.post(() -> {
            if (yt == null) {
                PluginCall c = pending.remove(id);
                if (c != null) c.reject("YouTube Music isn't loaded");
                return;
            }
            yt.evaluateJavascript(js, null);
        });
        // A navigation drops pending promises; don't leave the engine waiting forever.
        main.postDelayed(() -> {
            PluginCall c = pending.remove(id);
            if (c != null) c.reject("YouTube Music didn't answer");
        }, 45000);
    }

    private class Native {
        @JavascriptInterface
        public void done(String id, String json) {
            PluginCall c = pending.remove(id);
            if (c == null) return;
            JSObject o = new JSObject();
            o.put("json", json);
            c.resolve(o);
        }

        @JavascriptInterface
        public void fail(String id, String message) {
            PluginCall c = pending.remove(id);
            if (c != null) c.reject(message);
        }
    }

    // ---------- sign-in ----------

    @SuppressLint("SetJavaScriptEnabled")
    @PluginMethod
    public void signIn(PluginCall call) {
        main.post(() -> {
            if (signInDialog != null) {
                call.resolve(result(false));
                return;
            }
            signInCall = call;
            Dialog d = signInDialog = new Dialog(getActivity(), android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            LinearLayout box = new LinearLayout(getActivity());
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(Color.BLACK);
            box.setFitsSystemWindows(true);
            LinearLayout bar = new LinearLayout(getActivity());
            bar.setGravity(Gravity.CENTER_VERTICAL);
            bar.setPadding(24, 12, 24, 12);
            TextView title = new TextView(getActivity());
            title.setText("Sign in to YouTube Music");
            title.setTextColor(Color.WHITE);
            title.setTextSize(16);
            bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            Button cancel = new Button(getActivity());
            cancel.setText("Cancel");
            cancel.setOnClickListener(v -> d.dismiss());
            bar.addView(cancel);
            box.addView(bar);
            WebView w = new WebView(getActivity());
            WebSettings s = w.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setUserAgentString(FIREFOX_UA);
            CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
            // Look like Firefox: no "X-Requested-With: <app>" header and no navigator.userAgentData.
            if (WebViewFeature.isFeatureSupported(WebViewFeature.REQUESTED_WITH_HEADER_ALLOW_LIST)) {
                WebSettingsCompat.setRequestedWithHeaderOriginAllowList(s, Collections.emptySet());
            }
            if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                WebViewCompat.addDocumentStartJavaScript(w, HIDE_CHROMIUM, Collections.singleton("*"));
            }
            w.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                    if (url != null && url.startsWith(ORIGIN)) d.dismiss();
                }
            });
            box.addView(w, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            d.setContentView(box);
            d.setOnDismissListener(x -> {
                signInDialog = null;
                w.destroy();
                CookieManager.getInstance().flush();
                if (yt != null) yt.loadUrl(ORIGIN + "/");
                if (signInCall != null) signInCall.resolve(result(true));
                signInCall = null;
            });
            String next = "https://www.youtube.com/signin?action_handle_signin=true&app=desktop&next=" + android.net.Uri.encode(ORIGIN + "/");
            w.loadUrl("https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=" + android.net.Uri.encode(next));
            d.show();
        });
    }

    private JSObject result(boolean done) {
        JSObject o = new JSObject();
        o.put("done", done);
        return o;
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        main.post(() -> CookieManager.getInstance().removeAllCookies(ok -> {
            CookieManager.getInstance().flush();
            WebStorage.getInstance().deleteAllData();
            if (yt != null) yt.loadUrl(ORIGIN + "/");
            call.resolve();
        }));
    }

    // ---------- notification / lock screen ----------

    private void askNotifications() {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 7);
        }
    }

    @PluginMethod
    public void setMedia(PluginCall call) {
        PlaybackService.Info info = new PlaybackService.Info(
            call.getString("title", ""),
            call.getString("artist", ""),
            call.getString("art", ""),
            Boolean.TRUE.equals(call.getBoolean("playing", false)),
            call.getDouble("position", 0.0),
            call.getDouble("duration", 0.0)
        );
        main.post(() -> {
            PlaybackService.latest = info;
            if (PlaybackService.instance != null) PlaybackService.instance.update(info);
            else if (info.playing) {
                try {
                    ContextCompat.startForegroundService(getContext(), new Intent(getContext(), PlaybackService.class));
                } catch (Exception e) {
                    // Not allowed right now (app in the background); the next update tries again.
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void clearMedia(PluginCall call) {
        main.post(() -> {
            PlaybackService.latest = null;
            getContext().stopService(new Intent(getContext(), PlaybackService.class));
            call.resolve();
        });
    }
}

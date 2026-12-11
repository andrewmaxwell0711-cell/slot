package com.crystalcasino.app;

import android.content.ComponentCallbacks2;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "CrystalCasino";
    // Renderer-death guard (see onRenderProcessGone below). Static so it survives recreate().
    private static final int MAX_RENDERER_RESTARTS = 3;
    private static final long RENDERER_WINDOW_MS = 60_000L;
    private static int rendererRestarts = 0;
    private static long rendererWindowStart = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null) {
            getBridge().addWebViewListener(new WebViewListener() {
                /**
                 * The system kills the WebView renderer process when memory is short (common on 2 GB phones
                 * with the 3D lobby open) or if it crashes. If this returns false the OS also kills the whole
                 * app, which Play counts as a crash. Returning true keeps the app alive; the dead WebView must
                 * not be reused, so rebuild the activity (a new WebView + Capacitor bridge). The player's
                 * session lives on the server and in localStorage, so nothing is lost. A restart budget stops
                 * a crash loop: past it we fall back to the default (system kills the app).
                 */
                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    long now = SystemClock.elapsedRealtime();
                    if (rendererWindowStart == 0L || now - rendererWindowStart > RENDERER_WINDOW_MS) {
                        rendererWindowStart = now;
                        rendererRestarts = 0;
                    }
                    rendererRestarts++;
                    Log.w(TAG, "WebView renderer gone (didCrash=" + detail.didCrash() + ", restart " + rendererRestarts
                            + "/" + MAX_RENDERER_RESTARTS + ")");
                    if (rendererRestarts > MAX_RENDERER_RESTARTS) return false;
                    runOnUiThread(() -> {
                        if (!isFinishing() && !isDestroyed()) recreate();
                    });
                    return true;
                }
            });
        }
    }

    /** Tell the page when the OS is short of memory so the 3D scenes can free GPU memory (js: "cc-low-memory"). */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && getBridge() != null && getBridge().getWebView() != null) {
            final WebView wv = getBridge().getWebView();
            wv.post(() -> wv.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('cc-low-memory',{detail:{level:" + level + "}}))", null));
        }
    }
}

package za.co.hurdlerivals.tv;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.ConsoleMessage;
import android.util.Log;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewAssetLoader;
import android.view.View;
import android.view.KeyEvent;
import java.net.Inet4Address;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.LinkProperties;
import android.net.LinkAddress;
import android.content.Context;
import java.net.NetworkInterface;
import java.util.Collections;

public final class MainActivity extends Activity {
  private WebView web;
  private ControllerServer server;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().getDecorView().setSystemUiVisibility(5894 | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    server = new ControllerServer(8765);
    server.start();
    web = new WebView(this);
    web.setBackgroundColor(0xff061a2d);
    web.getSettings().setJavaScriptEnabled(true);
    web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setAllowFileAccess(true);
    web.getSettings().setMediaPlaybackRequiresUserGesture(false);
    WebView.setWebContentsDebuggingEnabled(true);
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onConsoleMessage(ConsoleMessage message) {
        Log.i("HurdleRivalsWeb", message.messageLevel() + " " + message.sourceId() + ":" + message.lineNumber() + " " + message.message());
        return true;
      }
    });
    final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
      .build();
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return assetLoader.shouldInterceptRequest(request.getUrl());
      }
    });
    web.addJavascriptInterface(new Object() {
      @JavascriptInterface public String getControllerState() {return server.snapshot();}
      @JavascriptInterface public void setRaceInputMode(boolean enabled) {raceInputMode = enabled;}
      @JavascriptInterface public String getControllerUrl() {return "http://" + ip() + ":8765";}
    }, "AndroidBridge");
    setContentView(web);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }
  private String ip() {
    // Prefer the IP of Android's actual active network (Wi-Fi or Ethernet).
    // Enumerating interfaces first can accidentally return Wi-Fi Direct's 192.168.49.1.
    try {
      ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
      Network active = cm.getActiveNetwork();
      if (active != null) {
        LinkProperties links = cm.getLinkProperties(active);
        if (links != null) {
          for (LinkAddress link : links.getLinkAddresses()) {
            java.net.InetAddress addr = link.getAddress();
            if (addr instanceof Inet4Address && !addr.isLoopbackAddress()
                && !addr.isLinkLocalAddress() && !addr.getHostAddress().startsWith("192.168.49.")) {
              Log.i("HurdleRivalsWeb", "Controller active network IP: " + addr.getHostAddress());
              return addr.getHostAddress();
            }
          }
        }
      }
    } catch (Exception e) { Log.w("HurdleRivalsWeb", "Active network lookup failed", e); }
    // Fallback to real LAN interfaces only, never p2p, virtual or VPN addresses.
    try {
      for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
        String name = net.getName().toLowerCase(java.util.Locale.ROOT);
        if (!net.isUp() || net.isLoopback() || net.isVirtual() ||
            name.startsWith("p2p") || name.startsWith("lo") || name.startsWith("tun") ||
            name.startsWith("dummy") || name.startsWith("rmnet")) continue;
        for (java.net.InetAddress addr : Collections.list(net.getInetAddresses())) {
          if (addr instanceof Inet4Address && !addr.isLoopbackAddress()
              && !addr.isLinkLocalAddress() && !addr.getHostAddress().startsWith("192.168.49.")) {
            Log.i("HurdleRivalsWeb", "Controller fallback IP: " + addr.getHostAddress());
            return addr.getHostAddress();
          }
        }
      }
    } catch (Exception e) { Log.w("HurdleRivalsWeb", "LAN lookup failed", e); }
    Log.w("HurdleRivalsWeb", "No reachable LAN address for controller pairing");
    return "TV-IP";
  }
  // The remote's centre/OK button is a boost during active racing.
  // Consume the native DPAD_CENTER click so Android WebView cannot click a focused Menu button.
  private boolean sendRaceBoost(KeyEvent event, boolean down) {
    int key = event.getKeyCode();
    if (key != KeyEvent.KEYCODE_DPAD_CENTER && key != KeyEvent.KEYCODE_ENTER &&
        key != KeyEvent.KEYCODE_NUMPAD_ENTER && key != KeyEvent.KEYCODE_BUTTON_A) return false;
    if (web == null) return false;
    String action = down ? "keydown" : "keyup";
    web.evaluateJavascript(
      "if(window.__HURDLE_RACING__){window.dispatchEvent(new KeyboardEvent('" + action +
      "',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));}", null);
    // Only consume on racing screens; JS flag is updated by React. Keep a cached
    // native flag by reading it asynchronously for the next key event.
    return raceInputMode;
  }
  private volatile boolean raceInputMode = false;
  private void refreshRaceInputMode() {
    if (web == null) return;
    web.evaluateJavascript("String(Boolean(window.__HURDLE_RACING__))",
      result -> raceInputMode = "\"true\"".equals(result));
  }
  @Override public boolean onKeyDown(int keyCode, KeyEvent event) {
    refreshRaceInputMode();
    if (raceInputMode && sendRaceBoost(event, true)) return true;
    return super.onKeyDown(keyCode, event);
  }
  @Override public boolean onKeyUp(int keyCode, KeyEvent event) {
    refreshRaceInputMode();
    if (raceInputMode && sendRaceBoost(event, false)) return true;
    return super.onKeyUp(keyCode, event);
  }
  @Override public void onBackPressed() {web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape',bubbles:true}))", null);}
  @Override protected void onDestroy() {server.shutdown(); web.destroy(); super.onDestroy();}
}

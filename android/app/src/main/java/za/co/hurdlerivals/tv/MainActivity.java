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
import java.net.Inet4Address;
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
      @JavascriptInterface public String getControllerUrl() {return "http://" + ip() + ":8765";}
    }, "AndroidBridge");
    setContentView(web);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }
  private String ip() {
    try {for (NetworkInterface net: Collections.list(NetworkInterface.getNetworkInterfaces()))
      for (java.net.InetAddress addr: Collections.list(net.getInetAddresses()))
        if (!addr.isLoopbackAddress() && addr instanceof Inet4Address && !addr.isLinkLocalAddress()) return addr.getHostAddress();
    } catch(Exception ignored) {}
    return "TV-IP";
  }
  @Override public void onBackPressed() {web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}))", null);}
  @Override protected void onDestroy() {server.shutdown(); web.destroy(); super.onDestroy();}
}

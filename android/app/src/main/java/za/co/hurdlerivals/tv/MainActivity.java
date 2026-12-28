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
  private volatile ControllerServer server;
  private volatile String serverError="";
  private volatile boolean destroyed=false;
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().getDecorView().setSystemUiVisibility(5894 | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    // Start the Spot Rush-style HTTP and WebSocket listeners off the UI thread.
    new Thread(() -> {
      try {
        ControllerServer started = new ControllerServer(path -> getApplicationContext().getAssets().open(path));
        if (destroyed) started.shutdown(); else server=started;
      } catch (Exception error) {
        serverError="Unable to start the local phone controller server.";
        Log.e("HurdleRivalsLAN","Local server initialization failed",error);
      }
    },"hurdle-phone-server").start();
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
      @JavascriptInterface public String getControllerState() {ControllerServer s=server;return s==null?"{}":s.snapshot();}
      @JavascriptInterface public void setRaceInputMode(boolean enabled) {raceInputMode = enabled;}
      @JavascriptInterface public String getControllerUrl() {
        ControllerServer s=server;String ip=ControllerServer.localIp();
        return s!=null&&s.isReady()&&ip!=null?"http://"+ip+":"+s.port()+"/?controller=1":"";
      }
      @JavascriptInterface public String getControllerError() {return serverError;}
      @JavascriptInterface public boolean openControllerLobby(boolean open) {ControllerServer s=server;if(s==null||!s.isReady())return false;s.openLobby(open);return true;}
      @JavascriptInterface public boolean setControllerPhase(String phase) {ControllerServer s=server;return s!=null&&s.setPhase(phase);}
      @JavascriptInterface public void resetControllers() {ControllerServer s=server;if(s!=null)s.resetPlayers();}
      @JavascriptInterface public String drainControllerActions() {ControllerServer s=server;return s==null?"{}":s.drainActions();}
    }, "AndroidBridge");
    setContentView(web);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }
  private volatile boolean raceInputMode=false;
  // Intercept racing DPAD events before WebView can move focus or click a
  // hidden menu. Menu navigation remains native/JS when not racing.
  @Override public boolean dispatchKeyEvent(KeyEvent event) {
    if(raceInputMode&&web!=null){
      String key=null;
      switch(event.getKeyCode()){
        case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: case KeyEvent.KEYCODE_BUTTON_A: key="Enter";break;
        case KeyEvent.KEYCODE_DPAD_LEFT:key="ArrowLeft";break;
        case KeyEvent.KEYCODE_DPAD_RIGHT:key="ArrowRight";break;
        case KeyEvent.KEYCODE_DPAD_UP:key="ArrowUp";break;
        case KeyEvent.KEYCODE_DPAD_DOWN:key="ArrowDown";break;
        case KeyEvent.KEYCODE_PROG_RED: case KeyEvent.KEYCODE_BUTTON_X:key="e";break;
        case KeyEvent.KEYCODE_PROG_GREEN: case KeyEvent.KEYCODE_BUTTON_Y:key="f";break;
      }
      if(key!=null){
        String type=event.getAction()==KeyEvent.ACTION_UP?"keyup":"keydown";
        web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('"+type+"',{key:'"+key+"',code:'"+key+"',repeat:"+(event.getRepeatCount()>0)+",bubbles:true,cancelable:true}));",null);
        return true;
      }
    }
    return super.dispatchKeyEvent(event);
  }
  @Override public void onBackPressed() {web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));window.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape',bubbles:true}))", null);}
  @Override protected void onDestroy() {destroyed=true;ControllerServer s=server;if(s!=null)s.shutdown();web.destroy(); super.onDestroy();}
}


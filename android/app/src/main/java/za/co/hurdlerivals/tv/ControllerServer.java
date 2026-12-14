package za.co.hurdlerivals.tv;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Tiny LAN-only HTTP server for two phone controllers. No external service required. */
public final class ControllerServer extends Thread {
  private final int port;
  private volatile boolean running = true;
  private ServerSocket socket;
  private final ExecutorService pool = Executors.newFixedThreadPool(4);
  private final ConcurrentHashMap<Integer, JSONObject> inputs = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<Integer, Long> timestamps = new ConcurrentHashMap<>();
  ControllerServer(int port) {this.port=port; setDaemon(true);}
  @Override public void run() {
    try (ServerSocket server = new ServerSocket(port)) {
      socket = server;
      while(running) { final Socket client=server.accept(); client.setSoTimeout(2500); pool.submit(() -> handle(client)); }
    } catch(IOException ignored) {}
  }
  synchronized String snapshot() {
    JSONObject state=new JSONObject();
    for(int i=1;i<=2;i++) {
      if(System.currentTimeMillis()-timestamps.getOrDefault(i,0L)>650) continue;
      JSONObject input=inputs.get(i);
      if(input!=null) try {state.put(String.valueOf(i),input);} catch(Exception ignored) {}
    }
    return state.toString();
  }
  private void handle(Socket client) {
    try(Socket c=client) {
      BufferedInputStream in=new BufferedInputStream(c.getInputStream());
      ByteArrayOutputStream headers=new ByteArrayOutputStream();
      int previous=-1,current;
      while(headers.size()<8192 && (current=in.read())!=-1) {
        headers.write(current);
        byte[] b=headers.toByteArray(); int n=b.length;
        if(n>=4 && b[n-4]==13 && b[n-3]==10 && b[n-2]==13 && b[n-1]==10) break;
        previous=current;
      }
      String head=headers.toString("UTF-8");
      String[] lines=head.split("\r?\n");
      if(lines.length==0) return;
      String[] request=lines[0].split(" ");
      if(request.length<2) return;
      String path=request[1];
      String body="";
      if("POST".equals(request[0]) && path.startsWith("/input")) {
        int length=0;
        for(String line:lines) if(line.toLowerCase().startsWith("content-length:")) length=Integer.parseInt(line.split(":",2)[1].trim());
        if(length<0 || length>2048) return;
        byte[] payload=new byte[length]; int read=0;
        while(read<length) {int n=in.read(payload,read,length-read);if(n<0)break;read+=n;}
        try {
          int player=path.contains("player=2")?2:1;
          JSONObject data=new JSONObject(new String(payload,0,read,StandardCharsets.UTF_8));
          JSONObject sanitized=new JSONObject();
          for(String key:new String[]{"left","right","jump","push","surge"}) sanitized.put(key,data.optBoolean(key,false));
          String name=data.optString("name","").trim();
          if(name.length()>20) name=name.substring(0,20);
          sanitized.put("name",name.replaceAll("[\\\\p{Cntrl}]",""));
          inputs.put(player,sanitized);timestamps.put(player,System.currentTimeMillis());
        } catch(Exception ignored) {}
        body="OK";
      } else if(path.startsWith("/controller.js")) {
        body=ControllerPage.SCRIPT;
      } else if(path.startsWith("/")) {
        body=ControllerPage.HTML;
      }
      byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
      String type=path.startsWith("/controller.js")?"application/javascript":path.startsWith("/input")?"text/plain":"text/html";
      OutputStream out=c.getOutputStream();
      out.write(("HTTP/1.1 200 OK\r\nContent-Type: "+type+"; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-store\r\nContent-Length: "+bytes.length+"\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
      out.write(bytes);out.flush();
    } catch(Exception ignored) {}
  }
  void shutdown() {running=false; try{if(socket!=null)socket.close();}catch(IOException ignored){}pool.shutdownNow();}
}

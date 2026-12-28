package za.co.hurdlerivals.tv;

import fi.iki.elonen.NanoHTTPD;
import org.java_websocket.WebSocket;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Spot Rush/Mzansi Trivia LAN pattern: embedded NanoHTTPD page, separate
 * direct WebSocket listener, automatic player slots, no cloud/room code.
 * TV reads the same authoritative native session through its Java bridge.
 */
public final class ControllerServer extends NanoHTTPD {
    public interface AssetSource {InputStream open(String path) throws IOException;}
    private final AssetSource assets;
    private final int listenPort, wsPort;
    private final WebSocketServer websocketServer;
    private volatile boolean ready=false, closed=false;
    private boolean lobbyOpen=false;
    private String phase="lobby";
    private static final Set<String> ACTIONS=new HashSet<>(Arrays.asList("left","right","jump","roll","push","throw","boost"));
    private final Player[] players=new Player[2];
    private static final class Player {
        String token,name;
        WebSocket socket;
        long lastSeen;
        final ArrayDeque<String> inputs=new ArrayDeque<>();
        Player(String token,String name,WebSocket socket){this.token=token;this.name=name;this.socket=socket;this.lastSeen=System.currentTimeMillis();}
        boolean connected(){return socket!=null&&socket.isOpen()&&System.currentTimeMillis()-lastSeen<5500;}
    }
    private static int availablePort() throws IOException {try(ServerSocket s=new ServerSocket(0)){return s.getLocalPort();}}
    public ControllerServer(AssetSource assets) throws IOException {this(assets,availablePort());}
    private ControllerServer(AssetSource assets,int port) throws IOException {
        super(port);
        listenPort=port;int chosen;do{chosen=availablePort();}while(chosen==port);wsPort=chosen;this.assets=assets;
        // As in Spot Rush, refuse to advertise a QR before assets/listeners exist.
        for(String path:new String[]{"controllers/index.html","controllers/controller.js"}) {
            try(InputStream test=assets.open(path)){if(test.read()<0)throw new IOException("Empty controller asset: "+path);}
        }
        websocketServer=new WebSocketServer(new InetSocketAddress("0.0.0.0",wsPort)){
            @Override public void onOpen(WebSocket conn,ClientHandshake handshake){}
            @Override public void onMessage(WebSocket conn,String message){receive(conn,message);}
            @Override public void onClose(WebSocket conn,int code,String reason,boolean remote){disconnect(conn);}
            @Override public void onError(WebSocket conn,Exception error){log("WebSocket error",error);}
            @Override public void onStart(){ready=true;log("WebSocket ready on "+wsPort);}
        };
        try{
            start(NanoHTTPD.SOCKET_READ_TIMEOUT,false);
            websocketServer.setConnectionLostTimeout(10);
            websocketServer.start();
            long deadline=System.currentTimeMillis()+5000;
            while(!ready&&System.currentTimeMillis()<deadline){try{Thread.sleep(50);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("Start interrupted",e);}}
            if(!ready)throw new IOException("WebSocket listener failed to start");
            log("Local controller HTTP "+listenPort+" WS "+wsPort);
        }catch(Exception e){shutdown();throw new IOException("Cannot start phone server",e);}
    }
    private static void log(String message,Throwable... errors){System.out.println("HurdleRivalsLAN: "+message);for(Throwable e:errors)e.printStackTrace();}
    public int port(){return listenPort;}
    public int websocketPort(){return wsPort;}
    public boolean isReady(){return ready&&!closed;}
    // Match Spot Rush's LAN selection and interface filtering.
    public static String localIp(){
        try{
            List<NetworkInterface> interfaces=Collections.list(NetworkInterface.getNetworkInterfaces());
            interfaces.sort(Comparator.comparingInt(i->i.getName().equals("wlan0")?0:i.getName().equals("eth0")?1:2));
            for(NetworkInterface iface:interfaces){
                String name=iface.getName().toLowerCase(Locale.ROOT);
                if(!iface.isUp()||iface.isLoopback()||name.startsWith("p2p")||name.startsWith("ap")||name.startsWith("tun")||name.startsWith("tap")||name.startsWith("veth")||name.startsWith("docker"))continue;
                for(InetAddress address:Collections.list(iface.getInetAddresses())){
                    if(address instanceof Inet4Address&&address.isSiteLocalAddress()&&!address.isLoopbackAddress()&&!address.getHostAddress().startsWith("192.168.49."))return address.getHostAddress();
                }
            }
        }catch(Exception e){log("LAN address unavailable",e);}
        return null;
    }
    @Override public Response serve(IHTTPSession session){
        String path=session.getUri();
        if(path.equals("/health"))return response(Response.Status.OK,"application/json","{\"ok\":"+isReady()+",\"websocket\":"+isReady()+",\"wsPort\":"+wsPort+"}");
        if(path.equals("/")||path.equals("/index.html")){
            try(InputStream in=assets.open("controllers/index.html")){
                ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
                String html=new String(out.toByteArray(),StandardCharsets.UTF_8).replace("</head>","<script>window.__HURDLE_WS_PORT__="+wsPort+";</script></head>");
                return response(Response.Status.OK,"text/html; charset=utf-8",html);
            }catch(IOException e){log("Phone page missing",e);}
        }
        if(path.equals("/controller.js")){
            try{Response res=newChunkedResponse(Response.Status.OK,"application/javascript; charset=utf-8",assets.open("controllers/controller.js"));res.addHeader("Cache-Control","no-store");return res;}catch(IOException e){log("Script missing",e);}
        }
        return response(Response.Status.NOT_FOUND,"text/plain","Not found");
    }
    private Response response(Response.Status status,String mime,String body){Response res=newFixedLengthResponse(status,mime,body);res.addHeader("Cache-Control","no-store");return res;}
    private void send(WebSocket conn,JSONObject msg){try{if(conn!=null&&conn.isOpen())conn.send(msg.toString());}catch(Exception e){log("Send failed",e);}}
    private void error(WebSocket conn,String message){try{send(conn,new JSONObject().put("type","error").put("message",message));}catch(Exception ignored){}}
    private int index(WebSocket conn){for(int i=0;i<2;i++)if(players[i]!=null&&players[i].socket==conn)return i;return -1;}
    private boolean bothConnected(){return players[0]!=null&&players[0].connected()&&players[1]!=null&&players[1].connected();}
    private JSONObject state() throws Exception{
        JSONArray list=new JSONArray();
        for(Player p:players)list.put(p==null?JSONObject.NULL:new JSONObject().put("name",p.name).put("connected",p.connected()));
        return new JSONObject().put("type","state").put("phase",phase).put("players",list).put("ready",isReady()).put("open",lobbyOpen);
    }
    private void broadcast(){try{JSONObject s=state();for(Player p:players)if(p!=null)send(p.socket,s);}catch(Exception e){log("Broadcast",e);}}
    public synchronized String snapshot(){try{return state().toString();}catch(Exception e){return "{}";}}
    public synchronized void openLobby(boolean open){
        if(lobbyOpen==open)return;
        lobbyOpen=open;
        if(!open){resetPlayers();phase="lobby";}
        else {phase="lobby";broadcast();}
    }
    public synchronized void resetPlayers(){
        for(int i=0;i<2;i++){Player p=players[i];players[i]=null;if(p!=null){error(p.socket,"TV reset the lobby. Join again.");if(p.socket!=null)p.socket.close();}}
        phase="lobby";broadcast();
    }
    public synchronized boolean setPhase(String next){
        if(!Arrays.asList("lobby","playing","paused","finished").contains(next))return false;
        if(next.equals("playing")&&(!lobbyOpen||!bothConnected()))return false;
        if(!phase.equals(next)){phase=next;for(Player p:players)if(p!=null)p.inputs.clear();broadcast();}
        return true;
    }
    public synchronized String drainActions(){
        JSONObject out=new JSONObject();
        try{for(int i=0;i<2;i++){Player p=players[i];JSONArray a=new JSONArray();if(p!=null){if(phase.equals("playing")&&p.connected())while(!p.inputs.isEmpty())a.put(p.inputs.removeFirst());else p.inputs.clear();}out.put(String.valueOf(i+1),a);}}catch(Exception ignored){}
        return out.toString();
    }
    private synchronized void disconnect(WebSocket conn){
        int i=index(conn);if(i<0)return;
        Player p=players[i];p.socket=null;p.inputs.clear();
        if(phase.equals("playing")){phase="paused";for(Player other:players)if(other!=null)other.inputs.clear();}
        broadcast();
    }
    private synchronized void receive(WebSocket conn,String message){
        if(message.length()>2048)return;
        try{
            JSONObject msg=new JSONObject(message);String type=msg.optString("type");
            if(type.equals("join")){
                if(!lobbyOpen){error(conn,"Open Multiplayer on the TV first.");return;}
                String token=msg.optString("token");if(!token.matches("[0-9a-f]{32}")){error(conn,"Reload this controller page and try again.");return;}
                String name=msg.optString("name").trim();if(name.length()>20)name=name.substring(0,20);
                int index=-1;
                for(int i=0;i<2;i++)if(players[i]!=null&&players[i].token.equals(token)){index=i;break;}
                if(index<0)for(int i=0;i<2;i++)if(players[i]==null||(!players[i].connected()&&phase.equals("lobby"))){index=i;break;}
                if(index<0){error(conn,"Both player slots are occupied. Reconnect your original phone or reset the TV lobby.");return;}
                Player old=players[index];
                players[index]=new Player(token,name.isEmpty()?"PLAYER "+(index+1):name,conn);
                if(old!=null&&old.socket!=null&&old.socket!=conn)old.socket.close();
                send(conn,new JSONObject().put("type","joined").put("slot",index).put("name",players[index].name));broadcast();return;
            }
            int i=index(conn);if(i<0)return;
            Player p=players[i];p.lastSeen=System.currentTimeMillis();
            if(type.equals("ping")){send(conn,state());return;}
            if(type.equals("action")&&phase.equals("playing")&&p.connected()&&bothConnected()){
                String action=msg.optString("action");if(ACTIONS.contains(action)&&p.inputs.size()<24)p.inputs.addLast(action);
            }
        }catch(Exception e){log("Bad controller message",e);}
    }
    public void shutdown(){closed=true;ready=false;stop();try{websocketServer.stop(1000);}catch(Exception ignored){}}
}

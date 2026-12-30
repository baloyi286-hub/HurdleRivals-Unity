package za.co.hurdlerivals.tv;

import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONObject;
import org.junit.Test;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import static org.junit.Assert.*;

public class ControllerServerTest {
    private static class Phone extends WebSocketClient {
        final BlockingQueue<JSONObject> messages=new LinkedBlockingQueue<>();
        Phone(int port)throws Exception{super(new URI("ws://127.0.0.1:"+port+"/"));}
        @Override public void onOpen(ServerHandshake h){}
        @Override public void onMessage(String text){try{messages.add(new JSONObject(text));}catch(Exception ignored){}}
        @Override public void onClose(int code,String reason,boolean remote){}
        @Override public void onError(Exception e){}
        JSONObject waitFor(String type)throws Exception{
            long timeout=System.nanoTime()+TimeUnit.SECONDS.toNanos(5);
            while(System.nanoTime()<timeout){JSONObject m=messages.poll(100,TimeUnit.MILLISECONDS);if(m!=null&&type.equals(m.optString("type")))return m;}
            throw new AssertionError("Missing "+type);
        }
        void join(String name,String token)throws Exception{send(new JSONObject().put("type","join").put("name",name).put("token",token).toString());}
        void action(String a)throws Exception{send(new JSONObject().put("type","action").put("action",a).toString());}
    }
    private static final String TOKEN1="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", TOKEN2="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    private static String get(String url)throws Exception{HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();c.setConnectTimeout(3000);c.setReadTimeout(3000);assertEquals(200,c.getResponseCode());try(InputStream in=c.getInputStream()){ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);return out.toString("UTF-8");}finally{c.disconnect();}}
    private static void until(java.util.function.BooleanSupplier test)throws Exception{long t=System.nanoTime()+TimeUnit.SECONDS.toNanos(4);while(System.nanoTime()<t){if(test.getAsBoolean())return;Thread.sleep(25);}throw new AssertionError("State not reached");}
    @Test public void twoPhonesJoinAndControlIndependentRunners()throws Exception{
        // Exercise the actual HTTP and WebSocket server with two real clients.
        ControllerServer s=new ControllerServer(path->new ByteArrayInputStream((path.endsWith(".html")?"<html><head></head><body>Controller</body></html>":"console.log('controller');").getBytes(StandardCharsets.UTF_8)));
        Phone a=null,b=null,c=null;
        try{
            assertTrue(s.isReady());assertNotEquals(s.port(),s.websocketPort());
            String url="http://127.0.0.1:"+s.port();
            assertTrue(get(url+"/?controller=1").contains("__HURDLE_WS_PORT__="+s.websocketPort()));
            assertTrue(get(url+"/health").contains("\"websocket\":true"));
            assertTrue(get(url+"/controller.js").contains("controller"));
            s.openLobby(true);assertFalse(s.setPhase("playing"));
            a=new Phone(s.websocketPort());b=new Phone(s.websocketPort());
            assertTrue(a.connectBlocking(5,TimeUnit.SECONDS));assertTrue(b.connectBlocking(5,TimeUnit.SECONDS));
            a.join("Grant",TOKEN1);assertEquals(0,a.waitFor("joined").getInt("slot"));
            b.join("Friend",TOKEN2);assertEquals(1,b.waitFor("joined").getInt("slot"));
            JSONObject state=new JSONObject(s.snapshot());assertEquals("Grant",state.getJSONArray("players").getJSONObject(0).getString("name"));
            assertEquals("Friend",state.getJSONArray("players").getJSONObject(1).getString("name"));
            assertTrue(s.setPhase("playing"));a.action("jump");b.action("roll");a.action("left");b.action("boost");
            Thread.sleep(200);JSONObject inputs=new JSONObject(s.drainActions());assertEquals("jump",inputs.getJSONArray("1").getString(0));assertEquals("left",inputs.getJSONArray("1").getString(1));assertEquals("roll",inputs.getJSONArray("2").getString(0));assertEquals("boost",inputs.getJSONArray("2").getString(1));
            assertEquals(0,new JSONObject(s.drainActions()).getJSONArray("1").length());
            b.closeBlocking();until(()->s.snapshot().contains("\"phase\":\"paused\""));assertFalse(s.setPhase("playing"));
            c=new Phone(s.websocketPort());assertTrue(c.connectBlocking(5,TimeUnit.SECONDS));c.join("Friend",TOKEN2);assertEquals(1,c.waitFor("joined").getInt("slot"));assertTrue(s.setPhase("playing"));
            c.action("throw");Thread.sleep(150);assertEquals("throw",new JSONObject(s.drainActions()).getJSONArray("2").getString(0));
            s.setPhase("finished");c.action("jump");Thread.sleep(100);assertEquals(0,new JSONObject(s.drainActions()).getJSONArray("2").length());
        }finally{if(a!=null)a.close();if(b!=null)b.close();if(c!=null)c.close();s.shutdown();}
    }
    @Test public void eightPhonesAndFrozenRoster()throws Exception{
        ControllerServer s=new ControllerServer(path->new ByteArrayInputStream((path.endsWith(".html")?"<html><head></head><body>Controller</body></html>":"controller").getBytes(StandardCharsets.UTF_8)));
        Phone[] phones=new Phone[9]; Phone resumed=null;
        try{
            s.openLobby(true);
            for(int i=0;i<8;i++){
                phones[i]=new Phone(s.websocketPort());
                assertTrue(phones[i].connectBlocking(5,TimeUnit.SECONDS));
                phones[i].join("Player "+(i+1),String.format("%032x",i+1));
                assertEquals(i,phones[i].waitFor("joined").getInt("slot"));
            }
            JSONObject room=new JSONObject(s.snapshot());assertEquals(8,room.getJSONArray("players").length());
            java.util.Set<String> athletes=new java.util.HashSet<>();
            for(int i=0;i<8;i++)athletes.add(room.getJSONArray("players").getJSONObject(i).getString("athlete"));
            assertEquals(8,athletes.size());
            phones[8]=new Phone(s.websocketPort());assertTrue(phones[8].connectBlocking(5,TimeUnit.SECONDS));
            phones[8].join("Extra",String.format("%032x",99));assertTrue(phones[8].waitFor("error").getString("message").contains("8"));
            assertTrue(s.setPhase("playing"));assertEquals(8,new JSONObject(s.snapshot()).getJSONArray("activeSlots").length());
            for(int i=0;i<8;i++)phones[i].action(i%2==0?"jump":"roll");
            Thread.sleep(250);
            JSONObject actions=new JSONObject(s.drainActions());
            for(int i=0;i<8;i++)assertEquals(i%2==0?"jump":"roll",actions.getJSONArray(String.valueOf(i+1)).getString(0));
            phones[7].closeBlocking();until(()->s.snapshot().contains("\"phase\":\"paused\""));assertFalse(s.setPhase("playing"));
            resumed=new Phone(s.websocketPort());assertTrue(resumed.connectBlocking(5,TimeUnit.SECONDS));resumed.join("Player 8",String.format("%032x",8));assertEquals(7,resumed.waitFor("joined").getInt("slot"));
            assertTrue(s.setPhase("playing"));resumed.action("boost");Thread.sleep(100);assertEquals("boost",new JSONObject(s.drainActions()).getJSONArray("8").getString(0));
            assertTrue(s.setPhase("finished"));assertTrue(s.setPhase("lobby"));
            for(int i=1;i<7;i++)phones[i].closeBlocking();
            until(()->{try{return !new JSONObject(s.snapshot()).getJSONArray("players").getJSONObject(6).getBoolean("connected");}catch(Exception e){return true;}});
            assertTrue(s.setPhase("playing"));org.json.JSONArray active=new JSONObject(s.snapshot()).getJSONArray("activeSlots");assertEquals(2,active.length());assertEquals(0,active.getInt(0));assertEquals(7,active.getInt(1));
        }finally{for(Phone phone:phones)if(phone!=null)phone.close();if(resumed!=null)resumed.close();s.shutdown();}
    }
}

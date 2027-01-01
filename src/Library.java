package com.bennybucketsdoo.dooramp95;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AtomicFile;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Library {
    static final int MAX = 24*1024*1024;
    static final String OWNER = "bennybucketsdoo/dooramp-95";
    static final String API="https://api.github.com/repos/"+OWNER;
    static final String RAW="https://raw.githubusercontent.com/"+OWNER+"/";
    static final String RELEASES="https://github.com/"+OWNER+"-launcher/releases/tag/android-v";
    static final String GAME="Play/Dooramp 95.html", OTHER="Release/Dooramp 95.html";
    static final String STABLE="v2.0.0";
    final Context ctx;
    final SharedPreferences prefs;
    private final Map<String,JSONObject> builds=new ConcurrentHashMap<>();
    private final File dir;
    Library(Context context) throws Exception {
        ctx=context.getApplicationContext();
        prefs=ctx.getSharedPreferences("options",Context.MODE_PRIVATE);
        dir=new File(ctx.getFilesDir(),"games");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Internal storage unavailable");
        JSONArray base=new JSONObject(assetText("catalog.json")).getJSONArray("versions");
        for(int i=0;i<base.length();i++){
            JSONObject b=base.getJSONObject(i);
            builds.put(b.getString("id"),b);
        }
        try{
            JSONArray cache=new JSONArray(prefs.getString("newTags","[]"));
            for(int i=0;i<cache.length();i++){
                JSONObject b=cache.getJSONObject(i);
                if(validTag(b.optString("id"))&&b.optString("sha256").matches("[0-9a-f]{64}")&&
                   !b.optBoolean("embedded"))builds.putIfAbsent(b.getString("id"),b);
            }
        }catch(JSONException ignored){}
    }
    static byte[] read(InputStream source,int max) throws IOException{
        try(InputStream in=source; ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
            byte[] data=new byte[32768];
            int n;
            while((n=in.read(data))!=-1){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                if(bytes.size()+n>max)throw new IOException("File too large");
                bytes.write(data,0,n);
            }
            return bytes.toByteArray();
        }
    }
    String assetText(String path)throws IOException{return new String(read(ctx.getAssets().open(path),MAX),UTF_8);}
    static String digest(byte[] bytes,String algorithm,boolean blob)throws Exception{
        MessageDigest hash=MessageDigest.getInstance(algorithm);
        if(blob)hash.update(("blob "+bytes.length+"\0").getBytes(UTF_8));
        StringBuilder text=new StringBuilder();
        for(byte x:hash.digest(bytes))text.append(Integer.toHexString(256+(x&255)).substring(1));
        return text.toString();
    }
    private static byte[] download(String url,int limit)throws Exception{
        if(!url.startsWith(API+"/")&&!url.startsWith(API+"-launcher/")&&!url.startsWith(RAW))throw new IOException("Unexpected source");
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","Dooramp95-Android");
        c.setConnectTimeout(12000);
        c.setReadTimeout(24000);
        try{
            if(c.getResponseCode()!=200)throw new IOException("GitHub HTTP "+c.getResponseCode());
            return read(c.getInputStream(),limit);
        }finally{c.disconnect();}
    }
    static String api(String url)throws Exception{return new String(download(url,4*1024*1024),UTF_8);}
    static boolean validTag(String tag){
        return tag.matches("(v[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}(-[a-zA-Z0-9][a-zA-Z0-9.-]{0,42})?|playtest-[0-9]{1,6})");
    }
    static int compare(String a,String b){
        String[] x=a.split("\\."),y=b.split("\\.");
        for(int i=0;i<3;i++){int d=Integer.parseInt(x[i])-Integer.parseInt(y[i]);if(d!=0)return d;}
        return 0;
    }
    String apkUpdate(String current)throws Exception{
        String latest=current;
        JSONArray releases=new JSONArray(api(API+"-launcher/releases?per_page=50"));
        for(int i=0;i<releases.length();i++){
            JSONObject r=releases.getJSONObject(i);
            String tag=r.getString("tag_name");
            if(r.optBoolean("draft")||r.optBoolean("prerelease")||!tag.matches("android-v[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}"))continue;
            for(int j=0;j<r.getJSONArray("assets").length();j++){
                String asset=r.getJSONArray("assets").getJSONObject(j).getString("name");
                if(asset.endsWith(".apk")&&compare(tag.substring(9),latest)>0)latest=tag.substring(9);
            }
        }
        return latest.equals(current)?"":latest;
    }
    JSONObject get(String id){return builds.get(id);}
    JSONObject find(String hash){
        for(JSONObject build:builds.values())if(build.optString("sha256").equals(hash))return build;
        return null;
    }
    private File file(JSONObject b){return new File(dir,b.optString("sha256")+".html");}
    boolean installed(JSONObject b){
        return b!=null&&!prefs.getBoolean("removed-"+b.optString("id"),false)&&
           (b.optBoolean("embedded")||file(b).isFile()&&file(b).length()==b.optInt("size"));
    }
    JSONArray list()throws JSONException{
        JSONArray entries=new JSONArray();
        for(JSONObject b:builds.values()){
            JSONObject info=new JSONObject();
            for(String k:new String[]{"id","channel","date","size","changelog"})info.put(k,b.get(k));
            info.put("installed",installed(b));
            info.put("cover","/cover/"+b.getString("sha256"));
            entries.put(info);
        }
        return entries;
    }
    byte[] game(JSONObject b)throws Exception{
        if(b==null)throw new IOException();
        byte[] data=read(b.optBoolean("embedded")?ctx.getAssets().open("games/"+b.getString("id")+".html"):new FileInputStream(file(b)),MAX);
        if(!digest(data,"SHA-256",false).equals(b.getString("sha256")))throw new IOException("Damaged game");
        return data;
    }
    byte[] cover(JSONObject b)throws Exception{
        String s=new String(game(b),UTF_8);
        int marker=s.indexOf("id=\"cover\"");
        if(marker<0)marker=s.indexOf("id='cover'");
        int start=marker<0?0:Math.max(0,s.lastIndexOf("<img",marker));
        Matcher m=Pattern.compile("data:image/(?:png|jpeg|webp);base64,",Pattern.CASE_INSENSITIVE).matcher(s);
        if(!m.find(start))throw new IOException();
        int pos=m.end(),end=pos;
        while(end<s.length()&&s.charAt(end)!='"'&&s.charAt(end)!='\'')end++;
        if(end-pos>14*1024*1024)throw new IOException();
        return Base64.decode(s.substring(pos,end),Base64.DEFAULT);
    }
    private static byte[] fetchGame(String commit,String path,int size)throws Exception{
        if(!commit.matches("[a-f0-9]{40}")||!(path.equals(GAME)||path.equals(OTHER))||size<1||size>MAX)throw new IOException("Invalid game tag");
        byte[] body=download(RAW+commit+"/"+path.replace(" ","%20"),size);
        if(body.length!=size)throw new IOException("Incomplete game");
        return body;
    }
    private void cache(JSONObject b,byte[] data)throws Exception{
        if(!digest(data,"SHA-256",false).equals(b.getString("sha256")))throw new IOException("Game checksum mismatch");
        AtomicFile local=new AtomicFile(file(b));
        FileOutputStream out=local.startWrite();
        try{out.write(data);local.finishWrite(out);}catch(Exception e){local.failWrite(out);throw e;}
    }
    void install(JSONObject b)throws Exception{
        if(!b.optBoolean("embedded"))cache(b,fetchGame(b.getString("commit"),b.getString("path"),b.getInt("size")));
        prefs.edit().remove("removed-"+b.getString("id")).apply();
    }
    void remove(JSONObject b)throws Exception{
        if(!b.optBoolean("embedded")&&file(b).exists()&&!file(b).delete())throw new IOException();
        prefs.edit().putBoolean("removed-"+b.getString("id"),true).apply();
    }
    private JSONObject fetchRelease(String id,String commit)throws Exception{
        JSONObject meta=new JSONObject(api(API+"/git/commits/"+commit));
        String tree=meta.getJSONObject("tree").getString("sha");
        if(!meta.getString("sha").equals(commit)||!tree.matches("[0-9a-f]{40}"))throw new IOException();
        JSONObject index=new JSONObject(api(API+"/git/trees/"+tree+"?recursive=1"));
        if(index.optBoolean("truncated")||!tree.equals(index.getString("sha")))throw new IOException();
        JSONArray files=index.getJSONArray("tree");
        JSONObject html=null;
        boolean log=false;
        for(int i=0;i<files.length();i++){
            JSONObject f=files.getJSONObject(i);
            if(!"blob".equals(f.optString("type"))||!f.optString("mode").matches("100(644|755)"))continue;
            String p=f.getString("path");
            if(GAME.equals(p)||OTHER.equals(p)&&html==null)html=f;
            if("docs/Update log.txt".equals(p))log=true;
        }
        if(html==null)return null;
        byte[] bytes=fetchGame(commit,html.getString("path"),html.getInt("size"));
        if(!digest(bytes,"SHA-1",true).equals(html.getString("sha")))throw new IOException("Tag verification failed");
        String page=new String(bytes,UTF_8);
        if(!page.contains("<canvas")||!page.contains("<script")||!page.contains("</html>"))throw new IOException("Not a standalone game");
        String notes="New Dooramp game";
        if(log)try{notes=new String(download(RAW+commit+"/docs/Update%20log.txt",1024*1024),UTF_8);}catch(IOException ignored){}
        JSONObject b=new JSONObject().put("id",id).put("commit",commit).put("path",html.getString("path"))
            .put("size",bytes.length).put("sha256",digest(bytes,"SHA-256",false))
            .put("channel",id.contains("-beta")?"beta":id.contains("-alpha")?"alpha":id.contains("-")?"experimental":"stable")
            .put("date",meta.getJSONObject("committer").getString("date").substring(0,10))
            .put("changelog",notes.substring(0,Math.min(16384,notes.length()))).put("embedded",false);
        cache(b,bytes);
        return b;
    }
    String sync()throws Exception{
        int added=0,failed=0;
        JSONArray remembered=new JSONArray(prefs.getString("newTags","[]"));
        pages:
        for(int page=1;page<=15;page++){
            JSONArray tags=new JSONArray(api(API+"/tags?per_page=100&page="+page));
            for(int i=0;i<tags.length();i++){
                JSONObject tag=tags.getJSONObject(i);
                String id=tag.getString("name"),commit=tag.getJSONObject("commit").getString("sha");
                if(!validTag(id)||get(id)!=null||!commit.matches("[0-9a-f]{40}"))continue;
                JSONObject release;
                try{
                    release=fetchRelease(id,commit);
                }catch(Exception e){
                    if(Thread.currentThread().isInterrupted())throw e;
                    // One incomplete release must not block the next valid tag.
                    if(++failed>=3)break pages;
                    continue;
                }
                if(release==null)continue;
                builds.put(id,release);
                remembered.put(release);
                prefs.edit().putString("newTags",remembered.toString()).apply();
                added++;
                if(added>=12)break pages;
            }
            if(tags.length()<100)break;
        }
        String result=added==0?"":added+" new game build"+(added==1?"":"s")+" installed. ";
        if(failed>0)return result+"Some games could not download. Check again later.";
        return added==0?"Game library is up to date.":result.trim();
    }
}

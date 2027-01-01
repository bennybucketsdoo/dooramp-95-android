package com.bennybucketsdoo.dooramp95;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

public final class Main extends Activity {
    static final String HOST="https://launcher.dooramp.invalid/";
    static final int NAVY=Color.rgb(3,11,32);
    final Handler clock=new Handler(Looper.getMainLooper());
    final ExecutorService tasks=Executors.newFixedThreadPool(2);
    FrameLayout frame;
    WebView home,game;
    View custom;
    WebChromeClient.CustomViewCallback hideCustom;
    Library lib;
    SharedPreferences p;
    volatile String snapshot="{}";
    String version,status="Ready offline",update="",downloading="",playing="";
    boolean checking,opening,leaving,paused,closingDialog;
    SelfUpdate candidate;
    Intent approval;
    boolean preparing,installing,requested,ready;
    long lastCheck;
    final Runnable background=new Runnable(){
        public void run(){
            if(isDestroyed()||isFinishing())return;
            if(!paused&&game==null&&autoCheck()&&SystemClock.elapsedRealtime()-lastCheck>295000)check(false);
            clock.postDelayed(this,30000);
        }
    };
    final Runnable saveLoop=new Runnable(){
        public void run(){
            if(game==null||leaving||isDestroyed())return;
            if(!paused)store(null);
            clock.postDelayed(this,1800);
        }
    };

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        try{
            lib=new Library(this);
            p=lib.prefs;
            version=getPackageManager().getPackageInfo(getPackageName(),0).versionName;
            SelfUpdate.active=new java.lang.ref.WeakReference<>(this);
            frame=new FrameLayout(this);
            frame.setBackgroundColor(NAVY);
            setContentView(frame);
            if(Build.VERSION.SDK_INT>=30){
                getWindow().setDecorFitsSystemWindows(false);
                frame.setOnApplyWindowInsetsListener((v,insets)->{
                    android.graphics.Insets edge=insets.getInsets(WindowInsets.Type.displayCutout()|WindowInsets.Type.systemBars()|WindowInsets.Type.ime());
                    v.setPadding(edge.left,edge.top,edge.right,edge.bottom);
                    return WindowInsets.CONSUMED;
                });
            }
            refresh();
            home=browser();
            home.addJavascriptInterface(new MenuBridge(),"Dooramp");
            home.setWebViewClient(new LocalClient(){
                @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest r){
                    String url=r.getUrl().toString();
                    if(!url.startsWith(HOST)||!"GET".equals(r.getMethod()))return blocked();
                    String path=url.substring(HOST.length());
                    try{
                        if(path.equals("art/fallback.webp")||path.matches("cover/[0-9a-f]{64}")){
                            JSONObject b=path.startsWith("cover/")?lib.find(path.substring(6)):lib.get(Library.STABLE);
                            if(b==null)return blocked();
                            byte[] bytes=lib.cover(b);
                            String type=bytes[0]==(byte)137?"image/png":bytes[0]==(byte)255?"image/jpeg":"image/webp";
                            return response(type,bytes);
                        }
                        if(!path.matches("home\\.(html|css|js)|art/[a-z]+\\.png"))return blocked();
                        String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".png")?"image/png":"text/html";
                        return new WebResourceResponse(mime,"UTF-8",getAssets().open(path));
                    }catch(Exception e){return blocked();}
                }
            });
            frame.addView(home);
            home.loadUrl(HOST+"home.html");
            if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,()->handleBack());
            if(autoCheck())check(false);
            clock.postDelayed(background,30000);
        }catch(Exception e){
            new AlertDialog.Builder(this).setTitle("Dooramp ’95").setMessage("Could not open the library. Check storage and update Android System WebView.")
                .setPositiveButton("Close",(d,i)->finish()).setOnCancelListener(d->finish()).show();
        }
    }
    WebView browser(){
        WebView w=new WebView(this);
        w.setBackgroundColor(NAVY);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setHorizontalScrollBarEnabled(false);
        w.setVerticalScrollBarEnabled(false);
        WebSettings s=w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        w.setWebChromeClient(new WebChromeClient(){
            @Override public void onShowCustomView(View v,CustomViewCallback callback){
                if(custom!=null||game==null){callback.onCustomViewHidden();return;}
                custom=v;hideCustom=callback;
                frame.addView(v);
                bars(true);
            }
            @Override public void onHideCustomView(){exitCustom();}
        });
        return w;
    }
    void exitCustom(){
        if(custom==null)return;
        frame.removeView(custom);
        custom=null;
        WebChromeClient.CustomViewCallback cb=hideCustom;hideCustom=null;
        if(cb!=null)cb.onCustomViewHidden();
    }
    void bars(boolean hide){
        if(Build.VERSION.SDK_INT>=30){
            WindowInsetsController c=getWindow().getInsetsController();
            if(c==null)return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if(hide)c.hide(WindowInsets.Type.systemBars());else c.show(WindowInsets.Type.systemBars());
        }else{
            getWindow().getDecorView().setSystemUiVisibility(hide?
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_FULLSCREEN:0);
        }
    }
    static WebResourceResponse response(String mime,byte[] bytes){
        return new WebResourceResponse(mime,mime.startsWith("image")?null:"UTF-8",new ByteArrayInputStream(bytes));
    }
    static WebResourceResponse blocked(){
        return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    class LocalClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest request){return true;}
        @Override public boolean onRenderProcessGone(WebView w,RenderProcessGoneDetail detail){
            if(w==game){finishGame();toast("Game closed. Your library is available.");}
            else if(w==home){frame.removeView(w);home=null;w.destroy();recreate();}
            return true;
        }
    }
    public final class MenuBridge {
        @JavascriptInterface public String state(){return snapshot;}
        @JavascriptInterface public void command(String action,String id){
            if(action==null||id==null||action.length()>20||id.length()>90)return;
            runOnUiThread(()->{if(!isDestroyed()&&!isFinishing()&&game==null&&!opening)act(action,id);});
        }
    }
    void refresh(){
        if(isDestroyed()||isFinishing())return;
        try{
            JSONObject obj=new JSONObject().put("versions",lib.list())
              .put("selected",p.getString("selected",Library.STABLE)).put("appVersion",version)
              .put("update",update).put("status",status).put("checking",checking||preparing||installing)
              .put("updating",installing||preparing).put("installing",installing).put("downloading",downloading);
            for(String key:new String[]{"auto","appAuto","dev","shared"})obj.put(key,p.getBoolean(key,true));
            snapshot=obj.toString();
            if(home!=null)home.evaluateJavascript("window.refresh && window.refresh()",null);
        }catch(Exception e){toast("Could not read game list.");}
    }
    void toast(String text){Toast.makeText(this,text,Toast.LENGTH_SHORT).show();}
    void confirm(String title,String body,String accept,Runnable run){
        new AlertDialog.Builder(this).setTitle(title).setMessage(body).setNegativeButton("Cancel",null)
          .setPositiveButton(accept,(d,i)->run.run()).show();
    }
    void act(String action,String id){
        if(installing)return;
        JSONObject b=lib.get(id);
        switch(action){
        case "select":case "play":
            if(!lib.installed(b))return;
            p.edit().putString("selected",id).apply();
            refresh();
            if(action.equals("play"))play(b);
            break;
        case "install":
            if(b==null||preparing||checking||!downloading.isEmpty())return;
            downloading=id;
            status="Saving "+id+" for offline play…";
            refresh();
            tasks.execute(()->{
                try{
                    lib.install(b);
                    runOnUiThread(()->{
                        downloading="";status=id+" is ready. Tap Select to use it.";refresh();
                    });
                }catch(Exception e){
                    runOnUiThread(()->{downloading="";status="Download failed. Check internet access and storage, then retry.";refresh();});
                }
            });
            break;
        case "remove":
            if(!lib.installed(b)||!downloading.isEmpty())return;
            confirm("Remove "+id+"?",b.optBoolean("embedded")?"This bundled game can be restored offline. Your saves stay on the phone.":
                "You can download it again. Settings and season saves stay on this phone.","Remove",()->{
                try{lib.remove(b);status=id+" removed.";refresh();}catch(Exception e){toast("Could not remove game.");}
            });
            break;
        case "dev":case "shared":case "auto":case "appAuto":
            p.edit().putBoolean(action,"true".equals(id)).apply();
            refresh();
            if((action.equals("auto")||action.equals("appAuto"))&&id.equals("true"))check(false);
            break;
        case "reset":
            confirm("Reset game settings?","Each build will start with default game controls and options next time. Your season saves will stay intact.","Reset",()->{
                p.edit().putString("sharedData","null").putLong("reset",System.currentTimeMillis()).apply();
                toast("Game settings reset.");
            });
            break;
        case "check":check(true);break;
        case "update":prepareUpdate(true);break;
        }
    }
    boolean autoCheck(){return p.getBoolean("auto",true)||p.getBoolean("appAuto",true);}
    void check(boolean manual){
        if(checking||preparing||installing||!downloading.isEmpty()||isDestroyed())return;
        checking=true;lastCheck=SystemClock.elapsedRealtime();
        status="Checking GitHub…";refresh();
        boolean games=manual||p.getBoolean("auto",true);
        boolean apps=manual||p.getBoolean("appAuto",true);
        tasks.execute(()->{
            String msg="";
            SelfUpdate next=null;
            if(games)try{msg=lib.sync()+" ";}
            catch(Exception e){msg="Could not check games. Installed builds work offline. ";}
            if(apps)try{
                next=SelfUpdate.latest(version);
                msg+=next==null?"Launcher is up to date.":"Launcher "+next.version+" available.";
            }catch(Exception e){msg+="Launcher check unavailable.";}
            final String text=msg.trim();
            final SelfUpdate result=next;
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing())return;
                checking=false;status=text;
                if(result!=null){
                    candidate=result;
                    update=result.version;
                    if(p.getBoolean("appAuto",true)&&!update.equals(p.getString("offered","")))prepareUpdate(false);
                }
                refresh();
            });
        });
    }
    void prepareUpdate(boolean manual){
        if(candidate==null||preparing||installing||checking)return;
        SelfUpdate target=candidate;
        preparing=true;
        requested=manual;
        status="Downloading launcher "+target.version+"…";refresh();
        tasks.execute(()->{
            try{
                target.prepare(this);
                runOnUiThread(()->{
                    if(isDestroyed()||isFinishing())return;
                    preparing=false;
                    ready=requested||p.getBoolean("appAuto",true);
                    status="Launcher "+target.version+" is ready to install.";refresh();
                    continueUpdate();
                });
            }catch(Exception e){runOnUiThread(()->updateFailed("Could not download or verify the launcher. Retry in Settings."));}
        });
    }
    void updateFailed(String message){
        ready=false;preparing=false;installing=false;approval=null;
        if(isDestroyed()||isFinishing())return;
        status=message;refresh();toast(message);
    }
    void continueUpdate(){
        if(paused||opening||game!=null||closingDialog||isDestroyed()||isFinishing()||!downloading.isEmpty())return;
        if(approval!=null){
            Intent screen=approval;approval=null;
            try{startActivity(screen);}catch(Exception e){updateFailed("Android could not open the installer.");}
            return;
        }
        if(!ready||installing||candidate==null)return;
        ready=false;
        if(!requested&&!p.getBoolean("appAuto",true))return;
        SelfUpdate target=candidate;
        p.edit().putString("offered",target.version).apply();
        if(!getPackageManager().canRequestPackageInstalls()){
            status="Launcher update ready. Android needs your permission to install it.";refresh();
            confirm("Update Dooramp ’95 to "+target.version+"?",
                "The signed update is ready. Android needs permission for Dooramp to install its own updates. You can also update later in Settings.",
                "Open settings",()->{
                    try{startActivityForResult(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:"+getPackageName())),718);}
                    catch(Exception e){updateFailed("Use the APK on the Android releases page to update.");}
                });
            return;
        }
        installing=true;
        status="Installing launcher "+target.version+"…";refresh();
        toast("Installing Dooramp ’95 "+target.version+". Reopen the app after it updates.");
        tasks.execute(()->{
            try{target.install(this);}
            catch(Exception e){runOnUiThread(()->updateFailed("Could not install the update. Retry in Settings."));}
        });
        clock.postDelayed(()->{if(installing&&!paused)updateFailed("Check the launcher update in Settings.");},120000);
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code!=718)return;
        if(getPackageManager().canRequestPackageInstalls()){
            requested=true;ready=true;continueUpdate();
        }else updateFailed("Update postponed. You can install it later in Settings.");
    }

    byte[] page(JSONObject b)throws Exception{
        String html=new String(lib.game(b),UTF_8);
        String id=b.getString("id");
        boolean sharing=p.getBoolean("shared",true);
        boolean legacy=id.startsWith("playtest-")||id.matches("v1\\.([0-6]\\..*|7\\.0-alpha\\..*)");
        String data=sharing?p.getString("sharedData","undefined"):"undefined";
        // Never interpolate raw strings from a previous game's localStorage into the document.
        String seed=data.equals("undefined")?"undefined":"JSON.parse("+JSONObject.quote(data).replace("<","\\u003c").replace("\u2028","\\u2028").replace("\u2029","\\u2029")+")";
        String reset=p.getLong("reset",0)>p.getLong("applied-"+id,0)?"try{localStorage.removeItem('dooramp95.settings.v1')}catch(e){}":"";
        String setup="<script>"+reset+";window.__doorampVersion="+JSONObject.quote(id)+";window.__doorampShared="+sharing+
            ";window.__doorampSeed="+seed+";\n"+lib.assetText("prefs.js")+"\n"+(legacy?lib.assetText("touch.js"):"")+"\n</script>";
        int head=html.indexOf("<head>");
        if(head<0)throw new IOException("Unsupported game format");
        return (html.substring(0,head+6)+setup+html.substring(head+6)).getBytes(UTF_8);
    }
    void play(JSONObject b){
        opening=true;
        String id=b.optString("id");
        p.edit().putString("selected",id).apply();
        tasks.execute(()->{
            try{
                byte[] document=page(b);
                runOnUiThread(()->{
                    if(!isDestroyed()&&!isFinishing())showGame(b,document);
                });
            }catch(Exception e){
                runOnUiThread(()->{opening=false;toast("Could not load this game. Restore or download it again.");continueUpdate();});
            }
        });
    }
    void showGame(JSONObject b,byte[] document){
        playing=b.optString("id");
        final String url="https://g-"+b.optString("sha256").substring(0,48)+".dooramp.invalid/index.html";
        boolean network=playing.matches("v([2-9]|[1-9][0-9]+)\\..*");
        String policy="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'; "+
          "img-src data: blob:; media-src data: blob:; font-src data:; base-uri 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; "+
          (network?"connect-src https://0.peerjs.com wss://0.peerjs.com blob:;":"connect-src blob:;");
        final WebView view=browser();
        game=view;
        // The game gets a separate WebView and origin, with no Android JS bridge.
        view.setWebViewClient(new LocalClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if(url.equals(u.toString())&&r.isForMainFrame()&&"GET".equals(r.getMethod())){
                    Map<String,String> headers=new HashMap<>();
                    headers.put("Cache-Control","no-store");headers.put("Content-Security-Policy",policy);
                    headers.put("Referrer-Policy","no-referrer");
                    return new WebResourceResponse("text/html","UTF-8",200,"OK",headers,new ByteArrayInputStream(document));
                }
                if(!r.isForMainFrame()&&network&&"https".equals(u.getScheme())&&"0.peerjs.com".equals(u.getHost()))return null;
                return blocked();
            }
            @Override public void onPageFinished(WebView w,String loaded){
                if(w!=game||!url.equals(loaded))return;
                p.edit().putLong("applied-"+playing,p.getLong("reset",0)).apply();
                clock.removeCallbacks(saveLoop);clock.postDelayed(saveLoop,1000);
                bars(true);
            }
        });
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        home.setVisibility(View.GONE);
        frame.addView(view);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        bars(true);
        view.requestFocus();
        view.loadUrl(url);
        opening=false;
    }
    void store(Runnable after){
        WebView current=game;
        if(current==null||!p.getBoolean("shared",true)){if(after!=null)after.run();return;}
        current.evaluateJavascript("typeof window.__doorampExport==='function'?window.__doorampExport():''",encoded->{
            if(current!=game)return;
            try{
                Object raw=new JSONTokener(encoded).nextValue();
                if(raw instanceof String&&((String)raw).length()<=65536&&!((String)raw).isEmpty()){
                    String cleaned=new JSONObject((String)raw).toString();
                    if(!cleaned.equals(p.getString("sharedData","")))p.edit().putString("sharedData",cleaned).apply();
                }
            }catch(Exception ignored){}
            if(after!=null)after.run();
        });
    }
    void finishGame(){
        if(game==null)return;
        clock.removeCallbacks(saveLoop);
        exitCustom();
        WebView old=game;game=null;
        frame.removeView(old);
        old.destroy();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        bars(false);
        if(home!=null){
            home.setVisibility(View.VISIBLE);
            home.requestFocus();
        }
        leaving=false;playing="";
        refresh();continueUpdate();
    }
    void handleBack(){
        if(opening||leaving||closingDialog)return;
        if(game!=null){
            closingDialog=true;
            AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Return to the launcher?")
                .setMessage("This ends your current game. Saved settings and season progress stay on this device.")
                .setNegativeButton("Keep playing",null).setPositiveButton("Exit game",(d,i)->{
                    leaving=true;
                    final WebView active=game;
                    store(this::finishGame);
                    clock.postDelayed(()->{if(game==active)finishGame();},1600);
                }).create();
            dialog.setOnDismissListener(d->{closingDialog=false;if(!leaving&&game!=null)bars(true);else continueUpdate();});
            dialog.show();
        }else if(home!=null)home.evaluateJavascript("window.goBack && window.goBack()",r->{
            if(!"true".equals(r))finish();
        });
        else finish();
    }
    @Override public void onBackPressed(){handleBack();}
    @Override protected void onPause(){
        paused=true;
        if(game!=null){store(null);game.onPause();}
        super.onPause();
    }
    @Override protected void onResume(){
        super.onResume();paused=false;
        if(game!=null){game.onResume();bars(true);}
        else if(p!=null)continueUpdate();
    }
    @Override protected void onDestroy(){
        clock.removeCallbacksAndMessages(null);
        tasks.shutdownNow();
        if(frame!=null)frame.removeAllViews();
        if(game!=null)game.destroy();
        if(home!=null)home.destroy();
        super.onDestroy();
    }
}

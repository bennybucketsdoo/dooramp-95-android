package com.bennybucketsdoo.dooramp95;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import java.io.*;
import java.lang.ref.WeakReference;
import java.net.*;
import java.util.Arrays;
import org.json.*;

// A release can only replace this package, and only if signed with its original key.
final class SelfUpdate {
    static final String FILE="Dooramp-95-Launcher.apk";
    static final String BASE="https://github.com/"+Library.OWNER+"-android/releases/download/android-v";
    static final int LIMIT=40*1024*1024;
    final String version,sha;
    final int size;
    SelfUpdate(String version,String sha,int size){
        this.version=version;
        this.sha=sha;
        this.size=size;
    }

    static SelfUpdate latest(String installed)throws Exception{
        JSONArray releases=new JSONArray(Library.api(Library.API+"-android/releases?per_page=50"));
        SelfUpdate best=null;
        for(int i=0;i<releases.length();i++){
            JSONObject r=releases.getJSONObject(i);
            String tag=r.optString("tag_name");
            if(r.optBoolean("draft")||r.optBoolean("prerelease")||
               !tag.matches("android-v[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}"))continue;
            String ver=tag.substring(9);
            if(Library.compare(ver,best==null?installed:best.version)<=0)continue;
            JSONArray assets=r.getJSONArray("assets");
            for(int j=0;j<assets.length();j++){
                JSONObject a=assets.getJSONObject(j);
                if(!FILE.equals(a.optString("name"))||!"uploaded".equals(a.optString("state")))continue;
                String hash=a.optString("digest");
                long size=a.optLong("size");
                if(!hash.matches("sha256:[0-9a-f]{64}")||size<=0||size>LIMIT)continue;
                best=new SelfUpdate(ver,hash.substring(7),(int)size);
            }
        }
        return best;
    }

    private byte[] fetch()throws Exception{
        URL url=new URL(BASE+version+"/"+FILE);
        for(int i=0;i<4;i++){
            String host=url.getHost();
            if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||url.getPort()!=-1||
                !("github.com".equals(host)||"release-assets.githubusercontent.com".equals(host)||
                  "objects.githubusercontent.com".equals(host)))throw new IOException("Invalid APK origin");
            HttpURLConnection c=(HttpURLConnection)url.openConnection();
            try{
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(15000);
                c.setReadTimeout(40000);
                c.setRequestProperty("User-Agent","Dooramp95-Android");
                int code=c.getResponseCode();
                if(code==200)return Library.read(c.getInputStream(),size);
                if(code!=302&&code!=301&&code!=307&&code!=308)throw new IOException("Release unavailable");
                url=new URL(url,c.getHeaderField("Location"));
            }finally{c.disconnect();}
        }
        throw new IOException("Too many redirects");
    }

    File file(Context ctx){return new File(ctx.getCacheDir(),"launcher-update.apk");}

    private boolean matches(byte[] data)throws Exception{
        return data.length==size&&sha.equals(Library.digest(data,"SHA-256",false));
    }

    private void verify(Context ctx,File apk)throws Exception{
        PackageManager pm=ctx.getPackageManager();
        PackageInfo self=pm.getPackageInfo(ctx.getPackageName(),PackageManager.GET_SIGNATURES);
        PackageInfo candidate=pm.getPackageArchiveInfo(apk.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        if(candidate==null||!self.packageName.equals(candidate.packageName)||
           !version.equals(candidate.versionName)||candidate.versionCode<=self.versionCode||
           candidate.signatures==null||candidate.signatures.length!=1||
           !Arrays.equals(candidate.signatures,self.signatures))throw new SecurityException("Unexpected APK");
    }

    void prepare(Context ctx)throws Exception{
        File apk=file(ctx);
        if(apk.isFile()&&apk.length()==size&&matches(Library.read(new FileInputStream(apk),size))){
            verify(ctx,apk);
            return;
        }
        byte[] bytes=fetch();
        if(!matches(bytes))throw new SecurityException("Incorrect digest");
        try(FileOutputStream output=new FileOutputStream(apk)){output.write(bytes);}
        verify(ctx,apk);
    }

    void install(Context ctx)throws Exception{
        File apk=file(ctx);
        byte[] data=Library.read(new FileInputStream(apk),size);
        if(!matches(data))throw new SecurityException("Incorrect digest");
        verify(ctx,apk);
        PackageInstaller installer=ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(size);
        if(Build.VERSION.SDK_INT>=31){
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id=installer.createSession(params);
        try(PackageInstaller.Session session=installer.openSession(id)){
            try(OutputStream out=session.openWrite("base.apk",0,size)){
                out.write(data);
                session.fsync(out);
            }
            Intent callback=new Intent(ctx,Result.class).setAction(ctx.getPackageName()+".UPDATE")
                .setData(Uri.parse("dooramp:session-"+id));
            int flags=PendingIntent.FLAG_UPDATE_CURRENT;
            if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
            PendingIntent pi=PendingIntent.getBroadcast(ctx,id,callback,flags);
            session.commit(pi.getIntentSender());
        }catch(Exception error){
            installer.abandonSession(id);
            throw error;
        }
    }

    static WeakReference<Main> active=new WeakReference<>(null);
    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context context,Intent intent){
            if(!(context.getPackageName()+".UPDATE").equals(intent.getAction()))return;
            Main main=active.get();
            int status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
            if(status==PackageInstaller.STATUS_SUCCESS){
                new File(context.getCacheDir(),"launcher-update.apk").delete();
                return;
            }
            if(main==null||main.isDestroyed()||main.isFinishing())return;
            if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
                Intent approval=intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if(approval!=null){
                    main.approval=approval;
                    main.continueUpdate();
                    return;
                }
            }
            main.updateFailed(status==PackageInstaller.STATUS_FAILURE_ABORTED?
                "Update canceled. You can retry in Settings.":"Android could not install the update. Retry in Settings.");
        }
    }
}

package com.csa.rpg.cartas;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ArcanexoUpdater")
public class ArcanexoUpdater extends Plugin {
    private static final long MAX_BYTES = 512L * 1024 * 1024;
    private final AtomicBoolean busy = new AtomicBoolean(false);
    private volatile JSONObject offer;

    private URL base() throws Exception {
        String raw;
        try (InputStream in = getContext().getAssets().open("public/config.js")) {
            raw = new String(readBounded(in,65536), StandardCharsets.UTF_8);
        }
        int begin = raw.indexOf("Object.freeze(") + "Object.freeze(".length();
        int end = raw.lastIndexOf(");");
        if (begin < "Object.freeze(".length() || end <= begin) throw new Exception("Configuração inválida.");
        String origin = new JSONObject(raw.substring(begin, end)).optString("onlineServerUrl", "");
        if (origin.isEmpty()) throw new Exception("Servidor de atualizações não configurado.");
        URL configured = new URL(origin);
        if (configured.getUserInfo() != null || configured.getQuery() != null || configured.getRef() != null ||
            !(configured.getPath().isEmpty() || configured.getPath().equals("/"))) throw new Exception("Origem inválida.");
        String host = configured.getHost();
        if ("http".equals(configured.getProtocol())) {
            if (!BuildConfig.DEBUG || !isPrivateIpv4(host)) throw new Exception("HTTP permitido apenas na rede local de testes.");
            return new URL("http", host, 8072, "/");
        }
        if (!"https".equals(configured.getProtocol())) throw new Exception("Use HTTPS.");
        return new URL("https", host, configured.getPort(), "/");
    }

    private byte[] readBounded(InputStream in, int limit) throws Exception {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] b=new byte[4096];int n,total=0;
        while((n=in.read(b))!=-1){total+=n;if(total>limit)throw new Exception("Resposta muito grande.");out.write(b,0,n);}
        return out.toByteArray();
    }
    private boolean isPrivateIpv4(String host) {
        String[] parts=host.split("\\.");
        if(parts.length!=4)return false;
        int[] n=new int[4];
        try { for(int i=0;i<4;i++){if(!parts[i].matches("[0-9]{1,3}"))return false;n[i]=Integer.parseInt(parts[i]);if(n[i]>255)return false;} }
        catch(Exception ignored){return false;}
        return n[0]==10 || (n[0]==192&&n[1]==168) || (n[0]==172&&n[1]>=16&&n[1]<=31);
    }
    private HttpURLConnection open(URL url) throws Exception {
        HttpURLConnection c=(HttpURLConnection)url.openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(30000);c.setUseCaches(false);
        if(c.getResponseCode()!=200){int status=c.getResponseCode();c.disconnect();throw new Exception("Servidor respondeu HTTP "+status+".");}
        return c;
    }
    private int version(PackageInfo info) { return (int)(Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode); }
    private int runningVersion() throws Exception { return version(getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),0)); }
    private JSONObject readOffer() throws Exception {
        HttpURLConnection c=open(new URL(base(),"update.json"));
        try (InputStream in=c.getInputStream()) {
            byte[] data=readBounded(in,8192);
            JSONObject m=new JSONObject(new String(data,StandardCharsets.UTF_8));
            long size=m.getLong("bytes");int code=m.getInt("version_code");
            if(!getContext().getPackageName().equals(m.getString("package")) || code<1 || code>1000000 || size<1 || size>MAX_BYTES ||
                !m.getString("sha256").matches("[0-9a-f]{64}") || !m.getString("version").matches("[0-9A-Za-z._-]{1,32}"))throw new Exception("Metadados inválidos.");
            return m;
        } finally {c.disconnect();}
    }
    private Set<String> signatures(PackageInfo info) {
        Signature[] sigs;
        if(Build.VERSION.SDK_INT>=28) {
            if(info.signingInfo==null)return new HashSet<>();
            sigs=info.signingInfo.hasMultipleSigners()?info.signingInfo.getApkContentsSigners():info.signingInfo.getSigningCertificateHistory();
        } else sigs=info.signatures;
        Set<String> result=new HashSet<>();
        if(sigs!=null)for(Signature sig:sigs)result.add(sig.toCharsString());
        return result;
    }
    private void validateArchive(File file,int expectedCode) throws Exception {
        PackageManager pm=getContext().getPackageManager();
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo archive=pm.getPackageArchiveInfo(file.getAbsolutePath(),flags);
        PackageInfo installed=pm.getPackageInfo(getContext().getPackageName(),flags);
        if(archive==null || !getContext().getPackageName().equals(archive.packageName) || version(archive)!=expectedCode || expectedCode<=version(installed))
            throw new Exception("APK ou versão incompatível.");
        Set<String> installedSigners=signatures(installed),archiveSigners=signatures(archive);
        if(installedSigners.isEmpty() || archiveSigners.isEmpty() || !installedSigners.equals(archiveSigners))
            throw new Exception("Assinatura do APK não corresponde à instalação.");
    }
    private String hex(byte[] bytes) {
        StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return s.toString();
    }
    @PluginMethod public void check(PluginCall call) {
        if(!busy.compareAndSet(false,true)){call.reject("Atualização já em andamento.");return;}
        new Thread(()->{
            try {
                JSONObject m=readOffer();offer=m;int current=runningVersion();
                JSObject r=new JSObject();r.put("currentCode",current);r.put("available",m.getInt("version_code")>current);
                r.put("version",m.getString("version"));r.put("bytes",m.getLong("bytes"));call.resolve(r);
            }catch(Exception e){offer=null;call.reject("Não foi possível verificar: "+e.getMessage());}
            finally{busy.set(false);}
        },"arcanexo-update-check").start();
    }
    @PluginMethod public void download(PluginCall call) {
        if(!busy.compareAndSet(false,true)){call.reject("Atualização já em andamento.");return;}
        new Thread(()->{
            File part=null;
            try {
                JSONObject expected=offer;
                if(expected==null||expected.getInt("version_code")<=runningVersion())throw new Exception("Consulte as atualizações novamente.");
                // Re-read metadata immediately; a changed release is never mixed with an older offer.
                JSONObject latest=readOffer();
                if(!expected.toString().equals(latest.toString()))throw new Exception("A versão mudou. Consulte novamente.");
                File dir=new File(getContext().getCacheDir(),"updates");
                if(!dir.exists()&&!dir.mkdirs())throw new Exception("Não foi possível criar o diretório.");
                part=new File(dir,"update.part.apk");File ready=new File(dir,"arcanexo-update.apk");
                HttpURLConnection c=open(new URL(base(),"latest.apk"));
                long count=0,expectedBytes=expected.getLong("bytes");MessageDigest hash=MessageDigest.getInstance("SHA-256");
                try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(part,false)){
                    byte[] buffer=new byte[65536];int n;long lastUpdate=0;
                    while((n=in.read(buffer))!=-1){
                        count+=n;if(count>expectedBytes||count>MAX_BYTES)throw new Exception("Arquivo excede o tamanho anunciado.");
                        hash.update(buffer,0,n);out.write(buffer,0,n);
                        long now=android.os.SystemClock.elapsedRealtime();
                        if(now-lastUpdate>=250||count==expectedBytes){
                            JSObject progress=new JSObject();progress.put("bytes",count);progress.put("total",expectedBytes);
                            notifyListeners("downloadProgress",progress);lastUpdate=now;
                        }
                    }
                    out.getFD().sync();
                } finally {c.disconnect();}
                if(count!=expectedBytes || !hex(hash.digest()).equals(expected.getString("sha256")))throw new Exception("Arquivo incompleto ou integridade inválida.");
                validateArchive(part,expected.getInt("version_code"));
                if(ready.exists()&&!ready.delete())throw new Exception("Não foi possível substituir atualização anterior.");
                if(!part.renameTo(ready))throw new Exception("Não foi possível preparar a atualização.");
                part=null;JSObject r=new JSObject();r.put("version",expected.getString("version"));r.put("ready",true);call.resolve(r);
            }catch(Exception e){call.reject("Falha ao baixar: "+e.getMessage());}
            finally{if(part!=null)part.delete();busy.set(false);}
        },"arcanexo-update-download").start();
    }
    @PluginMethod public void install(PluginCall call) {
        if(!busy.compareAndSet(false,true)){call.reject("Atualização já em andamento.");return;}
        new Thread(()->{
            try {
                JSONObject m=offer;
                File file=new File(getContext().getCacheDir(),"updates/arcanexo-update.apk");
                if(m==null||!file.isFile())throw new Exception("Baixe a atualização primeiro.");
                if(file.length()!=m.getLong("bytes"))throw new Exception("Arquivo incompleto.");
                MessageDigest digest=MessageDigest.getInstance("SHA-256");
                try(InputStream in=new FileInputStream(file)){byte[] b=new byte[65536];int n;while((n=in.read(b))!=-1)digest.update(b,0,n);}
                if(!hex(digest.digest()).equals(m.getString("sha256")))throw new Exception("Integridade inválida.");
                validateArchive(file,m.getInt("version_code"));
                if(Build.VERSION.SDK_INT>=26&&!getContext().getPackageManager().canRequestPackageInstalls()){
                    JSObject r=new JSObject();r.put("permissionRequired",true);call.resolve(r);return;
                }
                Uri uri=FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
                Intent intent=new Intent(Intent.ACTION_VIEW);intent.setDataAndType(uri,"application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);intent.setClipData(ClipData.newRawUri("Arcanexo",uri));
                getActivity().runOnUiThread(()->{
                    try{getActivity().startActivity(intent);JSObject r=new JSObject();r.put("started",true);call.resolve(r);}
                    catch(Exception e){call.reject("Não foi possível abrir o instalador.");}
                });
            }catch(Exception e){call.reject("Não foi possível abrir o instalador: "+e.getMessage());}
            finally{busy.set(false);}
        },"arcanexo-update-install").start();
    }
    @PluginMethod public void openInstallSettings(PluginCall call) {
        try{
            if(Build.VERSION.SDK_INT>=26){
                Intent intent=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getContext().getPackageName()));
                getActivity().startActivity(intent);
            }
            call.resolve();
        }catch(Exception e){call.reject("Não foi possível abrir as permissões.");}
    }
}

package cn.ciye.words;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.text.InputType;
import android.util.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.core.content.FileProvider;
import androidx.core.view.*;
import androidx.webkit.WebViewAssetLoader;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import org.json.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.GZIPInputStream;

/** Only APK assets are allowed to execute in this WebView. External links use the system browser. */
public final class MainActivity extends Activity {
    private static final String HOME="https://appassets.androidplatform.net/assets/index.html";
    private static final int PICK=1, CAMERA=2, BACKUP=3;
    private final ExecutorService io=Executors.newFixedThreadPool(2);
    private WebView web;
    private AtomicFile state;
    private AtomicFile previous;
    private Lexicon lexicon;
    private volatile int latestSearch;
    private TextToSpeech speech;
    private boolean canSpeak, ready;
    private ValueCallback<Uri[]> result;
    private Uri camera;
    private String exportData;
    private File photos;
    private Intent incoming;
    private TextRecognizer recognizer;
    private final Queue<String[]> queued=new ArrayDeque<>();

    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        state=new AtomicFile(new File(getFilesDir(),"study.json"));
        previous=new AtomicFile(new File(getFilesDir(),"before-v2.json"));
        lexicon=new Lexicon(getApplicationContext());
        photos=new File(getCacheDir(),"photos");
        photos.mkdirs();
        File[] files=photos.listFiles();
        if(files!=null) for(File f:files) if(f.lastModified()<System.currentTimeMillis()-3600000) f.delete();
        web=new WebView(this);
        web.setBackgroundColor(0xfff8faf7);
        FrameLayout frame=new FrameLayout(this);
        frame.addView(web);
        WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        ViewCompat.setOnApplyWindowInsetsListener(frame,(view,ins)->{
            androidx.core.graphics.Insets bars=ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(frame);
        WebSettings prefs=web.getSettings();
        prefs.setJavaScriptEnabled(true);
        prefs.setDomStorageEnabled(true);
        prefs.setAllowFileAccess(false);
        prefs.setAllowContentAccess(false);
        prefs.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        prefs.setTextZoom(100);
        // HTTPS appassets responses are supplied locally by shouldInterceptRequest.
        // Forbid network fallback even when the phone is connected.
        prefs.setBlockNetworkLoads(true);
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){return true;}
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                // A WebView renderer can be reclaimed or terminated by the OS.
                // Never use the invalid instance again. All answers are committed individually.
                ready=false;
                frame.removeView(v);
                v.destroy();
                web=null;
                LinearLayout holder=new LinearLayout(MainActivity.this);
                holder.setOrientation(LinearLayout.VERTICAL);
                holder.setGravity(Gravity.CENTER);
                int padding=Math.round(30*getResources().getDisplayMetrics().density);
                holder.setPadding(padding,padding,padding,padding);
                TextView text=new TextView(MainActivity.this);
                text.setTextSize(18);
                text.setTextColor(0xff192e29);
                text.setText(detail.didCrash()?"系统网页组件意外退出。请重试，若反复出现，请更新 Android System WebView 后重新打开词页。":"系统回收了显示页面。重新打开可继续学习。");
                holder.addView(text);
                Button retry=new Button(MainActivity.this);
                retry.setText("重新打开词页");
                retry.setOnClickListener(b->recreate());
                holder.addView(retry);
                // Export must still work when the system renderer cannot start.
                Button rescue=new Button(MainActivity.this);
                rescue.setText("导出本机学习记录");
                rescue.setOnClickListener(b->io.execute(()->{
                    Bridge bridge=new Bridge();
                    String raw=bridge.load();
                    try{
                        int version=new JSONObject(raw).getInt("version");
                        if(version!=1 && version!=2)throw new IOException();
                        bridge.backup("{\"format\":\"ciye-backup-"+version+"\",\"data\":"+raw+"}");
                    }catch(Exception e){
                        notifyUser(raw.isEmpty()?"还没有本机学习记录":"读取失败，请保留应用和原有数据");
                    }
                }));
                holder.addView(rescue);
                frame.addView(holder);
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
                WebResourceResponse response=loader.shouldInterceptRequest(request.getUrl());
                return response!=null?response:new WebResourceResponse("text/plain","utf-8",404,"Not found",null,null);
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(result!=null)result.onReceiveValue(null);
                result=callback;
                try{
                    boolean image=Arrays.stream(params.getAcceptTypes()).anyMatch(t->t.startsWith("image"));
                    if(image && params.isCaptureEnabled()){
                        File f=File.createTempFile("camera-",".jpg",photos);
                        camera=uriFor(f);
                        Intent take=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,camera);
                        take.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        take.setClipData(ClipData.newRawUri("photo",camera));
                        startActivityForResult(take,CAMERA);
                    }else{
                        Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image?"image/*":"*/*");
                        startActivityForResult(pick,PICK);
                    }
                }catch(Exception e){
                    result.onReceiveValue(null);result=null; notifyUser("无法启动，请从相册或文件中选择");
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(),"Ciye");
        // A recreated task must not present a previously consumed share a second time.
        if (saved==null || !saved.getBoolean("shareConsumed")) incoming=getIntent();
        web.loadUrl(HOME);
        speech=new TextToSpeech(this,code->{
            if (code==TextToSpeech.SUCCESS && speech!=null) {
                canSpeak=true;
                speech.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                    @Override public void onStart(String id){}
                    @Override public void onDone(String id){event("spoken",id);}
                    @Override public void onError(String id){event("speechError",id);}
                });
            }
        });
    }
    private Uri uriFor(File f){return FileProvider.getUriForFile(this,getPackageName()+".files",f);}
    private void notifyUser(String s){runOnUiThread(()->Toast.makeText(this,s,Toast.LENGTH_SHORT).show());}
    private static String q(String s){return JSONObject.quote(s).replace("\u2028","\\u2028").replace("\u2029","\\u2029");}
    private void event(String type,String payload){
        runOnUiThread(()->{
            if(isDestroyed() || isFinishing())return;
            if(!ready){queued.add(new String[]{type,payload});return;}
            web.evaluateJavascript("window.fromPhone("+q(type)+","+q(payload)+")",null);
        });
    }
    private static byte[] read(InputStream input,int limit)throws IOException{
        if(input==null)throw new IOException();
        try(InputStream in=input;ByteArrayOutputStream buf=new ByteArrayOutputStream()){
            byte[] block=new byte[16384];
            for(int n;(n=in.read(block))!=-1;){
                if(buf.size()+n>limit) throw new IOException();
                buf.write(block,0,n);
            }
            return buf.toByteArray();
        }
    }
    @Override protected void onSaveInstanceState(Bundle out){
        super.onSaveInstanceState(out);
        out.putBoolean("shareConsumed", incoming==null);
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);incoming=intent;if(ready) deliver();}
    private boolean publicContent(Uri u){
        return u!=null && "content".equals(u.getScheme()) && u.getAuthority()!=null
            && !(getPackageName()+".files").equals(u.getAuthority().replaceFirst("^\\d+@",""));
    }
    // Android shares can be full-resolution camera files. Bound the image before
    // copying it over the JS bridge, handle orientation, and strip GPS metadata.
    private static String sharedPhoto(byte[] data)throws IOException{
        final int edge=2400;
        Bitmap image;
        if(Build.VERSION.SDK_INT>=28){
            image=ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(data)),(decoder,info,source)->{
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                Size size=info.getSize();
                double scale=(double)edge/Math.max(size.getWidth(),size.getHeight());
                if(scale<1)decoder.setTargetSize(Math.max(1,(int)(scale*size.getWidth())),
                    Math.max(1,(int)(scale*size.getHeight())));
            });
        }else{
            BitmapFactory.Options options=new BitmapFactory.Options();
            options.inJustDecodeBounds=true;
            BitmapFactory.decodeByteArray(data,0,data.length,options);
            options.inJustDecodeBounds=false;
            options.inSampleSize=1;
            while(Math.max(options.outWidth,options.outHeight)/options.inSampleSize>edge)options.inSampleSize*=2;
            image=BitmapFactory.decodeByteArray(data,0,data.length,options);
            if(image==null)throw new IOException();
            int orientation=ExifInterface.ORIENTATION_NORMAL;
            try{
                orientation=new ExifInterface(new ByteArrayInputStream(data))
                    .getAttributeInt(ExifInterface.TAG_ORIENTATION,ExifInterface.ORIENTATION_NORMAL);
            }catch(IOException ignored){ /* PNG and other formats may lack EXIF. */ }
            Matrix matrix=new Matrix();
            switch(orientation){
                case ExifInterface.ORIENTATION_ROTATE_90: matrix.setRotate(90);break;
                case ExifInterface.ORIENTATION_ROTATE_180: matrix.setRotate(180);break;
                case ExifInterface.ORIENTATION_ROTATE_270: matrix.setRotate(270);break;
                case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: matrix.setScale(-1,1);break;
                case ExifInterface.ORIENTATION_FLIP_VERTICAL: matrix.setScale(1,-1);break;
                case ExifInterface.ORIENTATION_TRANSPOSE: matrix.setRotate(90);matrix.postScale(-1,1);break;
                case ExifInterface.ORIENTATION_TRANSVERSE: matrix.setRotate(270);matrix.postScale(-1,1);break;
            }
            if(!matrix.isIdentity()){
                Bitmap rotated=Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),matrix,true);
                if(rotated!=image)image.recycle();
                image=rotated;
            }
        }
        try(ByteArrayOutputStream stream=new ByteArrayOutputStream()){
            if(!image.compress(Bitmap.CompressFormat.JPEG,92,stream))throw new IOException();
            return "data:image/jpeg;base64,"+android.util.Base64.encodeToString(stream.toByteArray(),android.util.Base64.NO_WRAP);
        }finally{image.recycle();}
    }
    private void deliver(){
        Intent i=incoming; incoming=null;
        if(i==null)return;
        io.execute(()->{
            try{
                Uri u=i.getData();
                if(Intent.ACTION_VIEW.equals(i.getAction()) && u!=null && "ciye".equals(u.getScheme()) && "import".equals(u.getHost())){
                    String packed=u.getQueryParameter("p");
                    if(packed==null || packed.length()>180000) throw new IOException();
                    byte[] bytes=android.util.Base64.decode(packed,android.util.Base64.URL_SAFE);
                    event("pack",new String(read(new GZIPInputStream(new ByteArrayInputStream(bytes)),1000000),StandardCharsets.UTF_8));
                }else if(Intent.ACTION_SEND.equals(i.getAction())){
                    Uri item=i.getParcelableExtra(Intent.EXTRA_STREAM);
                    if(publicContent(item)){
                        boolean photo=i.getType()!=null && i.getType().startsWith("image/");
                        byte[] content=read(getContentResolver().openInputStream(item),photo?16000000:6000000);
                        event(photo?"photo":"pack",photo?sharedPhoto(content):new String(content,StandardCharsets.UTF_8));
                    }else if(i.getStringExtra(Intent.EXTRA_TEXT)!=null)event("pack",i.getStringExtra(Intent.EXTRA_TEXT));
                }
            }catch(Exception e){event("notice","无法打开分享的内容，请尝试在 AI 导入中选择文件");}
        });
    }
    @Override protected void onActivityResult(int code,int ok,Intent data){
        super.onActivityResult(code,ok,data);
        if(code==BACKUP){
            String contents=exportData;exportData=null;
            if(ok==RESULT_OK && data!=null && contents!=null){
                if(!publicContent(data.getData())){notifyUser("请选择系统文件管理器中的保存位置");return;}
                io.execute(()->{
                    try(OutputStream out=getContentResolver().openOutputStream(data.getData(),"wt")){
                        out.write(contents.getBytes(StandardCharsets.UTF_8));
                    }catch(Exception e){event("notice","写入失败，请换一个保存位置");return;}
                    event("notice","备份已保存");
                });
            }
        }else if((code==PICK || code==CAMERA) && result!=null){
            Uri taken=(code==CAMERA)?camera:(data==null?null:data.getData());
            result.onReceiveValue(ok==RESULT_OK && taken!=null && (code==CAMERA || publicContent(taken)) ? new Uri[]{taken}:null);
            camera=null;result=null;
        }
    }
    @Override public void onBackPressed(){
        if(!ready){super.onBackPressed();return;}
        web.evaluateJavascript("window.backInApp()",v->{if(!"true".equals(v))moveTaskToBack(true);});
    }
    @Override protected void onPause(){
        if(ready && web!=null) web.evaluateJavascript("window.phoneActive && window.phoneActive(false)",null);
        if(speech!=null)speech.stop();
        super.onPause();
    }
    @Override protected void onResume(){
        super.onResume();
        if(ready && web!=null) web.evaluateJavascript("window.phoneActive && window.phoneActive(true)",null);
    }
    @Override protected void onDestroy(){
        if(result!=null){result.onReceiveValue(null);result=null;}
        if(speech!=null)speech.shutdown();
        if(recognizer!=null) recognizer.close();
        latestSearch=-1;
        io.execute(lexicon::close);
        io.shutdown();
        if(web!=null){
            if(web.getParent() instanceof ViewGroup parent)parent.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
    private void keyDialog(){
        EditText field=new EditText(this);
        field.setHint("sk-…");
        field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        AlertDialog d=new AlertDialog.Builder(this).setTitle("连接 OpenAI")
            .setMessage("仅输入你本人的 OpenAI API 密钥，费用由 API 账户承担。密钥会加密保存在本机，不含在学习备份中。")
            .setView(field).setPositiveButton("保存",(dlg,id)->{
                String key=field.getText().toString().trim();
                if(!key.startsWith("sk-") || key.length()<20){notifyUser("密钥格式有误");return;}
                saveKey(key);
            }).setNegativeButton("取消",null).setNeutralButton("清除密钥",(dlg,id)->saveKey("")).create();
        d.getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,WindowManager.LayoutParams.FLAG_SECURE);
        d.show();
    }
    private void saveKey(String key){
        io.execute(()->{
            try{Gpt.setKey(this,key);event("key",key.isEmpty()?"":"1");}
            catch(Exception e){event("notice","密钥保存失败，请检查系统密钥库");}
        });
    }
    private void openUrl(String url){
        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
        catch(Exception e){notifyUser("未找到可用的浏览器");}
    }
    private static byte[] jpeg(String photo) {
        if(!photo.startsWith("data:image/jpeg;base64,") || photo.length()>12500000) throw new IllegalArgumentException();
        return android.util.Base64.decode(photo.substring(photo.indexOf(',')+1),android.util.Base64.DEFAULT);
    }
    private final class Bridge{
        @JavascriptInterface public void boot(){
            runOnUiThread(()->{if(web==null||isDestroyed())return;ready=true;while(!queued.isEmpty()){String[] pair=queued.remove();event(pair[0],pair[1]);}deliver();});
        }
        @JavascriptInterface public String load(){
            synchronized(state){
                try{return new String(state.readFully(),StandardCharsets.UTF_8);}
                catch(FileNotFoundException e){return "";}
                catch(IOException e){return "error";}
            }
        }
        @JavascriptInterface public boolean save(String content){
            synchronized(state){
                return writeState(state,content.getBytes(StandardCharsets.UTF_8));
            }
        }
        private boolean writeState(AtomicFile file,byte[] bytes){
            FileOutputStream out=null;
            try{out=file.startWrite();out.write(bytes);file.finishWrite(out);return true;}
            catch(Exception e){if(out!=null)file.failWrite(out);return false;}
        }
        @JavascriptInterface public boolean snapshot(){
            synchronized(state){
                try{
                    byte[] original=state.readFully();
                    if(!previous.getBaseFile().exists() && !writeState(previous,original))return false;
                    return Arrays.equals(previous.readFully(),original);
                }catch(Exception e){return false;}
            }
        }
        @JavascriptInterface public boolean hasSnapshot(){return previous.getBaseFile().isFile();}
        @JavascriptInterface public String oldData(){
            synchronized(state){
                try{return new String(previous.readFully(),StandardCharsets.UTF_8);}
                catch(Exception e){return "";}
            }
        }
        @JavascriptInterface public void backup(String content){
            runOnUiThread(()->{
                exportData=content;
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,"词页备份-"+System.currentTimeMillis()+".json"),BACKUP);}
                catch(Exception e){exportData=null;notifyUser("系统无法写入文件");}
            });
        }
        @JavascriptInterface public void pronounce(String word,String language,double rate,String id){
            runOnUiThread(()->{
                Locale lang="zh".equals(language)?Locale.SIMPLIFIED_CHINESE:"GB".equals(language)?Locale.UK:Locale.US;
                if(!canSpeak || isDestroyed() || word.length()>2000 || speech.setLanguage(lang)<0 ||
                    speech.setSpeechRate((float)Math.max(.5,Math.min(1.5,rate)))<0 ||
                    speech.speak(word,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.ERROR)
                    event("speechError",id);
            });
        }
        @JavascriptInterface public void quiet(){runOnUiThread(()->{if(speech!=null)speech.stop();});}
        @JavascriptInterface public void lookup(String query,int id){
            latestSearch=id;
            io.execute(()->{
                if(id!=latestSearch)return;
                String value;
                try{value=lexicon.search(query,80);}
                catch(Exception e){value="null";}
                if(id==latestSearch)event("lookup","["+id+","+value+"]");
            });
        }
        @JavascriptInterface public void oxford(String term){
            if(term!=null && term.length()<=100)runOnUiThread(()->openUrl("https://www.oxfordlearnersdictionaries.com/search/english/?q="+Uri.encode(term)));
        }
        @JavascriptInterface public boolean hasKey(){try{return !Gpt.getKey(MainActivity.this).isEmpty();}catch(Exception e){return false;}}
        @JavascriptInterface public void configure(){runOnUiThread(MainActivity.this::keyDialog);}
        @JavascriptInterface public void gpt(String history,String prompt,String photo){
            io.execute(()->{
                try{event("gpt",Gpt.ask(Gpt.getKey(MainActivity.this),history,prompt,photo));}
                catch(Exception e){event("error",e.getMessage()==null?"网络异常，请稍后重试":e.getMessage());}
            });
        }
        @JavascriptInterface public void portal(){runOnUiThread(()->openUrl("https://ciye-notes-m7k2.gildedwalnut128.chatgpt.site/"));}
        @JavascriptInterface public void share(String prompt,String photo){
            runOnUiThread(()->{
                try{
                    ClipData clip=ClipData.newPlainText("词页",prompt);
                    PersistableBundle privacy=new PersistableBundle();
                    privacy.putBoolean("android.content.extra.IS_SENSITIVE",true);
                    clip.getDescription().setExtras(privacy);
                    ((ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(clip);
                    Intent out=new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_TEXT,prompt);
                    if(!photo.isEmpty()){
                        File file=File.createTempFile("send-",".jpg",photos);
                        try(FileOutputStream stream=new FileOutputStream(file)){stream.write(jpeg(photo));}
                        Uri uri=uriFor(file);
                        out.setType("image/jpeg").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        out.setClipData(ClipData.newRawUri("photo",uri));
                    }else out.setType("text/plain");
                    out.setPackage("com.openai.chatgpt");
                    if(out.resolveActivity(getPackageManager())!=null)startActivity(out);
                    else openUrl("https://chatgpt.com/");
                    notifyUser("已复制提取提示词，可在 ChatGPT 中粘贴");
                }catch(Exception e){notifyUser("请手动打开 ChatGPT 并附上照片");}
            });
        }
        @JavascriptInterface public void ocr(String photo){
            io.execute(()->{
                try{
                    byte[] data=jpeg(photo);
                    Bitmap b=BitmapFactory.decodeByteArray(data,0,data.length);
                    if(b==null)throw new IOException();
                    if(recognizer==null)recognizer=TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                    recognizer.process(InputImage.fromBitmap(b,0))
                        .addOnSuccessListener(t->event("ocr",t.getText()))
                        .addOnFailureListener(e->event("error","未识别出文字，试试旋转图片或用 GPT 识别"))
                        .addOnCompleteListener(task->b.recycle());
                }catch(Exception e){event("error","无法读取这张照片，请换一张重试");}
            });
        }
    }
}

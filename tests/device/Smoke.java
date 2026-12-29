package cn.ciye.smoke;
import android.app.*;
import android.content.Context;
import android.graphics.*;
import android.os.Bundle;
import android.os.SystemClock;
import org.json.JSONArray;
import java.io.File;
import java.lang.reflect.*;
import java.util.concurrent.TimeUnit;
public final class Smoke extends Instrumentation {
    private static JSONArray lookup(Method search,Object lex,String query,int limit,String expected) throws Exception {
        JSONArray rows=new JSONArray((String)search.invoke(lex,query,limit));
        if(rows.length()==0||rows.length()>limit)throw new Exception("Result count for "+query+": "+rows.length());
        boolean found=false;
        for(int i=0;i<rows.length();i++){
            JSONArray row=rows.getJSONArray(i);
            if(row.length()!=4||!row.getString(1).matches("^[a-z]+\\. .*[一-鿿].*$"))
                throw new Exception("Missing POS or Chinese gloss for "+query);
            if(expected.equals(row.getString(0)))found=true;
        }
        if(!found)throw new Exception("Missing "+expected+" for "+query);
        return rows;
    }
    private static void testDictionary(Context c,Bundle data) throws Exception {
        Class<?> cls=Class.forName("cn.ciye.words.Lexicon");
        Constructor<?> ctor=cls.getDeclaredConstructor(Context.class);
        Method search=cls.getDeclaredMethod("search",String.class,int.class);
        Field name=cls.getDeclaredField("DB_NAME");
        ctor.setAccessible(true);search.setAccessible(true);name.setAccessible(true);
        File db=new File(c.getNoBackupFilesDir(),(String)name.get(null));
        // On the first install the file must be atomically extracted from the APK.
        // Repeated test runs use the previous installation and never erase user data.
        boolean cold=!db.isFile();
        long t=SystemClock.elapsedRealtime();
        try(AutoCloseable lex=(AutoCloseable)ctor.newInstance(c)){
            JSONArray first=lookup(search,lex," PETRICHOR ",1,"petrichor");
            if(!first.getJSONArray(0).getString(1).contains("泥土")||db.length()<1_000_000||
                new File(db.getAbsolutePath()+".pending").exists())throw new Exception("Dictionary install failed");
            data.putString("DictionaryOpen",(cold?"cold ":"warm ")+(SystemClock.elapsedRealtime()-t)+" ms, "+db.length()+" bytes");
            lookup(search,lex,"PUT   UP with",1,"put up with");
            lookup(search,lex,"光合作用",1,"photosynthesis");
            lookup(search,lex,"人工智能",12,"artificial intelligence");
            JSONArray forms=lookup(search,lex,"running",2,"run");
            if(!forms.getJSONArray(0).getString(3).equals("run"))throw new Exception("Missing lemma metadata");
            lookup(search,lex,"went",1,"go");
            lookup(search,lex,"petri",8,"petrichor");
            lookup(search,lex,"serendipty",8,"serendipity");
            if(!"[]".equals(search.invoke(lex,"  ",5)))throw new Exception("Unexpected empty-query matches");
        }
        long modified=db.lastModified();
        try(AutoCloseable lex=(AutoCloseable)ctor.newInstance(c)){
            lookup(search,lex,"children",2,"child");
            if(modified!=db.lastModified())throw new Exception("Re-extracted dictionary on warm search");
        }
        data.putString("Dictionary","PASS");
    }
    @Override public void onCreate(Bundle b){super.onCreate(b);start();}
    @Override public void onStart(){
        Bundle data=new Bundle();
        try{
            Context c=getTargetContext();
            testDictionary(c,data);
            Bitmap image=Bitmap.createBitmap(740,520,Bitmap.Config.ARGB_8888);
            Canvas test=new Canvas(image);
            test.drawColor(Color.WHITE);
            Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
            pen.setTextSize(54);
            pen.setColor(Color.BLACK);
            String[] words={"hypothesis","innovative","regulate","adequate","strategy"};
            for(int i=0;i<words.length;i++)test.drawText(words[i],60,100+90*i,pen);
            Class<?> ml=Class.forName("com.google.mlkit.vision.text.TextRecognition");
            Class<?> opt=Class.forName("com.google.mlkit.vision.text.TextRecognizerOptionsInterface");
            Class<?> impl=Class.forName("com.google.mlkit.vision.text.latin.TextRecognizerOptions");
            Class<?> client=Class.forName("com.google.mlkit.vision.text.TextRecognizer");
            Class<?> input=Class.forName("com.google.mlkit.vision.common.InputImage");
            Object inputImage=input.getMethod("fromBitmap",Bitmap.class,int.class).invoke(null,image,0);
            Object recognizer=ml.getMethod("getClient",opt).invoke(null,impl.getField("DEFAULT_OPTIONS").get(null));
            Object task=client.getMethod("process",input).invoke(recognizer,inputImage);
            Object result=Class.forName("com.google.android.gms.tasks.Tasks")
                .getMethod("await",Class.forName("com.google.android.gms.tasks.Task"),long.class,TimeUnit.class)
                .invoke(null,task,180L,TimeUnit.SECONDS);
            String resultText=(String)result.getClass().getMethod("getText").invoke(result);
            data.putString("OCR",resultText);
            for(String expected:words)if(!resultText.contains(expected))throw new Exception("Missing "+expected);
            Class<?> gpt=Class.forName("cn.ciye.words.Gpt");
            Method get=gpt.getDeclaredMethod("getKey",Context.class);
            Method set=gpt.getDeclaredMethod("setKey",Context.class,String.class);
            get.setAccessible(true);set.setAccessible(true);
            if(get.invoke(null,c).equals("")){
                try{
                    set.invoke(null,c,"sk-test-local-only-no-network");
                    if(!get.invoke(null,c).equals("sk-test-local-only-no-network"))throw new Exception("Key mismatch");
                }finally{set.invoke(null,c,"");}
                if(!get.invoke(null,c).equals(""))throw new Exception("Key deletion failed");
                data.putString("KeyStore","PASS");
            }
            data.putString("result","PASS");
            finish(Activity.RESULT_OK,data);
        }catch(Throwable e){
            data.putString("failure",android.util.Log.getStackTraceString(e));finish(Activity.RESULT_CANCELED,data);
        }
    }
}

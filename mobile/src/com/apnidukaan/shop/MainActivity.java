package com.apnidukaan.shop;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.*;
import android.widget.*;
import android.view.*;
public final class MainActivity extends Activity {
 private static final String HOST="apni-dukaan-production.up.railway.app";
 private WebView web;
 private boolean trusted(Uri u){return "https".equalsIgnoreCase(u.getScheme())&&HOST.equalsIgnoreCase(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getUserInfo()==null;}
 @Override public void onCreate(Bundle state){super.onCreate(state);
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setFitsSystemWindows(true);
  ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);root.addView(progress,new LinearLayout.LayoutParams(-1,4));
  web=new WebView(this);root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
  WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setSupportMultipleWindows(false);
  CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebChromeClient(new WebChromeClient(){@Override public void onProgressChanged(WebView v,int n){progress.setProgress(n);progress.setVisibility(n==100?View.GONE:View.VISIBLE);}});
  web.setWebViewClient(new WebViewClient(){@Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){Uri u=r.getUrl();if(trusted(u))return false;if(r.isForMainFrame()&&r.hasGesture()&&"upi".equalsIgnoreCase(u.getScheme())&&"pay".equalsIgnoreCase(u.getHost())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception e){Toast.makeText(MainActivity.this,"No UPI app available. Scan the QR instead.",Toast.LENGTH_LONG).show();}return true;}return true;}});
  web.setDownloadListener((url,agent,disposition,mime,size)->{Uri uri=Uri.parse(url);if(!trusted(uri)||uri.getPath()==null||!uri.getPath().matches("/(admin/)?orders/[0-9]+/receipt")||!"1".equals(uri.getQueryParameter("download")))return;try{DownloadManager.Request request=new DownloadManager.Request(uri);String cookie=CookieManager.getInstance().getCookie(url);if(cookie!=null)request.addRequestHeader("Cookie",cookie);request.addRequestHeader("User-Agent",agent);request.setTitle("Apni Dukaan receipt");request.setMimeType("text/html");request.setDestinationInExternalFilesDir(this,Environment.DIRECTORY_DOWNLOADS,"receipt-"+System.currentTimeMillis()+".html");request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);((DownloadManager)getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(request);Toast.makeText(this,"Downloading receipt",Toast.LENGTH_SHORT).show();}catch(Exception e){Toast.makeText(this,"Unable to download receipt",Toast.LENGTH_LONG).show();}});
  if(state==null||web.restoreState(state)==null)web.loadUrl("https://"+HOST+"/");
 }
 @Override protected void onSaveInstanceState(Bundle b){web.saveState(b);super.onSaveInstanceState(b);}
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onDestroy(){web.destroy();super.onDestroy();}
}
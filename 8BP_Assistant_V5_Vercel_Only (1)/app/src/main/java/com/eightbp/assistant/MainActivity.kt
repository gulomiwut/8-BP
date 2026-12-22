package com.eightbp.assistant

import android.graphics.Color
import android.content.Intent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.os.Build
import android.provider.Settings
import android.webkit.CookieManager
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import android.widget.TextView
import android.webkit.WebResourceRequest
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebSettings
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : ComponentActivity() {

    private val origin=BuildConfig.ASSISTANT_BASE_URL
    private lateinit var webView: WebView
    private var waitingForOverlay = false
    private val overlayReceiver = object:BroadcastReceiver(){
        override fun onReceive(context:Context?,intent:Intent?){ publishOverlay() }
    }
    private var uploadCallback: ValueCallback<Array<Uri>>? = null

    private val imagePicker = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val callback = uploadCallback
        uploadCallback = null
        callback?.onReceiveValue(uri?.let { arrayOf(it) })
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(Build.VERSION.SDK_INT>=33)registerReceiver(overlayReceiver,IntentFilter(OverlayService.STATE_CHANGED),Context.RECEIVER_NOT_EXPORTED)
        else {
            @Suppress("DEPRECATION")
            registerReceiver(overlayReceiver,IntentFilter(OverlayService.STATE_CHANGED))
        }

        if(origin.isBlank()){
            setContentView(TextView(this).apply{
                text="8BP Assistant V5\n\nURL hosting belum dikonfigurasi.\nIsi ASSISTANT_BASE_URL di GitHub Variables dan build APK ulang."
                setTextColor(Color.WHITE);setBackgroundColor(Color.rgb(7,17,13));textSize=18f;setPadding(24,80,24,24)
            })
            return
        }
        window.statusBarColor = Color.rgb(7, 17, 13)
        window.navigationBarColor = Color.rgb(8, 19, 15)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        webView = WebView(this).apply {
            if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
                WebViewCompat.addWebMessageListener(this,"NativeOverlay",setOf(origin)){_,message,source,isMainFrame,_->
                    if(isMainFrame&&source.toString().trimEnd('/')==origin){
                        when(message.data){
                            "status"->publishOverlay()
                            "toggle"->toggleOverlay()
                            "stop"->{stopService(Intent(this@MainActivity,OverlayService::class.java));publishOverlay()}
                        }
                    }
                }
            }
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this,false)
            // Hardware acceleration is enabled at the app level and retained for Canvas/WebView.
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            setBackgroundColor(Color.rgb(7, 17, 13))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = true
                loadsImagesAutomatically = true
                javaScriptCanOpenWindowsAutomatically = false
                setSupportMultipleWindows(false)
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                textZoom = 100
                cacheMode = WebSettings.LOAD_NO_CACHE
                safeBrowsingEnabled = true
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                mediaPlaybackRequiresUserGesture = true
            }

            // Keep the local analysis screen responsive under Android memory pressure.
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view:WebView?, request:WebResourceRequest?):Boolean =
                    request?.url?.let{ !isTrusted(it) }?:true
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    // Low-overhead visual profile for the Note 40 Pro 4G.
                    view?.evaluateJavascript(
                        "document.documentElement.classList.add('android-balanced')",
                        null
                    )
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    uploadCallback?.onReceiveValue(null)
                    uploadCallback = filePathCallback
                    imagePicker.launch("image/*")
                    return true
                }
            }
        }

        setContentView(webView)
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        webView.loadUrl(origin+"/")
    }

    private fun isTrusted(uri:Uri):Boolean =
        uri.scheme=="https" && uri.port in listOf(-1,443) && uri.host==Uri.parse(origin).host
    private fun publishOverlay(message:String = "") {
        if (!::webView.isInitialized || isDestroyed) return
        val msg=JSONObject.quote(message)
        webView.evaluateJavascript("if(window.updateNativeOverlay)window.updateNativeOverlay(${OverlayService.running},$msg)",null)
    }
    private fun startOverlay(){
        Thread{
            val valid=AccountGate.hasSession(origin)
            runOnUiThread{
                if(isDestroyed)return@runOnUiThread
                if(!valid){publishOverlay("Login diperlukan; periksa sesi atau koneksi.");return@runOnUiThread}
                launchOverlay()
            }
        }.start()
    }
    private fun launchOverlay(){
        try {
            startForegroundService(Intent(this,OverlayService::class.java))
            Handler(Looper.getMainLooper()).postDelayed({publishOverlay(if(OverlayService.running) "Aktif • kalibrasi C/T/P, lalu kunci" else "Overlay gagal aktif; coba lagi")},800)
        } catch(e:Exception){publishOverlay("Tidak dapat mengaktifkan overlay")}
    }
    private fun toggleOverlay(){
        if(OverlayService.running){
            stopService(Intent(this,OverlayService::class.java))
            Handler(Looper.getMainLooper()).postDelayed({publishOverlay()},300)
        }else if(!Settings.canDrawOverlays(this)){
            waitingForOverlay=true
            try {startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:$packageName")))}
            catch(e:Exception){waitingForOverlay=false;publishOverlay("Izin overlay diperlukan")}
        }else startOverlay()
    }
    override fun onResume(){
        super.onResume()
        if(waitingForOverlay){
            waitingForOverlay=false
            if(Settings.canDrawOverlays(this))startOverlay() else publishOverlay("Izin overlay belum diberikan")
        }else publishOverlay()
    }
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        runCatching{unregisterReceiver(overlayReceiver)}
        if (::webView.isInitialized) {
            webView.apply {
                if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))WebViewCompat.removeWebMessageListener(this,"NativeOverlay")
                stopLoading()
                loadUrl("about:blank")
                clearHistory()
                removeAllViews()
                destroy()
            }
        }
        super.onDestroy()
    }
}

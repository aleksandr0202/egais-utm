package com.honer.egaiscloud

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var btnBack: LinearLayout

    private val startUrl = "https://aleksandr0202.github.io/egais-utm/"
    private val supportPhone = "tel:+79000533232"
    private val navy = Color.parseColor("#0A4B8C")

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.fitsSystemWindows = true
        root.setBackgroundColor(Color.WHITE)

        val holder = FrameLayout(this)
        holder.layoutParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        )
        root.addView(holder)

        webView = WebView(this)
        webView.setBackgroundColor(Color.WHITE)
        webView.layoutParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        )
        holder.addView(webView)

        val s = webView.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.databaseEnabled = true
        s.loadWithOverviewMode = true
        s.useWideViewPort = true
        s.javaScriptCanOpenWindowsAutomatically = true
        s.setGeolocationEnabled(true)
        s.mediaPlaybackRequiresUserGesture = false
        s.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        s.userAgentString = s.userAgentString + " EgaisCloudApp/1.1"

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                return handleExternal(url)
            }

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                return handleExternal(url ?: return false)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                updateNavState()
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) showOffline()
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
                callback?.invoke(origin, true, false)
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            requestPermissions(
                arrayOf(
                    android.Manifest.permission.ACCESS_FINE_LOCATION,
                    android.Manifest.permission.ACCESS_COARSE_LOCATION
                ), 100
            )
        }

        root.addView(buildBottomNav())
        setContentView(root)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl(startUrl)
        }
        updateNavState()
    }

    private fun buildBottomNav(): LinearLayout {
        val bar = LinearLayout(this)
        bar.orientation = LinearLayout.HORIZONTAL
        bar.setBackgroundColor(navy)
        bar.gravity = Gravity.CENTER_VERTICAL
        bar.layoutParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(64)
        )
        bar.elevation = dp(10).toFloat()

        val home = navItem(R.drawable.ic_menu_home, "Главная")
        home.setOnClickListener { webView.loadUrl(startUrl) }

        btnBack = navItem(R.drawable.ic_menu_back, "Назад")
        btnBack.setOnClickListener {
            if (webView.canGoBack()) webView.goBack()
        }

        val refresh = navItem(R.drawable.ic_menu_refresh, "Обновить")
        refresh.setOnClickListener { webView.reload() }

        val support = navItem(R.drawable.ic_menu_support, "Поддержка")
        support.setOnClickListener { callSupport() }

        bar.addView(home)
        bar.addView(btnBack)
        bar.addView(refresh)
        bar.addView(support)
        return bar
    }

    private fun navItem(iconRes: Int, label: String): LinearLayout {
        val item = LinearLayout(this)
        item.orientation = LinearLayout.VERTICAL
        item.gravity = Gravity.CENTER
        item.layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f)

        val icon = ImageView(this)
        icon.setImageResource(iconRes)
        val isz = dp(23)
        icon.layoutParams = LinearLayout.LayoutParams(isz, isz)
        item.addView(icon)

        val text = TextView(this)
        text.text = label
        text.setTextColor(Color.WHITE)
        text.textSize = 10.5f
        text.gravity = Gravity.CENTER
        val tlp = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT
        )
        tlp.topMargin = dp(2)
        text.layoutParams = tlp
        item.addView(text)

        return item
    }

    private fun updateNavState() {
        if (::btnBack.isInitialized) {
            btnBack.alpha = if (webView.canGoBack()) 1f else 0.45f
        }
    }

    private fun callSupport() {
        try {
            startActivity(Intent(Intent.ACTION_DIAL, Uri.parse(supportPhone)))
        } catch (e: Exception) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://t.me/egais_utm_support")))
            } catch (e2: Exception) {
            }
        }
    }

    private fun handleExternal(url: String): Boolean {
        val lower = url.lowercase()
        return if (lower.startsWith("tel:") || lower.startsWith("mailto:") ||
            lower.startsWith("sms:") || lower.startsWith("whatsapp:") ||
            lower.startsWith("geo:") || lower.startsWith("intent:")
        ) {
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (e: Exception) {
            }
            true
        } else {
            false
        }
    }

    private fun showOffline() {
        val html = """
            <!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>body{font-family:sans-serif;background:#0a4b8c;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:24px}
            .box{max-width:420px}h1{font-size:22px}p{opacity:.9;line-height:1.5}
            button{margin-top:20px;padding:14px 22px;border:0;border-radius:12px;background:#fff;color:#0a4b8c;font-size:16px;font-weight:600}</style></head>
            <body><div class="box"><h1>Нет подключения к интернету</h1>
            <p>Проверьте сеть и попробуйте снова. Приложению нужен интернет для приёма заявок.</p>
            <button onclick="location.href='$startUrl'">Повторить</button></div></body></html>
        """.trimIndent()
        webView.loadDataWithBaseURL(startUrl, html, "text/html", "utf-8", null)
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }
}

package com.ck3369053.smartbillbook

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import com.ck3369053.smartbillbook.R
import com.ck3369053.smartbillbook.ads.BottomBannerAdController
import com.ck3369053.smartbillbook..share.InvoiceShareController

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var bannerAdController: BottomBannerAdController
    private lateinit var invoiceShareController: InvoiceShareController

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        setTheme(R.style.Theme_SmartBillBook)
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.web_view)
        val bannerWrapper: View = findViewById(R.id.ad_banner_wrapper)
        val bannerContainer: FrameLayout = findViewById(R.id.ad_banner_container)

        bannerAdController = BottomBannerAdController(
            activity = this,
            bannerWrapper = bannerWrapper,
            bannerContainer = bannerContainer
        )
        invoiceShareController = InvoiceShareController(this)

        // Serve bundled Vite production assets over a genuine HTTPS origin so ES modules,
        // IndexedDB, root-relative icons, and camera barcode scanning work reliably on Android.
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url
                val host = uri.host.orEmpty()
                if (host == "appassets.androidplatform.net") {
                    return false
                }
                // Open WhatsApp, phone dialer, or external links in Android's native handler
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val hasCamera = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED
                if (hasCamera) {
                    request.grant(request.resources)
                } else {
                    request.deny()
                }
            }
        }

        // Expose bridge so SMART BILL BOOK hides the banner on restricted screens/modals
        webView.addJavascriptInterface(AdPlacementJsBridge(), "SmartBillBookAds")
        // Expose native PDF Sharesheet & WhatsApp PDF sharing bridge
        webView.addJavascriptInterface(InvoiceShareJsBridge(), "SmartBillBookShare")

        // AdMob policy compliance: Back button navigates normally or exits without showing ANY ad
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        // Initialize ONLY the single bottom adaptive banner after layout completes
        bannerContainer.post {
            bannerAdController.initialize()
        }

        webView.loadUrl("https://appassets.androidplatform.net/index.html")
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        bannerAdController.onConfigurationChanged()
    }

    override fun onResume() {
        super.onResume()
        bannerAdController.onResume()
    }

    override fun onPause() {
        bannerAdController.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        bannerAdController.onDestroy()
        webView.removeJavascriptInterface("SmartBillBookAds")
        webView.removeJavascriptInterface("SmartBillBookShare")
        webView.destroy()
        super.onDestroy()
    }

    private inner class AdPlacementJsBridge {
        @JavascriptInterface
        fun setBannerAllowed(allowed: Boolean, reason: String?) {
            bannerAdController.setScreenAllowed(allowed, reason)
        }
    }

    private inner class InvoiceShareJsBridge {
        @JavascriptInterface
        fun isNativeShareAvailable(): Boolean = true

        @JavascriptInterface
        fun sharePdf(
            base64Pdf: String,
            fileName: String,
            subject: String,
            message: String
        ): Boolean {
            return invoiceShareController.sharePdf(base64Pdf, fileName, subject, message)
        }

        @JavascriptInterface
        fun sharePdfToWhatsApp(
            base64Pdf: String,
            fileName: String,
            phoneNumber: String,
            subject: String,
            message: String
        ): Boolean {
            return invoiceShareController.sharePdfToWhatsApp(
                base64Pdf,
                fileName,
                phoneNumber,
                subject,
                message
            )
        }
    }
}

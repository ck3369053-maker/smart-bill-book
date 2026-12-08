package com.smartbillbook.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.util.Log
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
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import com.ck3369053.smartbillbook.R
import com.ck3369053.smartbillbook.ads.BottomBannerAdController
import java.io.File
import java.io.FileOutputStream

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var bannerAdController: BottomBannerAdController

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

        webView.addJavascriptInterface(AdPlacementJsBridge(), "SmartBillBookAds")
        webView.addJavascriptInterface(InvoiceShareJsBridge(), "SmartBillBookShare")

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

    private fun shareInvoicePdf(
        base64Pdf: String,
        fileName: String,
        subject: String,
        message: String
    ): Boolean {
        val pdfUri = writePdfAndGetUri(base64Pdf, fileName) ?: return false
        val safeName = sanitizePdfFileName(fileName)
        return launchShareOnUiThread(buildPdfChooserIntent(pdfUri, safeName, subject, message))
    }

    private fun shareInvoicePdfToWhatsApp(
        base64Pdf: String,
        fileName: String,
        phoneNumber: String,
        subject: String,
        message: String
    ): Boolean {
        val pdfUri = writePdfAndGetUri(base64Pdf, fileName) ?: return false
        val safeName = sanitizePdfFileName(fileName)
        val whatsappPackage = findInstalledWhatsAppPackage()
            ?: return launchShareOnUiThread(buildPdfChooserIntent(pdfUri, safeName, subject, message))

        val cleanedDigits = normalizePhoneDigits(phoneNumber)
        val waIntent = Intent(Intent.ACTION_SEND).apply {
            type = PDF_MIME_TYPE
            setPackage(whatsappPackage)
            putExtra(Intent.EXTRA_STREAM, pdfUri)
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, message)
            if (cleanedDigits.length >= 10) {
                putExtra("jid", "$cleanedDigits@s.whatsapp.net")
            }
            clipData = ClipData.newRawUri(safeName, pdfUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        return try {
            runOnUiThread {
                try {
                    startActivity(waIntent)
                } catch (err: Exception) {
                    Log.w(SHARE_TAG, "Direct WhatsApp share failed, opening standard share menu", err)
                    try {
                        startActivity(buildPdfChooserIntent(pdfUri, safeName, subject, message))
                    } catch (inner: Exception) {
                        Log.e(SHARE_TAG, "Fallback Sharesheet failed", inner)
                    }
                }
            }
            true
        } catch (err: Exception) {
            Log.e(SHARE_TAG, "Unable to schedule WhatsApp share intent", err)
            false
        }
    }

    private fun buildPdfChooserIntent(
        pdfUri: Uri,
        safeName: String,
        subject: String,
        message: String
    ): Intent {
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = PDF_MIME_TYPE
            putExtra(Intent.EXTRA_STREAM, pdfUri)
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, message)
            clipData = ClipData.newRawUri(safeName, pdfUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return Intent.createChooser(shareIntent, "Share Invoice PDF").apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }

    private fun launchShareOnUiThread(intent: Intent): Boolean {
        return try {
            runOnUiThread {
                try {
                    startActivity(intent)
                } catch (err: Exception) {
                    Log.e(SHARE_TAG, "Failed to start share activity", err)
                }
            }
            true
        } catch (err: Exception) {
            Log.e(SHARE_TAG, "Failed to post share activity on UI thread", err)
            false
        }
    }

    private fun writePdfAndGetUri(base64Pdf: String, fileName: String): Uri? {
        return try {
            val cleaned = base64Pdf
                .substringAfter("base64,", base64Pdf)
                .replace("\\s".toRegex(), "")
            if (cleaned.isEmpty()) return null

            val pdfBytes = Base64.decode(cleaned, Base64.DEFAULT)
            if (pdfBytes.isEmpty()) return null

            val invoicesDir = File(cacheDir, "invoices").apply {
                if (!exists()) mkdirs()
            }
            pruneOldInvoiceCache(invoicesDir)

            val safeName = sanitizePdfFileName(fileName)
            val pdfFile = File(invoicesDir, safeName)
            FileOutputStream(pdfFile).use { out ->
                out.write(pdfBytes)
                out.flush()
            }

            FileProvider.getUriForFile(
                this,
                "$packageName.fileprovider",
                pdfFile
            )
        } catch (err: Exception) {
            Log.e(SHARE_TAG, "Failed to prepare invoice PDF for sharing", err)
            null
        }
    }

    private fun pruneOldInvoiceCache(dir: File) {
        try {
            val cutoff = System.currentTimeMillis() - CACHE_TTL_MS
            dir.listFiles()?.forEach { file ->
                if (file.isFile && file.lastModified() < cutoff) {
                    file.delete()
                }
            }
        } catch (_: Exception) {
            // Non-critical cache cleanup
        }
    }

    private fun findInstalledWhatsAppPackage(): String? {
        val candidates = listOf(WHATSAPP_PACKAGE, WHATSAPP_BUSINESS_PACKAGE)
        for (pkg in candidates) {
            if (isPackageInstalled(pkg)) return pkg
        }
        return null
    }

    private fun isPackageInstalled(pkgName: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(pkgName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(pkgName, 0)
            }
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    private fun normalizePhoneDigits(phone: String): String {
        val digits = phone.filter { it.isDigit() }
        if (digits.isEmpty()) return ""
        return if (digits.length == 10) "91$digits" else digits
    }

    private fun sanitizePdfFileName(fileName: String): String {
        val trimmed = fileName.trim().ifEmpty { "Invoice.pdf" }
        val safeBase = trimmed
            .removeSuffix(".pdf")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .ifEmpty { "Invoice" }
        return "$safeBase.pdf"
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
            return shareInvoicePdf(base64Pdf, fileName, subject, message)
        }

        @JavascriptInterface
        fun sharePdfToWhatsApp(
            base64Pdf: String,
            fileName: String,
            phoneNumber: String,
            subject: String,
            message: String
        ): Boolean {
            return shareInvoicePdfToWhatsApp(
                base64Pdf,
                fileName,
                phoneNumber,
                subject,
                message
            )
        }
    }

    companion object {
        private const val SHARE_TAG = "SmartBillBookShare"
        private const val PDF_MIME_TYPE = "application/pdf"
        private const val WHATSAPP_PACKAGE = "com.whatsapp"
        private const val WHATSAPP_BUSINESS_PACKAGE = "com.whatsapp.w4b"
        private const val CACHE_TTL_MS = 24L * 60L * 60L * 1000L
    }
}

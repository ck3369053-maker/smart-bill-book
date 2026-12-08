package com.ck3369053.smartbillbook.ads

import android.app.Activity
import android.os.Build
import android.os.SystemClock
import android.util.DisplayMetrics
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.android.gms.ads.AdListener
import com.google.android.gms.ads.AdRequest
import com.google.android.gms.ads.AdSizey
import com.google.android.gms.ads.AdView
import com.google.android.gms.ads.LoadAdError
import com.google.android.gms.ads.MobileAds
import com.ck3369053.smartbillbook.BuildConfig
import com.ck3369053.smartbillbook.R
import java.util.concurrent.Executors

/**
 * Policy-compliant Google Mobile Ads controller for SMART BILL BOOK.
 *
 * Design guarantees:
 * 1. Manages ONLY ONE anchored adaptive banner ad at the bottom of the screen.
 * 2. Keeps the banner wrapper GONE whenever no ad is loaded or when the active
 *    screen/modal prohibits ads (bill creation, invoice editing, payments,
 *    customer/product entry, PDF generation, printing, GST calculations).
 * 3. Uses official Google Mobile Ads Android SDK and official Google test adaptive
 *    banner ad unit ID during development.
 * 4. Contains NO interstitial, pop-up, app-open, or back/exit ads.
 */
class BottomBannerAdController(
    private val activity: Activity,
    private val bannerWrapper: View,
    private val bannerContainer: FrameLayout
) {
    private val bgExecutor = Executors.newSingleThreadExecutor()
    private var adView: AdView? = null
    private var isSdkInitialized = false
    private var isAdLoaded = false
    private var isScreenAllowed = false
    private var currentAdWidthDp = 0
    private var lastRequestAtMs = 0L

    fun initialize() {
        bannerWrapper.visibility = View.GONE
        bgExecutor.execute {
            MobileAds.initialize(activity.applicationContext) {
                Log.d(TAG, "Google Mobile Ads SDK initialized")
                activity.runOnUiThread {
                    isSdkInitialized = true
                    if (!activity.isFinishing && !activity.isDestroyed) {
                        loadAdaptiveBannerIfNeeded()
                    }
                }
            }
        }
    }

    /**
     * Called from the WebView JS bridge whenever the active screen, modal,
     * PDF export, or print state changes.
     */
    fun setScreenAllowed(allowed: Boolean, reason: String? = null) {
        activity.runOnUiThread {
            Log.d(TAG, "setScreenAllowed=$allowed reason=${reason.orEmpty()} loaded=$isAdLoaded")
            isScreenAllowed = allowed
            updateBannerVisibility()
            if (allowed && isSdkInitialized) {
                if (adView == null) {
                    loadAdaptiveBannerIfNeeded()
                } else if (!isAdLoaded && SystemClock.elapsedRealtime() - lastRequestAtMs > RETRY_COOLDOWN_MS) {
                    lastRequestAtMs = SystemClock.elapsedRealtime()
                    adView?.loadAd(AdRequest.Builder().build())
                }
            }
        }
    }

    /** Recompute adaptive banner width on orientation or window size changes */
    fun onConfigurationChanged() {
        val nextWidthDp = computeAdWidthDp()
        if (nextWidthDp != currentAdWidthDp && isSdkInitialized) {
            destroyBanner()
            loadAdaptiveBannerIfNeeded()
        }
    }

    fun onResume() {
        adView?.resume()
    }

    fun onPause() {
        adView?.pause()
    }

    fun onDestroy() {
        destroyBanner()
        bgExecutor.shutdown()
    }

    private fun loadAdaptiveBannerIfNeeded() {
        if (adView != null || activity.isFinishing || activity.isDestroyed) return

        val adWidthDp = computeAdWidthDp()
        if (adWidthDp <= 0) return
        currentAdWidthDp = adWidthDp

        val adaptiveSize = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(
            activity,
            adWidthDp
        )

        val unitId = BuildConfig.ADMOB_BANNER_AD_UNIT_ID.ifBlank {
            activity.getString(R.string.admob_banner_ad_unit_id)
        }

        Log.d(TAG, "Loading adaptive banner widthDp=$adWidthDp unitId=$unitId")

        val banner = AdView(activity).apply {
            adUnitId = unitId
            setAdSize(adaptiveSize)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
            adListener = object : AdListener() {
                override fun onAdLoaded() {
                    Log.d(TAG, "Adaptive test banner loaded successfully")
                    isAdLoaded = true
                    updateBannerVisibility()
                }

                override fun onAdFailedToLoad(error: LoadAdError) {
                    Log.w(TAG, "Adaptive banner failed to load: code=${error.code} msg=${error.message}")
                    // Keep banner area completely hidden without disturbing layout
                    isAdLoaded = false
                    updateBannerVisibility()
                }
            }
        }

        bannerContainer.removeAllViews()
        bannerContainer.addView(banner)
        adView = banner

        lastRequestAtMs = SystemClock.elapsedRealtime()
        banner.loadAd(AdRequest.Builder().build())
    }

    private fun updateBannerVisibility() {
        val shouldShow = isAdLoaded && isScreenAllowed
        bannerWrapper.visibility = if (shouldShow) View.VISIBLE else View.GONE
        if (shouldShow) {
            adView?.resume()
            bannerWrapper.requestLayout()
        }
    }

    private fun destroyBanner() {
        isAdLoaded = false
        bannerWrapper.visibility = View.GONE
        adView?.destroy()
        adView = null
        bannerContainer.removeAllViews()
    }

    private fun computeAdWidthDp(): Int {
        val density = activity.resources.displayMetrics.density
        if (density <= 0f) return 0

        val adWidthPixels = if (bannerContainer.width > 0) {
            bannerContainer.width
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            activity.windowManager.currentWindowMetrics.bounds.width()
        } else {
            @Suppress("DEPRECATION")
            val metrics = DisplayMetrics().also {
                activity.windowManager.defaultDisplay.getMetrics(it)
            }
            metrics.widthPixels
        }

        return (adWidthPixels / density).toInt()
    }

    companion object {
        private const val TAG = "SmartBillBookAds"
        private const val RETRY_COOLDOWN_MS = 30_000L
    }
}

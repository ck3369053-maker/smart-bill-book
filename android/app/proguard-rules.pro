# Keep JavaScript bridge interface used by SMART BILL BOOK WebView
-keepclassmembers class com.smartbillbook.app.MainActivity$AdPlacementJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}

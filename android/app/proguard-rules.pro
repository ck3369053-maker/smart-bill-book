# Keep JavaScript bridge interfaces used by SMART BILL BOOK WebView
-keepclassmembers class com.smartbillbook.app.MainActivity$AdPlacementJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.smartbillbook.app.MainActivity$InvoiceShareJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.smartbillbook.app.share.InvoiceShareController { *; }

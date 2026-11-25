package com.smartbillbook.app.share

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.util.Log
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

/**
 * Handles Android native PDF sharing via FileProvider + Android Sharesheet
 * and direct WhatsApp sharing (with PDF attachment, customer number, and message).
 */
class InvoiceShareController(
    private val activity: Activity
) {
    /**
     * Write Base64 PDF to app cache and launch Android's native Sharesheet
     * so users can share the PDF file to WhatsApp, Telegram, Gmail, SMS,
     * Bluetooth, Quick Share / Nearby Share, and any other installed app.
     */
    fun sharePdf(
        base64Pdf: String,
        fileName: String,
        subject: String,
        message: String
    ): Boolean {
        val pdfUri = writePdfAndGetUri(base64Pdf, fileName) ?: return false
        val safeName = sanitizeFileName(fileName)

        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = PDF_MIME_TYPE
            putExtra(Intent.EXTRA_STREAM, pdfUri)
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, message)
            clipData = ClipData.newRawUri(safeName, pdfUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        val chooser = Intent.createChooser(shareIntent, "Share Invoice PDF").apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        return launchOnUiThread(chooser)
    }

    /**
     * Share the PDF file directly to WhatsApp (or WhatsApp Business) with
     * customer phone number and pre-filled invoice message.
     * Falls back to Android's general Sharesheet if WhatsApp is unavailable.
     */
    fun sharePdfToWhatsApp(
        base64Pdf: String,
        fileName: String,
        phoneNumber: String,
        subject: String,
        message: String
    ): Boolean {
        val pdfUri = writePdfAndGetUri(base64Pdf, fileName) ?: return false
        val safeName = sanitizeFileName(fileName)
        val whatsappPackage = findInstalledWhatsAppPackage()

        if (whatsappPackage == null) {
            return sharePdfWithUri(pdfUri, safeName, subject, message)
        }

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
            activity.runOnUiThread {
                try {
                    activity.startActivity(waIntent)
                } catch (err: Exception) {
                    Log.w(TAG, "Direct WhatsApp share failed, opening standard share menu", err)
                    val fallback = buildChooserIntent(pdfUri, safeName, subject, message)
                    try {
                        activity.startActivity(fallback)
                    } catch (inner: Exception) {
                        Log.e(TAG, "Fallback Sharesheet failed", inner)
                    }
                }
            }
            true
        } catch (err: Exception) {
            Log.e(TAG, "Unable to schedule WhatsApp share intent", err)
            false
        }
    }

    private fun sharePdfWithUri(
        pdfUri: Uri,
        safeName: String,
        subject: String,
        message: String
    ): Boolean {
        return launchOnUiThread(buildChooserIntent(pdfUri, safeName, subject, message))
    }

    private fun buildChooserIntent(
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

    private fun launchOnUiThread(intent: Intent): Boolean {
        return try {
            activity.runOnUiThread {
                try {
                    activity.startActivity(intent)
                } catch (err: Exception) {
                    Log.e(TAG, "Failed to start share activity", err)
                }
            }
            true
        } catch (err: Exception) {
            Log.e(TAG, "Failed to post share activity on UI thread", err)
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

            val invoicesDir = File(activity.cacheDir, "invoices").apply {
                if (!exists()) mkdirs()
            }
            pruneOldCacheFiles(invoicesDir)

            val safeName = sanitizeFileName(fileName)
            val pdfFile = File(invoicesDir, safeName)
            FileOutputStream(pdfFile).use { out ->
                out.write(pdfBytes)
                out.flush()
            }

            FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                pdfFile
            )
        } catch (err: Exception) {
            Log.e(TAG, "Failed to prepare invoice PDF for sharing", err)
            null
        }
    }

    private fun pruneOldCacheFiles(dir: File) {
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
            if (isPackageInstalled(pkg)) {
                return pkg
            }
        }
        return null
    }

    private fun isPackageInstalled(packageName: String): Boolean {
        return try {
            val pm = activity.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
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

    private fun sanitizeFileName(fileName: String): String {
        val trimmed = fileName.trim().ifEmpty { "Invoice.pdf" }
        val safeBase = trimmed
            .removeSuffix(".pdf")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .ifEmpty { "Invoice" }
        return "$safeBase.pdf"
    }

    companion object {
        private const val TAG = "SmartBillBookShare"
        private const val PDF_MIME_TYPE = "application/pdf"
        private const val WHATSAPP_PACKAGE = "com.whatsapp"
        private const val WHATSAPP_BUSINESS_PACKAGE = "com.whatsapp.w4b"
        private const val CACHE_TTL_MS = 24L * 60L * 60L * 1000L
    }
}

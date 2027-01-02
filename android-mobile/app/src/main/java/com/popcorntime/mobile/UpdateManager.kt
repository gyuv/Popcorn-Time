package com.popcorntime.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

object UpdateManager {

    private const val ALLOWED_PREFIX = "https://github.com/gyuv/Popcorn-Time/releases/download/"
    private val ALLOWED_HOSTS = setOf(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    )

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val cancelled = AtomicBoolean(false)

    /** Android 8+ asks once per app before it may install anything. */
    fun canInstall(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.O ||
            context.packageManager.canRequestPackageInstalls()

    fun cancel() {
        cancelled.set(true)
    }

    fun downloadAndInstallApk(
        context: Context,
        downloadUrl: String,
        onProgress: (percent: Int, label: String) -> Unit
    ): String {
        cancelled.set(false)
        if (!downloadUrl.startsWith(ALLOWED_PREFIX)) {
            return JSONObject().put("ok", false).put("error", "Unauthorized update source").toString()
        }
        if (!canInstall(context)) {
            // Some TVs lack the per-app page, so fall back to the nearest screen.
            val screens = listOf(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")),
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES),
                Intent(Settings.ACTION_SECURITY_SETTINGS),
                Intent(Settings.ACTION_SETTINGS)
            )
            for (screen in screens) {
                try {
                    context.startActivity(screen.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    break
                } catch (_: Exception) {
                }
            }
            return JSONObject()
                .put("ok", false)
                .put("needsPermission", true)
                .put("error", "Please enable 'Install unknown apps' for Popcorn-Time in Settings, then try again.")
                .toString()
        }
        return try {
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val apkFile = File(updatesDir, "Popcorn-Time-update.apk")
            if (apkFile.exists()) apkFile.delete()

            val req = Request.Builder()
                .url(downloadUrl)
                .header("User-Agent", "Popcorn-Time-AndroidMobile")
                .build()

            client.newCall(req).execute().use { res ->
                val finalHost = res.request.url.host.lowercase()
                if (!res.request.isHttps || finalHost !in ALLOWED_HOSTS) {
                    return JSONObject().put("ok", false).put("error", "Untrusted redirect host: $finalHost").toString()
                }
                if (!res.isSuccessful) {
                    return JSONObject().put("ok", false).put("error", "Download failed: HTTP ${res.code}").toString()
                }
                val body = res.body ?: return JSONObject().put("ok", false).put("error", "Empty response").toString()
                val total = body.contentLength()
                val buf = ByteArray(16384)
                var readTotal = 0L

                body.byteStream().use { input ->
                    FileOutputStream(apkFile).use { out ->
                        while (true) {
                            if (cancelled.get()) {
                                apkFile.delete()
                                return JSONObject().put("ok", false).put("error", "Cancelled").toString()
                            }
                            val n = input.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                            readTotal += n
                            val pct = if (total > 0) ((readTotal * 100L) / total).toInt().coerceIn(0, 100) else 0
                            val mb = String.format("%.1f MB", readTotal / (1024.0 * 1024.0))
                            onProgress(pct, "Downloading APK ($mb)…")
                        }
                    }
                }
            }

            onProgress(100, "Launching installer…")
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                apkFile
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(intent)
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "Update failed").toString()
        }
    }
}

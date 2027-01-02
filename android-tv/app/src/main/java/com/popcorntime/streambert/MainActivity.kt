package com.popcorntime.streambert

import androidx.activity.result.contract.ActivityResultContracts
import android.widget.Toast
import android.webkit.ValueCallback
import android.provider.MediaStore
import android.os.Environment
import android.os.Build
import android.content.pm.PackageManager
import android.content.ContentValues
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.StateListDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    // File picker for <input type="file">, used by Settings > Import Backup.
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private val filePicker = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileChooserCallback?.onReceiveValue(uri?.let { arrayOf(it) })
        fileChooserCallback = null
    }

    private lateinit var rootContainer: FrameLayout
    private lateinit var mainWebView: WebView
    private lateinit var playerWebView: WebView
    private lateinit var fullscreenContainer: FrameLayout
    private lateinit var playerOsdView: TextView
    private lateinit var playerHudBar: LinearLayout
    private lateinit var hudResumeBtn: Button

    private val httpProxyClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(true)
            .build()
    }

    private fun proxyWebRequest(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url.toString()
        val host = request.url.host?.lowercase() ?: return null
        if (host == "appassets.androidplatform.net" || host == "localhost" || host == "127.0.0.1") {
            return null
        }
        val scheme = request.url.scheme?.lowercase() ?: return null
        if (scheme != "https" && scheme != "http") return null

        val method = request.method.uppercase()
        if (method == "OPTIONS") {
            val corsHeaders = mapOf(
                "Access-Control-Allow-Origin" to "*",
                "Access-Control-Allow-Methods" to "GET, POST, PUT, DELETE, OPTIONS",
                "Access-Control-Allow-Headers" to "*",
                "Access-Control-Max-Age" to "86400"
            )
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                204,
                "No Content",
                corsHeaders,
                ByteArrayInputStream(ByteArray(0))
            )
        }
        if (method != "GET" && method != "HEAD") return null

        val pathLower = (request.url.path ?: "").lowercase()
        if (pathLower.endsWith(".mp4") || pathLower.endsWith(".mkv") || pathLower.endsWith(".webm") || pathLower.endsWith(".ts")) {
            return null
        }

        return try {
            val reqBuilder = Request.Builder().url(url)
            if (method == "HEAD") reqBuilder.head() else reqBuilder.get()
            request.requestHeaders?.forEach { (k, v) ->
                val kl = k.lowercase()
                if (kl != "host" && kl != "connection" && kl != "content-length" && kl != "accept-encoding" && kl != "origin" && kl != "referer") {
                    reqBuilder.header(k, v)
                }
            }
            httpProxyClient.newCall(reqBuilder.build()).execute().use { res ->
                val contentType = res.body?.contentType()
                val mimeType = contentType?.let { "${it.type}/${it.subtype}" }
                    ?: when {
                        pathLower.endsWith(".png") -> "image/png"
                        pathLower.endsWith(".jpg") || pathLower.endsWith(".jpeg") -> "image/jpeg"
                        pathLower.endsWith(".webp") -> "image/webp"
                        pathLower.endsWith(".svg") -> "image/svg+xml"
                        else -> "application/json"
                    }
                val charset = contentType?.charset()?.name()
                val headers = LinkedHashMap<String, String>()
                for (i in 0 until res.headers.size) {
                    val name = res.headers.name(i)
                    val nl = name.lowercase()
                    if (nl != "content-encoding" &&
                        nl != "transfer-encoding" &&
                        nl != "content-length" &&
                        !nl.startsWith("access-control-allow-")
                    ) {
                        headers[name] = res.headers.value(i)
                    }
                }
                headers["Access-Control-Allow-Origin"] = "*"
                headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
                headers["Access-Control-Allow-Headers"] = "*"

                val bytes = if (method == "HEAD" || res.code == 204 || res.code == 304) {
                    ByteArray(0)
                } else {
                    res.body?.bytes() ?: ByteArray(0)
                }
                val reason = res.message.ifBlank { if (res.isSuccessful) "OK" else "Error" }
                WebResourceResponse(
                    mimeType,
                    charset,
                    res.code,
                    reason,
                    headers,
                    ByteArrayInputStream(bytes)
                )
            }
        } catch (e: Exception) {
            Log.e("PopcornTV", "OkHttp proxy failed for $url: ${e.javaClass.simpleName}: ${e.message}")
            null
        }
    }

    private fun patchEmbedJsForOldWebView(js: String): String {
        return js.replace(
            Regex("([A-Za-z_\\$][A-Za-z0-9_\\$]*)\\.setPointerCapture\\?\\.\\("),
            "$1.setPointerCapture&&$1.setPointerCapture("
        )
    }

    private fun proxyPlayerRequest(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url.toString()
        val host = request.url.host?.lowercase() ?: return null
        if (host == "appassets.androidplatform.net" || host == "localhost" || host == "127.0.0.1") {
            return null
        }
        val scheme = request.url.scheme?.lowercase() ?: return null
        if (scheme != "https" && scheme != "http") return null

        val method = request.method.uppercase()
        val reqOrigin = request.requestHeaders?.get("Origin")
            ?: request.requestHeaders?.get("origin")
        if (method == "OPTIONS") {
            val corsHeaders = mapOf(
                "Access-Control-Allow-Origin" to (reqOrigin ?: "*"),
                "Access-Control-Allow-Methods" to "GET, POST, PUT, DELETE, OPTIONS",
                "Access-Control-Allow-Headers" to "*",
                "Access-Control-Allow-Credentials" to "true",
                "Access-Control-Max-Age" to "86400"
            )
            return WebResourceResponse(
                "text/plain",
                "utf-8",
                204,
                "No Content",
                corsHeaders,
                ByteArrayInputStream(ByteArray(0))
            )
        }
        if (method != "GET" && method != "HEAD") return null

        val pathLower = (request.url.path ?: "").lowercase()
        if (pathLower.endsWith(".mp4") || pathLower.endsWith(".mkv") || pathLower.endsWith(".webm") || pathLower.endsWith(".ts")) {
            return null
        }
        val isVidriftHost = host == "embed.vidrift.net" || host.endsWith(".vidrift.net")
        val isJsPath = pathLower.endsWith(".js")
        val isNativeCookieEmbed =
            host == "bysebuho.com" || host.endsWith(".bysebuho.com") ||
            host == "voe.sx" || host.endsWith(".voe.sx") ||
            host == "luluvdo.com" || host.endsWith(".luluvdo.com") ||
            host == "lulustream.com" || host.endsWith(".lulustream.com") ||
            host == "freudx.xyz" || host.endsWith(".freudx.xyz") ||
            host == "koreanpornmovie.com" || host.endsWith(".koreanpornmovie.com") ||
            host == "koreanporn.stream" || host.endsWith(".koreanporn.stream")
        if (isNativeCookieEmbed) return null
        // Keep embed.vidrift.net HTML/API on WebView's own cookie stack (already TLS-compatible),
        // while patching its .js scripts for Chrome 66 and proxying external CDNs via OkHttp.
        if (isVidriftHost && !isJsPath) return null

        return try {
            val reqBuilder = Request.Builder().url(url)
            if (method == "HEAD") reqBuilder.head() else reqBuilder.get()
            var hasCookie = false
            request.requestHeaders?.forEach { (k, v) ->
                val kl = k.lowercase()
                if (kl != "host" && kl != "connection" && kl != "content-length" && kl != "accept-encoding") {
                    if (kl == "cookie") hasCookie = true
                    reqBuilder.header(k, v)
                }
            }
            if (!hasCookie) {
                val cmCookie = try { CookieManager.getInstance().getCookie(url) } catch (_: Exception) { null }
                if (!cmCookie.isNullOrBlank()) reqBuilder.header("Cookie", cmCookie)
            }
            val res = httpProxyClient.newCall(reqBuilder.build()).execute()
            val contentType = res.body?.contentType()
            val mimeType = contentType?.let { "${it.type}/${it.subtype}" }
                ?: when {
                    isJsPath -> "application/javascript"
                    pathLower.endsWith(".m3u8") -> "application/vnd.apple.mpegurl"
                    pathLower.endsWith(".ts") -> "video/mp2t"
                    pathLower.endsWith(".vtt") -> "text/vtt"
                    pathLower.endsWith(".srt") -> "text/plain"
                    pathLower.endsWith(".css") -> "text/css"
                    pathLower.endsWith(".png") -> "image/png"
                    pathLower.endsWith(".jpg") || pathLower.endsWith(".jpeg") -> "image/jpeg"
                    else -> "application/octet-stream"
                }
            val charset = contentType?.charset()?.name() ?: if (isJsPath) "utf-8" else null
            val headers = LinkedHashMap<String, String>()
            for (i in 0 until res.headers.size) {
                val name = res.headers.name(i)
                val nl = name.lowercase()
                if (nl == "set-cookie") {
                    try { CookieManager.getInstance().setCookie(url, res.headers.value(i)) } catch (_: Exception) {}
                }
                if (nl != "content-encoding" &&
                    nl != "transfer-encoding" &&
                    nl != "content-length" &&
                    !nl.startsWith("access-control-allow-")
                ) {
                    headers[name] = res.headers.value(i)
                }
            }
            headers["Access-Control-Allow-Origin"] = reqOrigin ?: "*"
            headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
            headers["Access-Control-Allow-Headers"] = "*"
            headers["Access-Control-Allow-Credentials"] = "true"

            val reason = res.message.ifBlank { if (res.isSuccessful) "OK" else "Error" }
            if (isVidriftHost && isJsPath && method == "GET") {
                val rawJs = res.use { it.body?.string() ?: "" }
                val patched = patchEmbedJsForOldWebView(rawJs)
                WebResourceResponse(
                    "application/javascript",
                    "utf-8",
                    res.code,
                    reason,
                    headers,
                    ByteArrayInputStream(patched.toByteArray(Charsets.UTF_8))
                )
            } else if (method == "HEAD" || res.code == 204 || res.code == 304) {
                res.close()
                WebResourceResponse(mimeType, charset, res.code, reason, headers, ByteArrayInputStream(ByteArray(0)))
            } else {
                val stream = res.body?.byteStream() ?: ByteArrayInputStream(ByteArray(0))
                WebResourceResponse(mimeType, charset, res.code, reason, headers, stream)
            }
        } catch (e: Exception) {
            Log.e("PopcornTV-Player", "OkHttp player proxy failed for $url: ${e.javaClass.simpleName}: ${e.message}")
            null
        }
    }
    private lateinit var hudButtons: List<Button>
    private lateinit var playerCursorView: View
    private var customView: View? = null
    private var customViewCallback: WebChromeClient.CustomViewCallback? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private val bgExecutor = Executors.newCachedThreadPool()

    private var playerVisible = false
    private var lastPlayerUrl = "about:blank"
    @Volatile
    private var textInputFocused = false
    @Volatile
    private var preferredAudioLang: String = "tamil"
    private var currentPlayerProviderId: String = "vidrift"

    private val streamingProviders = listOf(
        "afterlight" to "Afterlight (Auto Failover)",
        "kpm" to "KPM (CC Consolidated)",
        "vidrift" to "Vidrift (Multi Lang, Anime)",
        "vidsrc" to "VidSrc",
        "vidfast" to "Vidfast",
        "vidlove" to "Vidlove",
        "aether" to "Aether (Multi Lang)",
        "vidnest" to "Vidnest (Anime)",
        "devideosrc" to "DeVideoSrc (DE)",
        "frembed" to "Frembed (FR)",
        "kinohub" to "KinoHub (RU)"
    )

    private val afterlightSubServers = listOf(
        "afterlight:vidora" to "Vidora (Primary)",
        "afterlight:cinesrc" to "CineSrc (Fast)",
        "afterlight:nxsha" to "Nxsha (Multi)",
        "afterlight:nitro" to "Nitro (Multi Lang)",
        "afterlight:moviemaster" to "MovieMaster (ES / Multi)",
        "afterlight:embedmovies" to "EmbedMovies (PT-BR)",
        "afterlight:anicloud" to "AniCloud (FR)"
    )

    private lateinit var trackMenuOverlay: LinearLayout
    private lateinit var trackMenuScroll: ScrollView
    private lateinit var trackMenuList: LinearLayout
    private var trackMenuVisible = false
    private val trackMenuButtons = mutableListOf<Button>()
    private var trackMenuFocusIdx = 0

    private var uiDpadInFlight = false
    private var uiDpadSentAtMs = 0L
    private var lastUiDpadDir = ""

    private var cursorMode = false
    private var hudBarVisible = false
    private var hudFocusIdx = 0
    private var cursorX = 0f
    private var cursorY = 0f
    private val hideOsdRunnable = Runnable {
        if (!cursorMode) {
            playerOsdView.visibility = View.GONE
        }
    }

    private fun dp(v: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        v.toFloat(),
        resources.displayMetrics
    ).toInt()

    private fun makeHudBtnBg(primary: Boolean): StateListDrawable {
        val normal = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            setColor(if (primary) Color.parseColor("#FFBF47") else Color.parseColor("#232326"))
            setStroke(dp(1), Color.parseColor("#44FFFFFF"))
        }
        val focused = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            setColor(if (primary) Color.parseColor("#FFC256") else Color.parseColor("#303034"))
            setStroke(dp(3), Color.WHITE)
        }
        return StateListDrawable().apply {
            addState(intArrayOf(android.R.attr.state_focused), focused)
            addState(intArrayOf(android.R.attr.state_pressed), focused)
            addState(intArrayOf(), normal)
        }
    }

    private fun makeHudButton(label: String, primary: Boolean, onClick: () -> Unit): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextColor(if (primary) Color.parseColor("#191308") else Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            background = makeHudBtnBg(primary)
            setPadding(dp(18), dp(10), dp(18), dp(10))
            isFocusable = true
            isFocusableInTouchMode = true
            setOnClickListener { onClick() }
        }
    }

    private fun showOsd(text: String, sticky: Boolean = false) {
        mainHandler.removeCallbacks(hideOsdRunnable)
        playerOsdView.text = text
        playerOsdView.visibility = View.VISIBLE
        playerOsdView.bringToFront()
        if (!sticky) {
            mainHandler.postDelayed(hideOsdRunnable, 1600)
        }
    }

    private fun updateHudFocusVisuals() {
        for (i in hudButtons.indices) {
            val btn = hudButtons[i]
            val isPrimary = (i == 0)
            val isFocused = (i == hudFocusIdx)
            btn.setTextColor(if (isPrimary) Color.parseColor("#191308") else Color.WHITE)
            btn.background = GradientDrawable().apply {
                cornerRadius = dp(10).toFloat()
                setColor(
                    when {
                        isPrimary && isFocused -> Color.parseColor("#FFC256")
                        isPrimary -> Color.parseColor("#FFBF47")
                        isFocused -> Color.parseColor("#303034")
                        else -> Color.parseColor("#232326")
                    }
                )
                setStroke(dp(if (isFocused) 3 else 1), if (isFocused) Color.WHITE else Color.parseColor("#44FFFFFF"))
            }
        }
        hudButtons.getOrNull(hudFocusIdx)?.requestFocus()
    }

    private fun showPlayerHudBar() {
        hudBarVisible = true
        hudFocusIdx = 0
        playerHudBar.visibility = View.VISIBLE
        playerHudBar.bringToFront()
        updateHudFocusVisuals()
    }

    private fun hidePlayerHudBar() {
        hudBarVisible = false
        playerHudBar.visibility = View.GONE
        if (playerVisible) {
            (customView ?: playerWebView).requestFocus()
        }
    }

    private fun normalizeAudioPref(raw: String?): String {
        return when (raw?.trim()?.lowercase()) {
            "english", "en", "eng" -> "english"
            else -> "tamil"
        }
    }

    private fun enterCursorMode() {
        hidePlayerHudBar()
        hideTrackMenu()
        cursorMode = true
        val w = rootContainer.width.coerceAtLeast(1)
        val h = rootContainer.height.coerceAtLeast(1)
        cursorX = w * 0.5f
        cursorY = h * 0.5f
        updateCursorPosition()
        playerCursorView.visibility = View.VISIBLE
        playerCursorView.bringToFront()
        playerWebView.evaluateJavascript(
            "(function(){var p=document.getElementById('player');if(p){p.classList.remove('idle');p.classList.add('controls-visible');}if(!window.__ptCursorKeep){window.__ptCursorKeep=setInterval(function(){var p=document.getElementById('player');if(p){p.classList.remove('idle');p.classList.add('controls-visible');}},400);}})();",
            null
        )
        dispatchCursorHover()
        showOsd("Player Cursor · D-Pad: Move · OK: Click · Back: Exit", sticky = false)
    }

    private fun exitCursorMode() {
        cursorMode = false
        playerCursorView.visibility = View.GONE
        playerWebView.evaluateJavascript(
            "(function(){if(window.__ptCursorKeep){clearInterval(window.__ptCursorKeep);window.__ptCursorKeep=null;}})();",
            null
        )
        mainHandler.removeCallbacks(hideOsdRunnable)
        playerOsdView.visibility = View.GONE
        if (playerVisible) {
            (customView ?: playerWebView).requestFocus()
        }
    }

    private fun hideTrackMenu() {
        trackMenuVisible = false
        trackMenuOverlay.visibility = View.GONE
    }

    private fun updateTrackMenuFocusVisuals() {
        for (i in trackMenuButtons.indices) {
            val btn = trackMenuButtons[i]
            val focused = (i == trackMenuFocusIdx)
            val isActiveTrack = btn.tag == true
            btn.setTextColor(if (focused) Color.parseColor("#191308") else Color.WHITE)
            btn.background = GradientDrawable().apply {
                cornerRadius = dp(8).toFloat()
                setColor(
                    when {
                        focused -> Color.parseColor("#FFBF47")
                        isActiveTrack -> Color.parseColor("#2C2C30")
                        else -> Color.parseColor("#19191C")
                    }
                )
                setStroke(
                    dp(if (focused) 2 else 1),
                    if (focused) Color.WHITE else Color.parseColor("#33FFFFFF")
                )
            }
        }
        val focusedBtn = trackMenuButtons.getOrNull(trackMenuFocusIdx)
        if (focusedBtn != null) {
            focusedBtn.requestFocus()
            trackMenuScroll.post {
                val top = focusedBtn.top - dp(40)
                trackMenuScroll.smoothScrollTo(0, top.coerceAtLeast(0))
            }
        }
    }

    private fun openTrackMenu() {
        hidePlayerHudBar()
        val js = """
            (function(){
              window.__ptTrackSnapshot = null;
              function onMsg(ev){
                var d = ev && ev.data;
                if (d && d.type === 'vidrift:state') {
                  window.__ptTrackSnapshot = {
                    mode: 'vidrift',
                    audio: String(d.audio != null ? d.audio : ''),
                    audios: Array.isArray(d.audios) ? d.audios : [],
                    subtitle: String(d.subtitle != null ? d.subtitle : 'off'),
                    subtitles: Array.isArray(d.subtitles) ? d.subtitles : [],
                    source: String(d.source != null ? d.source : ''),
                    sources: Array.isArray(d.sources) ? d.sources : [],
                    server: String(d.server != null ? d.server : ''),
                    servers: Array.isArray(d.servers) ? d.servers : [],
                    quality: String(d.quality != null ? d.quality : 'auto'),
                    qualities: Array.isArray(d.qualities) ? d.qualities : []
                  };
                  window.removeEventListener('message', onMsg);
                }
              }
              window.addEventListener('message', onMsg);
              try { window.postMessage({ type: 'vidrift:get-state' }, '*'); } catch(e) {}
              setTimeout(function(){ window.removeEventListener('message', onMsg); }, 450);
              return true;
            })();
        """.trimIndent()
        playerWebView.evaluateJavascript(js, null)
        mainHandler.postDelayed({
            if (!playerVisible) return@postDelayed
            val readJs = """
                (function(){
                  if (window.__ptTrackSnapshot) return JSON.stringify(window.__ptTrackSnapshot);
                  var v = $findVideoJs;
                  var audios = [], activeAudio = '0';
                  var subs = [{ value: 'off', label: 'Off' }], activeSub = 'off';
                  if (v && v.audioTracks && v.audioTracks.length) {
                    for (var i = 0; i < v.audioTracks.length; i++) {
                      var at = v.audioTracks[i];
                      if (at.enabled) activeAudio = String(i);
                      audios.push({ value: String(i), label: at.label || at.language || ('Track ' + (i + 1)) });
                    }
                  }
                  if (v && v.textTracks && v.textTracks.length) {
                    for (var j = 0; j < v.textTracks.length; j++) {
                      var tt = v.textTracks[j];
                      if (tt.mode === 'showing') activeSub = String(j);
                      subs.push({ value: String(j), label: tt.label || tt.language || ('Subtitle ' + (j + 1)) });
                    }
                  }
                  return JSON.stringify({ mode: 'native', audio: activeAudio, audios: audios, subtitle: activeSub, subtitles: subs });
                })();
            """.trimIndent()
            playerWebView.evaluateJavascript(readJs) { raw ->
                renderTrackMenu(raw)
            }
        }, 420)
    }

    private fun renderTrackMenu(raw: String?) {
        trackMenuList.removeAllViews()
        trackMenuButtons.clear()
        trackMenuFocusIdx = 0

        val decoded = try {
            val unquoted = if (raw != null && raw.startsWith("\"")) JSONObject("{\"v\":$raw}").getString("v") else (raw ?: "{}")
            JSONObject(unquoted)
        } catch (_: Exception) {
            JSONObject()
        }

        val mode = decoded.optString("mode", "native")
        val curAudio = decoded.optString("audio", "")
        val audios = decoded.optJSONArray("audios") ?: JSONArray()
        val curSub = decoded.optString("subtitle", "off")
        val subs = decoded.optJSONArray("subtitles") ?: JSONArray()
        val curSource = decoded.optString("source", "")
        val sources = decoded.optJSONArray("sources") ?: JSONArray()
        val curServer = decoded.optString("server", "")
        val servers = decoded.optJSONArray("servers") ?: JSONArray()
        val curQuality = decoded.optString("quality", "auto")
        val qualities = decoded.optJSONArray("qualities") ?: JSONArray()

        fun addSectionTitle(title: String) {
            trackMenuList.addView(TextView(this).apply {
                text = title
                setTextColor(Color.parseColor("#9DA3B4"))
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                setPadding(dp(4), dp(10), dp(4), dp(4))
            })
        }

        fun addTrackBtn(label: String, active: Boolean, onPick: () -> Unit) {
            val btn = Button(this).apply {
                text = if (active) "✓  $label" else "    $label"
                tag = active
                isAllCaps = false
                gravity = Gravity.START or Gravity.CENTER_VERTICAL
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                setPadding(dp(14), dp(9), dp(14), dp(9))
                isFocusable = true
                isFocusableInTouchMode = true
                setOnClickListener { onPick() }
            }
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(6)
            }
            trackMenuButtons.add(btn)
            trackMenuList.addView(btn, lp)
        }

        addSectionTitle("STREAMING PROVIDERS (Switch Server)")
        addTrackBtn("Next server (find automatically)", false) {
            hideTrackMenu()
            emitToMain("switch-provider", JSONObject.quote("__next__"))
            showOsd("Finding the next server…")
        }
        val isAfterlightActive = currentPlayerProviderId == "afterlight" || currentPlayerProviderId.startsWith("afterlight:")
        for ((provId, provLabel) in streamingProviders) {
            val active = if (provId == "afterlight") isAfterlightActive else provId == currentPlayerProviderId
            addTrackBtn(provLabel, active) {
                hideTrackMenu()
                currentPlayerProviderId = provId
                emitToMain("switch-provider", JSONObject.quote(provId))
                showOsd("Switching to $provLabel…")
            }
        }

        if (isAfterlightActive) {
            addSectionTitle("AFTERLIGHT SERVERS (Auto-Failover)")
            for ((subId, subLabel) in afterlightSubServers) {
                val active = subId == currentPlayerProviderId ||
                    (currentPlayerProviderId == "afterlight" && subId == "afterlight:vidora")
                addTrackBtn(subLabel, active) {
                    hideTrackMenu()
                    currentPlayerProviderId = subId
                    emitToMain("switch-provider", JSONObject.quote(subId))
                    showOsd("Afterlight → $subLabel")
                }
            }
        }

        addSectionTitle("AUDIO LANGUAGE")
        if (audios.length() == 0) {
            addSectionTitle("Single audio track on current server")
        } else {
            for (i in 0 until audios.length()) {
                val obj = audios.optJSONObject(i) ?: continue
                val valStr = obj.optString("value", i.toString())
                val lbl = obj.optString("label", "Track ${i + 1}")
                addTrackBtn(lbl, valStr == curAudio) {
                    applyTrackSelection("audio", mode, valStr, lbl)
                }
            }
        }

        if (sources.length() > 1) {
            addSectionTitle("SOURCES / DUB STREAMS")
            for (i in 0 until sources.length()) {
                val obj = sources.optJSONObject(i) ?: continue
                val valStr = obj.optString("value", i.toString())
                val lbl = obj.optString("label", "Source ${i + 1}")
                addTrackBtn(lbl, valStr == curSource) {
                    applyTrackSelection("source", mode, valStr, lbl)
                }
            }
        }

        if (servers.length() > 1) {
            addSectionTitle("SERVER / MIRROR (Try Orion for Tamil / English)")
            for (i in 0 until servers.length()) {
                val obj = servers.optJSONObject(i) ?: continue
                val valStr = obj.optString("value", "")
                if (valStr.isBlank()) continue
                val state = obj.optString("state", "")
                val rawLbl = obj.optString("label", valStr)
                val lbl = if (state.isNotBlank()) "$rawLbl ($state)" else rawLbl
                addTrackBtn(lbl, valStr == curServer) {
                    applyTrackSelection("server", mode, valStr, rawLbl)
                }
            }
        }

        addSectionTitle("SUBTITLES")
        if (subs.length() == 0) {
            addSectionTitle("No subtitle tracks detected")
        } else {
            for (i in 0 until subs.length()) {
                val obj = subs.optJSONObject(i) ?: continue
                val valStr = obj.optString("value", "off")
                val lbl = obj.optString("label", valStr)
                addTrackBtn(lbl, valStr == curSub) {
                    applyTrackSelection("subtitle", mode, valStr, lbl)
                }
            }
        }

        if (qualities.length() > 1) {
            addSectionTitle("QUALITY")
            for (i in 0 until qualities.length()) {
                val obj = qualities.optJSONObject(i) ?: continue
                val valStr = obj.optString("value", "auto")
                val lbl = obj.optString("label", valStr)
                addTrackBtn(lbl, valStr == curQuality) {
                    applyTrackSelection("quality", mode, valStr, lbl)
                }
            }
        }

        addSectionTitle("MORE CONTROLS")
        addTrackBtn("Open Player Cursor", false) {
            hideTrackMenu()
            enterCursorMode()
        }
        addTrackBtn("Close", false) {
            hideTrackMenu()
            evalVideoControl("if(v&&v.paused)v.play();")
            (customView ?: playerWebView).requestFocus()
        }

        trackMenuVisible = true
        trackMenuOverlay.visibility = View.VISIBLE
        trackMenuOverlay.bringToFront()
        updateTrackMenuFocusVisuals()
    }

    private val vidriftDomHelperJs = """
        window.__ptVidriftDomSet = function(kind, val) {
          var vStr = String(val);
          var i, list;
          if (kind === 'subtitle') {
            try { localStorage.setItem('vidrift:sub-lang', vStr); } catch(e) {}
            list = document.querySelectorAll('#subtitlesPanel [data-sub]');
            for (i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-sub') === vStr) { list[i].click(); return true; }
            }
          } else if (kind === 'audio') {
            list = document.querySelectorAll('#settingsPanel [data-audio]');
            for (i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-audio') === vStr) { list[i].click(); return true; }
            }
          } else if (kind === 'quality') {
            list = document.querySelectorAll('#settingsPanel [data-quality]');
            for (i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-quality') === vStr) { list[i].click(); return true; }
            }
          } else if (kind === 'server') {
            list = document.querySelectorAll('#serverPanel [data-provider], #prerollRail [data-provider]');
            for (i = 0; i < list.length; i++) {
              if (list[i].getAttribute('data-provider') === vStr) { list[i].click(); return true; }
            }
          }
          var btnId = (kind === 'audio' || kind === 'subtitle') ? 'lbSubs' : 'lbQuality';
          var attr = kind === 'audio' ? 'data-a' : kind === 'subtitle' ? 'data-s' : kind === 'quality' ? 'data-q' : kind === 'server' ? 'data-p' : 'data-i';
          var menuBtn = document.getElementById(btnId);
          if (menuBtn) {
            var st = document.getElementById('__pt_hide_lb');
            if (!st) {
              st = document.createElement('style');
              st.id = '__pt_hide_lb';
              st.textContent = '.lb-menu.pt-hide{opacity:0!important;pointer-events:none!important;transition:none!important;}';
              (document.head || document.documentElement).appendChild(st);
            }
            var menus = document.querySelectorAll('.lb-menu');
            for (i = 0; i < menus.length; i++) menus[i].classList.add('pt-hide');
            if (!menuBtn.classList.contains('active')) menuBtn.click();
            var picked = false;
            var items = document.querySelectorAll('.lb-menu [' + attr + ']');
            for (i = 0; i < items.length; i++) {
              if (items[i].getAttribute(attr) === vStr) { items[i].click(); picked = true; break; }
            }
            if (menuBtn.classList.contains('active')) menuBtn.click();
            for (i = 0; i < menus.length; i++) menus[i].classList.remove('pt-hide');
            if (picked) return true;
          }
          return false;
        };
    """.trimIndent()

    private fun applyTrackSelection(kind: String, mode: String, value: String, label: String) {
        val qVal = JSONObject.quote(value)
        val qLbl = JSONObject.quote(label)
        val js = when (kind) {
            "audio" -> """
                (function(){
                  window.__ptUserAudioPicked = true;
                  var lbl = $qLbl;
                  var cleanName = String(lbl || '').split(' · ')[0].trim();
                  try {
                    if (cleanName && !/^original$/i.test(cleanName)) {
                      localStorage.setItem('vidrift:audio-lang', cleanName);
                      localStorage.setItem('vidrift:orion:dub', cleanName);
                    }
                  } catch(e) {}
                  if (${JSONObject.quote(mode)} === 'vidrift') {
                    $vidriftDomHelperJs
                    if (!window.__ptVidriftDomSet('audio', $qVal)) {
                      window.postMessage({ type: 'vidrift:set', audio: $qVal }, '*');
                    }
                  } else {
                    var v = $findVideoJs;
                    var idx = parseInt($qVal, 10);
                    if (v && v.audioTracks && isFinite(idx)) {
                      for (var i = 0; i < v.audioTracks.length; i++) v.audioTracks[i].enabled = (i === idx);
                    }
                  }
                })();
            """.trimIndent()
            "source" -> """
                (function(){
                  window.__ptUserAudioPicked = true;
                  $vidriftDomHelperJs
                  if (!window.__ptVidriftDomSet('source', $qVal)) {
                    window.postMessage({ type: 'vidrift:set', source: $qVal }, '*');
                  }
                })();
            """.trimIndent()
            "server" -> """
                (function(){
                  window.__ptUserServerPicked = true;
                  $vidriftDomHelperJs
                  if (!window.__ptVidriftDomSet('server', $qVal)) {
                    window.postMessage({ type: 'vidrift:set', server: $qVal }, '*');
                  }
                })();
            """.trimIndent()
            "quality" -> """
                (function(){
                  window.__ptUserQualityPicked = true;
                  $vidriftDomHelperJs
                  if (!window.__ptVidriftDomSet('quality', $qVal)) {
                    window.postMessage({ type: 'vidrift:set', quality: $qVal }, '*');
                  }
                })();
            """.trimIndent()
            else -> """
                (function(){
                  if (${JSONObject.quote(mode)} === 'vidrift') {
                    $vidriftDomHelperJs
                    if (!window.__ptVidriftDomSet('subtitle', $qVal)) {
                      window.postMessage({ type: 'vidrift:set', subtitle: $qVal }, '*');
                    }
                  } else {
                    var v = $findVideoJs;
                    var val = $qVal;
                    if (v && v.textTracks) {
                      for (var i = 0; i < v.textTracks.length; i++) {
                        v.textTracks[i].mode = (val !== 'off' && String(i) === val) ? 'showing' : 'disabled';
                      }
                    }
                  }
                })();
            """.trimIndent()
        }
        playerWebView.evaluateJavascript(js, null)
        hideTrackMenu()
        evalVideoControl("if(v&&v.paused)v.play();")
        (customView ?: playerWebView).requestFocus()
        val osdLabel = when (kind) {
            "audio" -> "🔊 Audio: $label"
            "source" -> "🎬 Source: $label"
            "server" -> "🌐 Server: $label"
            "quality" -> "📺 Quality: $label"
            else -> "💬 Subtitles: $label"
        }
        showOsd(osdLabel)
    }

    private fun hideAllPlayerOverlays() {
        cursorMode = false
        hudBarVisible = false
        trackMenuVisible = false
        playerCursorView.visibility = View.GONE
        playerHudBar.visibility = View.GONE
        trackMenuOverlay.visibility = View.GONE
        mainHandler.removeCallbacks(hideOsdRunnable)
        playerOsdView.visibility = View.GONE
    }

    private fun updateCursorPosition() {
        val half = dp(13).toFloat()
        playerCursorView.translationX = cursorX - half
        playerCursorView.translationY = cursorY - half
    }

    private fun dispatchCursorHover() {
        val target: View = customView ?: playerWebView
        val lx = (cursorX - target.left).coerceAtLeast(0f)
        val ly = (cursorY - target.top).coerceAtLeast(0f)
        val now = SystemClock.uptimeMillis()
        val ev = MotionEvent.obtain(now, now, MotionEvent.ACTION_HOVER_MOVE, lx, ly, 0).apply {
            source = InputDevice.SOURCE_MOUSE
        }
        target.dispatchGenericMotionEvent(ev)
        ev.recycle()
    }

    private fun dispatchCursorClick() {
        val target: View = customView ?: playerWebView
        val lx = (cursorX - target.left).coerceAtLeast(0f)
        val ly = (cursorY - target.top).coerceAtLeast(0f)
        val downTime = SystemClock.uptimeMillis()
        val down = MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, lx, ly, 0).apply {
            source = InputDevice.SOURCE_TOUCHSCREEN
        }
        target.dispatchTouchEvent(down)
        down.recycle()
        mainHandler.postDelayed({
            val upTime = SystemClock.uptimeMillis()
            val up = MotionEvent.obtain(downTime, upTime, MotionEvent.ACTION_UP, lx, ly, 0).apply {
                source = InputDevice.SOURCE_TOUCHSCREEN
            }
            target.dispatchTouchEvent(up)
            up.recycle()
        }, 45)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()
        AdBlocker.init(this)
        preferredAudioLang = normalizeAudioPref(
            getSharedPreferences("popcorntime_secure", Context.MODE_PRIVATE)
                .getString("preferredAudioLang", "tamil")
        )

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0A"))
        }
        setContentView(rootContainer)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        mainWebView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0A"))
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                allowFileAccess = true
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url) ?: proxyWebRequest(request)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest
                ): Boolean {
                    val u = request.url.toString()
                    if (u.startsWith("https://appassets.androidplatform.net/")) return false
                    openExternalUrl(u)
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams?
                ): Boolean {
                    fileChooserCallback?.onReceiveValue(null)
                    fileChooserCallback = callback
                    try {
                        // Some file managers don't know the JSON type, so list every file.
                        filePicker.launch(arrayOf("*/*"))
                    } catch (_: Exception) {
                        fileChooserCallback = null
                        callback.onReceiveValue(null)
                        Toast.makeText(
                            this@MainActivity,
                            "This device has no file picker. Install a file manager app, then try again.",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                    return true
                }

                override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage?): Boolean {
                    if (consoleMessage != null) {
                        android.util.Log.e(
                            "PopcornTV",
                            "${consoleMessage.messageLevel()}: ${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
                        )
                    }
                    return super.onConsoleMessage(consoleMessage)
                }
            }
        }

        playerWebView = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
            isFocusable = true
            isFocusableInTouchMode = true
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                useWideViewPort = true
                loadWithOverviewMode = true
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
            }
            webViewClient = PlayerWebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (view == null) return
                    customView?.let { fullscreenContainer.removeView(it) }
                    customView = view
                    customViewCallback = callback
                    fullscreenContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    fullscreenContainer.visibility = View.VISIBLE
                    emitToMain("webview-enter-fullscreen", "null")
                }

                override fun onHideCustomView() {
                    customView?.let { fullscreenContainer.removeView(it) }
                    customView = null
                    fullscreenContainer.visibility = View.GONE
                    customViewCallback?.onCustomViewHidden()
                    customViewCallback = null
                    emitToMain("webview-leave-fullscreen", "null")
                }

                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                    consoleMessage?.let {
                        val level = it.messageLevel().name
                        Log.d("PopcornTV-Player", "$level: ${it.message()} (${it.sourceId()}:${it.lineNumber()})")
                    }
                    return super.onConsoleMessage(consoleMessage)
                }
            }
        }

        fullscreenContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            visibility = View.GONE
        }

        rootContainer.addView(
            mainWebView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        rootContainer.addView(
            playerWebView,
            FrameLayout.LayoutParams(0, 0)
        )
        rootContainer.addView(
            fullscreenContainer,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        playerOsdView = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(dp(18), dp(9), dp(18), dp(9))
            background = GradientDrawable().apply {
                cornerRadius = dp(999).toFloat()
                setColor(Color.parseColor("#DC0E1017"))
                setStroke(dp(1), Color.parseColor("#44FFFFFF"))
            }
            visibility = View.GONE
        }
        rootContainer.addView(
            playerOsdView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                bottomMargin = dp(86)
            }
        )

        hudResumeBtn = makeHudButton("▶ Resume", primary = true) {
            hidePlayerHudBar()
            evalVideoControl("if(v&&v.paused)v.play();")
            showOsd("▶ Playing")
        }
        val hudAudioBtn = makeHudButton("Audio & Subtitles", primary = false) {
            openTrackMenu()
        }
        val hudCursorBtn = makeHudButton("Cursor", primary = false) {
            enterCursorMode()
        }
        val hudExitBtn = makeHudButton("Exit Player", primary = false) {
            hideAllPlayerOverlays()
            mainWebView.evaluateJavascript(
                "(function(){ return !!(window.__handleTvBack && window.__handleTvBack()); })()",
                null
            )
        }
        hudButtons = listOf(hudResumeBtn, hudAudioBtn, hudCursorBtn, hudExitBtn)
        playerHudBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(14), dp(10), dp(14), dp(10))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#EB0B0D14"))
                setStroke(dp(1), Color.parseColor("#38FFFFFF"))
            }
            visibility = View.GONE
            addView(hudResumeBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginEnd = dp(10)
            })
            addView(hudAudioBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginEnd = dp(10)
            })
            addView(hudCursorBtn, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                marginEnd = dp(10)
            })
            addView(hudExitBtn)
        }
        rootContainer.addView(
            playerHudBar,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                bottomMargin = dp(28)
            }
        )

        trackMenuList = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        trackMenuScroll = ScrollView(this).apply {
            addView(trackMenuList, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        trackMenuOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(16), dp(18), dp(16))
            background = GradientDrawable().apply {
                cornerRadius = dp(16).toFloat()
                setColor(Color.parseColor("#F210131C"))
                setStroke(dp(1), Color.parseColor("#44FFFFFF"))
            }
            visibility = View.GONE
            addView(TextView(this@MainActivity).apply {
                text = "Audio & Subtitles (D-Pad ↑↓ · OK: Select · Back: Close)"
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                setPadding(dp(2), 0, dp(2), dp(8))
            })
            addView(trackMenuScroll, LinearLayout.LayoutParams(dp(420), dp(310)))
        }
        rootContainer.addView(
            trackMenuOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        )

        playerCursorView = View(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#E6FFFFFF"))
                setStroke(dp(3), Color.parseColor("#E50914"))
            }
            elevation = dp(16).toFloat()
            visibility = View.GONE
        }
        rootContainer.addView(
            playerCursorView,
            FrameLayout.LayoutParams(dp(26), dp(26))
        )

        mainWebView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        mainWebView.requestFocus()
    }

    private inner class PlayerWebViewClient : WebViewClient() {
        override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest
        ): WebResourceResponse? {
            val url = request.url.toString()
            val isSubRequest = url.contains(".vtt") || url.contains(".srt")
            if (!isSubRequest && AdBlocker.isBlocked(url)) {
                val rec = AdBlocker.recordBlocked(this@MainActivity, url)
                if (rec != null) {
                    val batch = JSONObject()
                        .put("total", 1)
                        .put("domains", JSONObject().put(rec.first, 1))
                    emitToMain("blocked-stats-update", batch.toString())
                }
                return WebResourceResponse(
                    "text/plain",
                    "utf-8",
                    204,
                    "No Content",
                    mapOf("Access-Control-Allow-Origin" to "*"),
                    ByteArrayInputStream(ByteArray(0))
                )
            }

            if (url.contains(".m3u8")) {
                val headers = request.requestHeaders ?: emptyMap()
                val ref = headers["Referer"] ?: headers["referer"] ?: ""
                val orig = headers["Origin"] ?: headers["origin"] ?: ""
                val ua = headers["User-Agent"] ?: headers["user-agent"] ?: ""
                HiAnimeResolver.rememberStreamMeta(url, ref, orig, ua)
                emitToMain("m3u8-found", JSONObject.quote(url))
            } else if (url.contains(".vtt")) {
                val lang = AdBlocker.extractSubtitleLang(url)
                val payload = JSONObject().put("url", url).put("lang", lang).toString()
                emitToMain("subtitle-found", payload)
            }
            return proxyPlayerRequest(request) ?: super.shouldInterceptRequest(view, request)
        }

        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            if (url == "about:blank" || url.startsWith("http://127.0.0.1:")) return false
            return AdBlocker.isBlocked(url)
        }

        private fun injectAudioStorage(view: WebView?) {
            val lang = normalizeAudioPref(preferredAudioLang)
            val want = if (lang == "english") "English" else "Tamil"
            val qWant = JSONObject.quote(want)
            val js = """
                (function(){
                  if (!location || !location.protocol || !location.protocol.startsWith('http')) return;
                  try {
                    localStorage.setItem('vidrift:audio-lang', $qWant);
                    localStorage.setItem('vidrift:orion:dub', $qWant);
                    if (!window.__ptUserServerPicked) {
                      localStorage.removeItem('vidrift:provider');
                    }
                  } catch(e) {}
                })();
            """.trimIndent()
            view?.evaluateJavascript(js, null)
        }

        private fun injectPreferredAudio(view: WebView?) {
            val lang = normalizeAudioPref(preferredAudioLang)
            val primary = if (lang == "english") "English" else "Tamil"
            val secondary = if (lang == "english") "Tamil" else "English"
            val qPrimary = JSONObject.quote(primary)
            val qSecondary = JSONObject.quote(secondary)
            val js = """
                (function(){
                  var primary = $qPrimary;
                  var secondary = $qSecondary;
                  var priLow = primary.toLowerCase();
                  var secLow = secondary.toLowerCase();
                  try {
                    localStorage.setItem('vidrift:audio-lang', primary);
                    localStorage.setItem('vidrift:orion:dub', primary);
                    if (!window.__ptUserServerPicked) {
                      localStorage.removeItem('vidrift:provider');
                    }
                  } catch(e) {}
                  if (window.__ptAudioWatcher) return;
                  window.__ptAudioWatcher = true;
                  var rxPri = priLow === 'tamil' ? /(\btamil\b|\bta\b|\btam\b)/i : /(\benglish\b|\ben\b|\beng\b)/i;
                  var rxSec = secLow === 'tamil' ? /(\btamil\b|\bta\b|\btam\b)/i : /(\benglish\b|\ben\b|\beng\b)/i;
                  var rxHindi = /(\bhindi\b|\bhi\b|\bhin\b)/i;
                  function isOriginal(s) { return /^\s*original(\s|$|·)/i.test(String(s || '')); }
                  function pickBestIndex(list, getter) {
                    var i, lbl;
                    for (i = 0; i < list.length; i++) {
                      lbl = String(getter(list[i]) || '').toLowerCase();
                      if (lbl.indexOf(priLow) >= 0 || rxPri.test(lbl)) return i;
                    }
                    for (i = 0; i < list.length; i++) {
                      lbl = String(getter(list[i]) || '');
                      if (isOriginal(lbl) && !rxHindi.test(lbl)) return i;
                    }
                    for (i = 0; i < list.length; i++) {
                      lbl = String(getter(list[i]) || '').toLowerCase();
                      if (lbl.indexOf(secLow) >= 0 || rxSec.test(lbl)) return i;
                    }
                    return -1;
                  }
                  var didNative = false;
                  function checkNative() {
                    if (!window.__ptUserAudioPicked && !didNative) {
                      var v = document.querySelector('video');
                      if (v && v.audioTracks && v.audioTracks.length >= 2) {
                        var list = v.audioTracks;
                        var idx = pickBestIndex(list, function(t){ return (t.label || '') + ' ' + (t.language || ''); });
                        if (idx >= 0) {
                          didNative = true;
                          if (!list[idx].enabled) {
                            for (var j = 0; j < list.length; j++) list[j].enabled = (j === idx);
                          }
                        }
                      }
                    }
                    if (!window.__ptUserQualityPicked) {
                      try {
                        if (window.art && window.art.hls && !window.__ptArtAbrSet) {
                          window.__ptArtAbrSet = true;
                          window.art.hls.currentLevel = -1;
                          if ('capLevelToPlayerSize' in window.art.hls) window.art.hls.capLevelToPlayerSize = true;
                        }
                      } catch(e) {}
                    }
                  }
                  var lastSentVal = null;
                  var lastSentSourceVal = null;
                  $vidriftDomHelperJs
                  function onMsg(ev) {
                    var d = ev && ev.data;
                    if (!d || d.type !== 'vidrift:state') return;
                    if (!window.__ptUserAudioPicked) {
                      var list = Array.isArray(d.audios) ? d.audios : [];
                      if (list.length > 0) {
                        var idx = pickBestIndex(list, function(a){
                          return typeof a === 'string' ? a : (a && (a.label || a.name || a.lang || a.value));
                        });
                        if (idx >= 0) {
                          var item = list[idx];
                          var targetVal = (item && item.value != null) ? String(item.value) : String(idx);
                          if (String(d.audio) !== targetVal && lastSentVal !== targetVal) {
                            lastSentVal = targetVal;
                            if (!window.__ptVidriftDomSet('audio', targetVal)) {
                              window.postMessage({ type: 'vidrift:set', audio: targetVal }, '*');
                            }
                          }
                        }
                      } else {
                        var sources = Array.isArray(d.sources) ? d.sources : [];
                        if (sources.length > 1) {
                          var sIdx = pickBestIndex(sources, function(s){
                            return typeof s === 'string' ? s : (s && (s.label || s.name || s.value));
                          });
                          if (sIdx >= 0) {
                            var sItem = sources[sIdx];
                            var sVal = (sItem && sItem.value != null) ? String(sItem.value) : String(sIdx);
                            if (String(d.source) !== sVal && lastSentSourceVal !== sVal) {
                              lastSentSourceVal = sVal;
                              if (!window.__ptVidriftDomSet('source', sVal)) {
                                window.postMessage({ type: 'vidrift:set', source: sVal }, '*');
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                  window.addEventListener('message', onMsg);
                  checkNative();
                  try { window.postMessage({ type: 'vidrift:get-state' }, '*'); } catch(e) {}
                  var tries = 0;
                  var timer = setInterval(function() {
                    tries++;
                    if (window.__ptUserAudioPicked || tries > 18) {
                      window.removeEventListener('message', onMsg);
                      clearInterval(timer);
                      return;
                    }
                    checkNative();
                    try { window.postMessage({ type: 'vidrift:get-state' }, '*'); } catch(e) {}
                  }, 1200);
                })();
            """.trimIndent()
            view?.evaluateJavascript(js, null)
        }

        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
            super.onPageStarted(view, url, favicon)
        }

        override fun onPageCommitVisible(view: WebView?, url: String?) {
            super.onPageCommitVisible(view, url)
            if (!url.isNullOrBlank() && url != "about:blank") {
                injectAudioStorage(view)
            }
        }

        override fun onPageFinished(view: WebView?, url: String?) {
            super.onPageFinished(view, url)
            if (!url.isNullOrBlank() && url != "about:blank") {
                injectPreferredAudio(view)
                val noBlurJs = """
                    (function(){
                      var s = document.getElementById('__pt_no_blur') || document.createElement('style');
                      s.id = '__pt_no_blur';
                      s.textContent = '.lb-menu,.panel,.ctrl-btn,.lb-btn,.top-actions .ctrl-btn{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}.lb-menu,.panel{background:rgba(16,18,26,0.95)!important;}';
                      (document.head || document.documentElement).appendChild(s);
                    })();
                """.trimIndent()
                view?.evaluateJavascript(noBlurJs, null)
                AdBlocker.siteTweakCssForUrl(url)?.let { css ->
                    val js = """
                        (function(){
                          var s = document.getElementById('__popcorntime_tweak') || document.createElement('style');
                          s.id = '__popcorntime_tweak';
                          s.textContent = ${JSONObject.quote(css)};
                          (document.head || document.documentElement).appendChild(s);
                        })();
                    """.trimIndent()
                    view?.evaluateJavascript(js, null)
                }
            }
            mainHandler.post {
                mainWebView.evaluateJavascript(
                    "window.__androidPlayerEvent && (window.__androidPlayerEvent('dom-ready',{}), window.__androidPlayerEvent('did-finish-load',{}));",
                    null
                )
            }
        }

        override fun onReceivedError(
            view: WebView?,
            errorCode: Int,
            description: String?,
            failingUrl: String?
        ) {
            super.onReceivedError(view, errorCode, description, failingUrl)
            mainHandler.post {
                mainWebView.evaluateJavascript(
                    "window.__androidPlayerEvent && window.__androidPlayerEvent('did-fail-load',{});",
                    null
                )
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val isFullscreenPlayer = customView != null ||
            (playerVisible && playerWebView.width >= (rootContainer.width * 0.9f) && playerWebView.height >= (rootContainer.height * 0.9f))
        val inPlayerMode = customView != null || (playerVisible && (isFullscreenPlayer || playerWebView.hasFocus() || hudBarVisible || cursorMode))

        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                if (trackMenuVisible) {
                    hideTrackMenu()
                    evalVideoControl("if(v&&v.paused)v.play();")
                    (customView ?: playerWebView).requestFocus()
                    return true
                }
                if (cursorMode) {
                    exitCursorMode()
                    return true
                }
                if (hudBarVisible) {
                    hidePlayerHudBar()
                    evalVideoControl("if(v&&v.paused)v.play();")
                    return true
                }
                if (customView != null) {
                    playerWebView.webChromeClient?.onHideCustomView()
                    mainWebView.evaluateJavascript(
                        "(function(){ return !!(window.__handleTvBack && window.__handleTvBack()); })()",
                        null
                    )
                    return true
                }
                mainWebView.evaluateJavascript(
                    "(function(){ return !!(window.__handleTvBack && window.__handleTvBack()); })()"
                ) { result ->
                    if (result != "true") {
                        mainHandler.post { moveTaskToBack(true) }
                    }
                }
            }
            return true
        }

        if (inPlayerMode) {
            if (trackMenuVisible) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_UP -> {
                        if (event.action == KeyEvent.ACTION_DOWN && trackMenuButtons.isNotEmpty()) {
                            trackMenuFocusIdx = (trackMenuFocusIdx - 1).coerceAtLeast(0)
                            updateTrackMenuFocusVisuals()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_DOWN -> {
                        if (event.action == KeyEvent.ACTION_DOWN && trackMenuButtons.isNotEmpty()) {
                            trackMenuFocusIdx = (trackMenuFocusIdx + 1).coerceAtMost(trackMenuButtons.lastIndex)
                            updateTrackMenuFocusVisuals()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_CENTER,
                    KeyEvent.KEYCODE_ENTER,
                    KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                            trackMenuButtons.getOrNull(trackMenuFocusIdx)?.performClick()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT,
                    KeyEvent.KEYCODE_DPAD_RIGHT -> return true
                }
            }

            if (cursorMode) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_UP,
                    KeyEvent.KEYCODE_DPAD_DOWN,
                    KeyEvent.KEYCODE_DPAD_LEFT,
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        if (event.action == KeyEvent.ACTION_DOWN) {
                            val step = (26f + (event.repeatCount.coerceAtMost(8) * 6f))
                            val maxW = (rootContainer.width - 1).coerceAtLeast(1).toFloat()
                            val maxH = (rootContainer.height - 1).coerceAtLeast(1).toFloat()
                            when (event.keyCode) {
                                KeyEvent.KEYCODE_DPAD_UP -> cursorY = (cursorY - step).coerceIn(0f, maxH)
                                KeyEvent.KEYCODE_DPAD_DOWN -> cursorY = (cursorY + step).coerceIn(0f, maxH)
                                KeyEvent.KEYCODE_DPAD_LEFT -> cursorX = (cursorX - step).coerceIn(0f, maxW)
                                KeyEvent.KEYCODE_DPAD_RIGHT -> cursorX = (cursorX + step).coerceIn(0f, maxW)
                            }
                            updateCursorPosition()
                            dispatchCursorHover()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_CENTER,
                    KeyEvent.KEYCODE_ENTER,
                    KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                            dispatchCursorClick()
                        }
                        return true
                    }
                }
            }

            if (hudBarVisible) {
                when (event.keyCode) {
                    KeyEvent.KEYCODE_DPAD_LEFT -> {
                        if (event.action == KeyEvent.ACTION_DOWN) {
                            hudFocusIdx = (hudFocusIdx - 1).coerceAtLeast(0)
                            updateHudFocusVisuals()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT -> {
                        if (event.action == KeyEvent.ACTION_DOWN) {
                            hudFocusIdx = (hudFocusIdx + 1).coerceAtMost(hudButtons.lastIndex)
                            updateHudFocusVisuals()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_CENTER,
                    KeyEvent.KEYCODE_ENTER,
                    KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                            hudButtons.getOrNull(hudFocusIdx)?.performClick()
                        }
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_UP,
                    KeyEvent.KEYCODE_DPAD_DOWN -> {
                        return true
                    }
                }
            }

            when (event.keyCode) {
                KeyEvent.KEYCODE_MENU,
                KeyEvent.KEYCODE_INFO,
                KeyEvent.KEYCODE_SETTINGS,
                KeyEvent.KEYCODE_CAPTIONS -> {
                    if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                        enterCursorMode()
                    }
                    return true
                }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
                KeyEvent.KEYCODE_MEDIA_PLAY,
                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    if (event.action == KeyEvent.ACTION_DOWN) {
                        evalVideoControlWithResult("if(!v)return 'none';if(v.paused){v.play();return 'play';}else{v.pause();return 'pause';}") { res ->
                            if (res.contains("play")) showOsd("▶ Playing")
                            else if (res.contains("pause")) showOsd("⏸ Paused")
                        }
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER,
                KeyEvent.KEYCODE_ENTER,
                KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                    if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                        evalVideoControl("if(v && !v.paused)v.pause();")
                        showPlayerHudBar()
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    if (event.action == KeyEvent.ACTION_DOWN) {
                        evalVideoControl("if(v){v.currentTime=Math.max(0,v.currentTime-10);v._lastUserSeek=Date.now();v._lastUserSeekTo=v.currentTime;}")
                        showOsd("⏪ -10s")
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    if (event.action == KeyEvent.ACTION_DOWN) {
                        evalVideoControl("if(v){v.currentTime=Math.min(v.duration||1e9,v.currentTime+10);v._lastUserSeek=Date.now();v._lastUserSeekTo=v.currentTime;}")
                        showOsd("⏩ +10s")
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_UP -> {
                    if (event.action == KeyEvent.ACTION_DOWN) {
                        evalVideoControlWithResult("if(!v)return -1;v.muted=false;v.volume=Math.min(1,v.volume+0.1);return Math.round(v.volume*100);") { res ->
                            val pct = res.toIntOrNull()
                            if (pct != null && pct >= 0) showOsd("🔊 Volume $pct%")
                        }
                    }
                    return true
                }
                KeyEvent.KEYCODE_DPAD_DOWN -> {
                    if (event.action == KeyEvent.ACTION_DOWN) {
                        evalVideoControlWithResult("if(!v)return -1;v.muted=false;v.volume=Math.max(0,v.volume-0.1);return Math.round(v.volume*100);") { res ->
                            val pct = res.toIntOrNull()
                            if (pct != null && pct >= 0) showOsd("🔉 Volume $pct%")
                        }
                    }
                    return true
                }
            }
        } else {
            // An open keyboard handles the remote before this method is called. A key
            // that still arrives means it is closed, even if a text field has focus.
            if (!mainWebView.hasFocus()) {
                mainWebView.requestFocus()
            }
            when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_UP -> {
                    if (event.action == KeyEvent.ACTION_DOWN) dispatchUiDirection("up", event.repeatCount > 0)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_DOWN -> {
                    if (event.action == KeyEvent.ACTION_DOWN) dispatchUiDirection("down", event.repeatCount > 0)
                    return true
                }
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    if (!textInputFocused) {
                        if (event.action == KeyEvent.ACTION_DOWN) dispatchUiDirection("left", event.repeatCount > 0)
                        return true
                    }
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    if (!textInputFocused) {
                        if (event.action == KeyEvent.ACTION_DOWN) dispatchUiDirection("right", event.repeatCount > 0)
                        return true
                    }
                }
                KeyEvent.KEYCODE_DPAD_CENTER,
                KeyEvent.KEYCODE_ENTER,
                KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                    // The remote's OK reopens the keyboard; Enter on a real one submits.
                    if (!textInputFocused || event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER) {
                        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                            mainWebView.evaluateJavascript("window.__tvOnEnter && window.__tvOnEnter()", null)
                        }
                        return true
                    }
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun dispatchUiDirection(dir: String, isRepeat: Boolean) {
        val now = SystemClock.uptimeMillis()
        if (uiDpadInFlight && (now - uiDpadSentAtMs) < 250L) {
            if (isRepeat || dir == lastUiDpadDir) return
        }
        if (isRepeat && (now - uiDpadSentAtMs) < 130L) return
        uiDpadInFlight = true
        uiDpadSentAtMs = now
        lastUiDpadDir = dir
        mainWebView.evaluateJavascript("window.__tvOnDirection && window.__tvOnDirection('$dir')") {
            uiDpadInFlight = false
        }
    }

    private val findVideoJs = """
        (function findVideo(root) {
          if (!root) return null;
          try {
            var direct = root.querySelectorAll ? root.querySelectorAll('video') : [];
            var best = null;
            for (var i = 0; i < direct.length; i++) {
              var c = direct[i];
              if (c && c.duration && isFinite(c.duration) && c.duration > 0) return c;
              if (!best) best = c;
            }
            if (best) return best;
            var all = root.querySelectorAll ? root.querySelectorAll('*') : [];
            for (var j = 0; j < all.length; j++) {
              var el = all[j];
              if (el.shadowRoot) { var sv = findVideo(el.shadowRoot); if (sv) return sv; }
              if (el.tagName === 'IFRAME') {
                try { var fv = findVideo(el.contentDocument); if (fv) return fv; } catch(e) {}
              }
            }
          } catch(e) {}
          return null;
        })(document)
    """.trimIndent()

    private val mediaStopJs = """
        (function(){
          try {
            var clearDoc = function(doc) {
              if (!doc) return;
              var els = doc.querySelectorAll('video, audio');
              for (var i = 0; i < els.length; i++) {
                try {
                  els[i].pause();
                  els[i].muted = true;
                  els[i].removeAttribute('src');
                  els[i].srcObject = null;
                  els[i].load();
                } catch(e) {}
              }
              var frames = doc.querySelectorAll('iframe');
              for (var j = 0; j < frames.length; j++) {
                try { clearDoc(frames[j].contentDocument); } catch(e) {}
                try { frames[j].src = 'about:blank'; frames[j].remove(); } catch(e) {}
              }
            };
            clearDoc(document);
          } catch(e) {}
        })()
    """.trimIndent()

    private fun stopAndHidePlayer() {
        lastPlayerUrl = "about:blank"
        playerVisible = false
        hideAllPlayerOverlays()
        if (customView != null) {
            try { playerWebView.webChromeClient?.onHideCustomView() } catch (_: Exception) {}
        }
        try { playerWebView.evaluateJavascript(mediaStopJs, null) } catch (_: Exception) {}
        try { playerWebView.stopLoading() } catch (_: Exception) {}
        try { playerWebView.loadUrl("about:blank") } catch (_: Exception) {}
        try { playerWebView.clearHistory() } catch (_: Exception) {}
        try { playerWebView.onPause() } catch (_: Exception) {}
        playerWebView.visibility = View.GONE
        mainWebView.requestFocus()
    }

    private fun evalVideoControl(js: String) {
        playerWebView.evaluateJavascript("(function(){try{var v=$findVideoJs;$js}catch(e){}})()", null)
    }

    private fun evalVideoControlWithResult(js: String, cb: (String) -> Unit) {
        playerWebView.evaluateJavascript("(function(){try{var v=$findVideoJs;$js}catch(e){return '';}})()") { res ->
            cb((res ?: "").trim('"'))
        }
    }

    private fun emitToMain(channel: String, payloadJson: String) {
        mainHandler.post {
            mainWebView.evaluateJavascript(
                "window.__androidEmit && window.__androidEmit(${JSONObject.quote(channel)}, $payloadJson);",
                null
            )
        }
    }

    private fun resolveMainAsync(callId: Int, ok: Boolean, resultJson: String) {
        mainHandler.post {
            mainWebView.evaluateJavascript(
                "window.__androidResolve && window.__androidResolve($callId, $ok, ${JSONObject.quote(resultJson)});",
                null
            )
        }
    }

    private fun openExternalUrl(url: String) {
        if (url.isBlank()) return
        try {
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(i)
        } catch (_: Exception) {}
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onPause() {
        try { playerWebView.onPause() } catch (_: Exception) {}
        try { mainWebView.onPause() } catch (_: Exception) {}
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        try { mainWebView.onResume() } catch (_: Exception) {}
        // Lets the page carry on after the permission screen or the installer.
        emitToMain("app-resumed", "null")
        if (playerVisible && lastPlayerUrl != "about:blank") {
            try { playerWebView.onResume() } catch (_: Exception) {}
        }
    }

    override fun onDestroy() {
        stopAndHidePlayer()
        try { playerWebView.destroy() } catch (_: Exception) {}
        AdBlocker.persist(this)
        super.onDestroy()
    }

    inner class AndroidBridge {
        private val DEFAULT_TMDB_TOKEN =
            "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIyOGM4ZGIwOTFiNzk5NjRmYzM4MGQ4NzRmNTU5NGU4NSIsIm5iZiI6MTc5NTQxNTA3NS4zNDA5OTk4LCJzdWIiOiI2YjAzZGMyM2Y1NzE3MzY1YTI1MTMyODMiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.a317oAhtSgQ3eMZ36yl2Coxa4zebzEtv5A5ZrcTr7H0"

        @Volatile
        private var tokenClearedInSession = false

        private val prefs by lazy {
            getSharedPreferences("popcorntime_secure", Context.MODE_PRIVATE)
        }

        private fun tokenFiles(): List<File> {
            val list = mutableListOf(File(filesDir, "tmdb_token.txt"))
            getExternalFilesDir(null)?.let { list.add(File(it, "tmdb_token.txt")) }
            return list
        }

        private fun writeTokenFiles(token: String) {
            if (token.isBlank()) return
            for (f in tokenFiles()) {
                try {
                    f.parentFile?.mkdirs()
                    f.writeText(token, Charsets.UTF_8)
                } catch (_: Exception) {}
            }
        }

        private fun readTokenFromFiles(): String {
            for (f in tokenFiles()) {
                try {
                    if (f.exists()) {
                        val t = f.readText(Charsets.UTF_8).trim()
                        if (t.isNotEmpty()) return t
                    }
                } catch (_: Exception) {}
            }
            return ""
        }

        @JavascriptInterface
        fun getAppVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun getDeviceType(): String = "tv"

        @JavascriptInterface
        fun setFullscreen(fullscreen: Boolean) {
            mainHandler.post { hideSystemBars() }
        }

        @JavascriptInterface
        fun getCleanUserAgent(): String {
            return WebSettings.getDefaultUserAgent(this@MainActivity)
                .replace("; wv", "")
                .replace(Regex("\\s?Version/\\S+"), "")
                .trim()
        }

        @JavascriptInterface
        fun secureGet(key: String): String {
            val stored = prefs.getString(key, "") ?: ""
            if (stored.isNotEmpty()) return stored
            if (key == "apikey" && !tokenClearedInSession) {
                val recovered = readTokenFromFiles().ifBlank { DEFAULT_TMDB_TOKEN }
                prefs.edit().putString("apikey", recovered).commit()
                writeTokenFiles(recovered)
                return recovered
            }
            return ""
        }

        @JavascriptInterface
        fun secureSet(key: String, value: String) {
            if (value.isEmpty()) {
                if (key == "apikey") tokenClearedInSession = true
                prefs.edit().remove(key).commit()
            } else {
                if (key == "apikey") {
                    tokenClearedInSession = false
                    writeTokenFiles(value)
                }
                prefs.edit().putString(key, value).commit()
            }
        }

        @JavascriptInterface
        fun getSavedTokenBackup(): String {
            val stored = prefs.getString("apikey", "") ?: ""
            if (stored.isNotEmpty()) return stored
            return readTokenFromFiles().ifBlank { DEFAULT_TMDB_TOKEN }
        }

        @JavascriptInterface
        fun getBlockStats(): String = AdBlocker.getStatsJson()

        @JavascriptInterface
        fun openExternal(url: String) {
            mainHandler.post { openExternalUrl(url) }
        }

        /** Lets the page convert its own pixels to screen pixels at any scale. */
        @JavascriptInterface
        fun getViewWidth(): Int = mainWebView.width

        @JavascriptInterface
        fun showKeyboard() {
            mainHandler.post {
                mainWebView.requestFocus()
                val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                imm.showSoftInput(mainWebView, InputMethodManager.SHOW_IMPLICIT)
            }
        }

        @JavascriptInterface
        fun showKeyboardAt(cx: Int, cy: Int) {
            mainHandler.post {
                mainWebView.requestFocus()
                val now = SystemClock.uptimeMillis()
                val down = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, cx.toFloat(), cy.toFloat(), 0)
                val up = MotionEvent.obtain(now, now + 30, MotionEvent.ACTION_UP, cx.toFloat(), cy.toFloat(), 0)
                mainWebView.dispatchTouchEvent(down)
                mainWebView.dispatchTouchEvent(up)
                down.recycle()
                up.recycle()
                mainHandler.postDelayed({
                    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                    imm.showSoftInput(mainWebView, InputMethodManager.SHOW_IMPLICIT)
                }, 80)
            }
        }

        @JavascriptInterface
        fun quitApp() {
            mainHandler.post { finish() }
        }

        @JavascriptInterface
        fun setTextInputFocused(focused: Boolean) {
            textInputFocused = focused
        }

        @JavascriptInterface
        fun setPreferredAudioLang(lang: String) {
            val normalized = normalizeAudioPref(lang)
            preferredAudioLang = normalized
            prefs.edit().putString("preferredAudioLang", normalized).apply()
        }

        @JavascriptInterface
        fun setPlayerBounds(x: Int, y: Int, w: Int, h: Int, visible: Boolean) {
            mainHandler.post {
                playerVisible = visible && w > 10 && h > 10
                if (playerVisible) {
                    val lp = FrameLayout.LayoutParams(w, h).apply {
                        leftMargin = x
                        topMargin = y
                    }
                    playerWebView.layoutParams = lp
                    if (playerWebView.visibility != View.VISIBLE) {
                        playerWebView.visibility = View.VISIBLE
                    }
                    if (w >= (rootContainer.width * 0.9f) && h >= (rootContainer.height * 0.9f)) {
                        playerWebView.requestFocus()
                    }
                } else {
                    hideAllPlayerOverlays()
                    if (customView != null) {
                        try { playerWebView.webChromeClient?.onHideCustomView() } catch (_: Exception) {}
                    }
                    if (playerWebView.visibility != View.GONE) {
                        playerWebView.visibility = View.GONE
                    }
                    playerWebView.clearFocus()
                    mainWebView.requestFocus()
                }
            }
        }

        @JavascriptInterface
        fun loadPlayerUrl(url: String, userAgent: String) {
            mainHandler.post {
                val target = url.ifBlank { "about:blank" }
                if (target == "about:blank") {
                    stopAndHidePlayer()
                    return@post
                }
                if (target == lastPlayerUrl) return@post
                lastPlayerUrl = target
                val cleanDefault = getCleanUserAgent()
                playerWebView.settings.userAgentString = if (userAgent.isNotBlank()) userAgent else cleanDefault
                try { playerWebView.onResume() } catch (_: Exception) {}
                val targetPath = target.substringBefore("?").lowercase()
                if (targetPath.endsWith(".mp4") || targetPath.endsWith(".webm")) {
                    val escaped = target.replace("\"", "&quot;")
                    val html = """
                        <!DOCTYPE html>
                        <html><head><meta name="viewport" content="width=device-width,initial-scale=1">
                        <style>html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}video{width:100%;height:100%;object-fit:contain;background:#000}</style>
                        </head><body>
                        <video id="video" controls autoplay playsinline preload="auto"><source src="$escaped" type="video/mp4"></video>
                        </body></html>
                    """.trimIndent()
                    playerWebView.loadDataWithBaseURL("https://koreanpornmovie.com/", html, "text/html", "utf-8", null)
                } else {
                    playerWebView.loadUrl(target)
                }
            }
        }

        @JavascriptInterface
        fun playerStopped() {
            mainHandler.post {
                stopAndHidePlayer()
            }
        }

        @JavascriptInterface
        fun evalPlayerJs(callId: Int, code: String) {
            mainHandler.post {
                playerWebView.evaluateJavascript(code) { result ->
                    mainWebView.evaluateJavascript(
                        "window.__androidEvalResolve && window.__androidEvalResolve($callId, true, ${JSONObject.quote(result ?: "null")});",
                        null
                    )
                }
            }
        }

        @JavascriptInterface
        fun queryVideoProgress(callId: Int, _args: String) {
            mainHandler.post {
                val js = """
                    (function(){
                      var v = $findVideoJs;
                      if(!v || !v.duration || !isFinite(v.duration)) return null;
                      if(v.ended) return { currentTime: v.duration, duration: v.duration, ended: true };
                      if(v.paused) return null;
                      return { currentTime: v.currentTime, duration: v.duration, ended: false };
                    })()
                """.trimIndent()
                playerWebView.evaluateJavascript(js) { res ->
                    resolveMainAsync(callId, true, res ?: "null")
                }
            }
        }

        @JavascriptInterface
        fun resolveHiAnime(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val result = HiAnimeResolver.resolveHiAnime(argsJson) { stage ->
                    emitToMain("hianime-progress", JSONObject().put("stage", stage).toString())
                }
                resolveMainAsync(callId, true, result)
            }
        }

        @JavascriptInterface
        fun setPlayerVideo(callId: Int, argsJson: String) {
            bgExecutor.submit {
                try {
                    val result = HiAnimeResolver.setPlayerVideo(this@MainActivity, argsJson)
                    resolveMainAsync(callId, true, result)
                } catch (e: Exception) {
                    resolveMainAsync(callId, false, JSONObject().put("error", e.message).toString())
                }
            }
        }

        @JavascriptInterface
        fun openStreamExternal(callId: Int, argsJson: String) {
            bgExecutor.submit {
                try {
                    val args = JSONObject(argsJson)
                    val rawUrl = args.optString("url")
                    val title = args.optString("title", "Popcorn-Time")
                    val meta = HiAnimeResolver.getStreamMeta(rawUrl)
                    val playUrl = if (meta != null && meta.referer.isNotBlank()) {
                        HiAnimeResolver.buildExternalProxyUrl(this@MainActivity, rawUrl, meta.referer)
                    } else rawUrl

                    mainHandler.post {
                        try {
                            val intent = Intent(Intent.ACTION_VIEW).apply {
                                setDataAndType(Uri.parse(playUrl), "video/*")
                                putExtra("title", title)
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                            startActivity(Intent.createChooser(intent, "Play with"))
                            resolveMainAsync(callId, true, JSONObject().put("ok", true).put("player", "external").toString())
                        } catch (e: Exception) {
                            resolveMainAsync(callId, true, JSONObject().put("ok", false).put("error", "No external video player found on TV (install VLC or MX Player)").toString())
                        }
                    }
                } catch (e: Exception) {
                    resolveMainAsync(callId, true, JSONObject().put("ok", false).put("error", e.message).toString())
                }
            }
        }

        @JavascriptInterface
        fun searchSubtitles(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val res = SubtitleService.searchSubtitles(argsJson)
                resolveMainAsync(callId, true, res)
            }
        }

        @JavascriptInterface
        fun getSubtitleUrl(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val res = SubtitleService.getSubtitleUrl(argsJson)
                resolveMainAsync(callId, true, res)
            }
        }

        @JavascriptInterface
        fun wyzieValidateKey(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val key = JSONObject(argsJson).optString("key")
                val res = SubtitleService.validateWyzieKey(key)
                resolveMainAsync(callId, true, res)
            }
        }

        @JavascriptInterface
        fun fetchReleaseImage(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val url = JSONObject(argsJson).optString("url")
                val uri = SubtitleService.fetchReleaseImage(url)
                resolveMainAsync(callId, true, if (uri != null) JSONObject.quote(uri) else "null")
            }
        }

        /** Saves a text file to the public Downloads folder, where it survives an uninstall. */
        @JavascriptInterface
        fun saveTextFile(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val result = JSONObject()
                try {
                    val args = JSONObject(argsJson)
                    val name = File(args.getString("name")).name
                    val bytes = args.getString("text").toByteArray()
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val values = ContentValues().apply {
                            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                            put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                        }
                        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                            ?: throw IllegalStateException("Downloads folder is not available")
                        contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                            ?: throw IllegalStateException("Could not write the file")
                        result.put("ok", true)
                    } else if (checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) !=
                        PackageManager.PERMISSION_GRANTED
                    ) {
                        mainHandler.post {
                            requestPermissions(arrayOf(android.Manifest.permission.WRITE_EXTERNAL_STORAGE), 7001)
                        }
                        result.put("ok", false).put("error", "Allow storage access, then export again.")
                    } else {
                        @Suppress("DEPRECATION")
                        val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                        dir.mkdirs()
                        File(dir, name).writeBytes(bytes)
                        result.put("ok", true)
                    }
                } catch (e: Exception) {
                    result.put("ok", false).put("error", e.message ?: "Could not save the file")
                }
                resolveMainAsync(callId, true, result.toString())
            }
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(callId: Int, argsJson: String) {
            bgExecutor.submit {
                val url = JSONObject(argsJson).optString("url")
                val res = UpdateManager.downloadAndInstallApk(this@MainActivity, url) { pct, label ->
                    val payload = JSONObject().put("percent", pct).put("label", label).toString()
                    emitToMain("update-progress", payload)
                }
                resolveMainAsync(callId, true, res)
            }
        }

        @JavascriptInterface
        fun canInstallUpdates(): Boolean = UpdateManager.canInstall(this@MainActivity)

        @JavascriptInterface
        fun cancelUpdate() {
            UpdateManager.cancel()
        }

        @JavascriptInterface
        fun setCurrentProvider(providerId: String) {
            if (providerId.isNotBlank()) {
                currentPlayerProviderId = providerId
            }
        }

        @JavascriptInterface
        fun getCacheSize(): Long {
            return dirSize(cacheDir)
        }

        @JavascriptInterface
        fun clearAppCache() {
            mainHandler.post {
                mainWebView.clearCache(true)
                playerWebView.clearCache(true)
                cacheDir.deleteRecursively()
            }
        }

        @JavascriptInterface
        fun resetApp() {
            mainHandler.post {
                prefs.edit().clear().apply()
                getSharedPreferences("popcorntime_stats", Context.MODE_PRIVATE).edit().clear().apply()
                mainWebView.clearCache(true)
                playerWebView.clearCache(true)
                mainWebView.reload()
            }
        }

        private fun dirSize(f: File): Long {
            if (!f.exists()) return 0L
            if (!f.isDirectory) return f.length()
            return f.listFiles()?.sumOf { dirSize(it) } ?: 0L
        }
    }
}

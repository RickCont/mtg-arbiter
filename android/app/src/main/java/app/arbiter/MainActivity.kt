package app.arbiter

import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.updatePadding
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.FileNotFoundException
import java.io.IOException
import java.net.BindException

/** L'unica schermata: la pagina dell'app in una WebView, e sopra, quando serve, la fotocamera. */
class MainActivity : ComponentActivity() {
  private lateinit var root: FrameLayout
  private lateinit var camera: CameraPanel
  private var web: WebView? = null

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    root = FrameLayout(this)
    camera = CameraPanel(this, root)
    setContentView(root)
    fullScreen()
    // Indietro chiude la fotocamera, o mette l'app da parte: uscire chiuderebbe la partita.
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() { if (camera.isOpen) camera.close() else moveTaskToBack(true) }
    })
    try {
      server = server ?: LocalServer(PORT, ::file)
    } catch (_: BindException) {
      AlertDialog.Builder(this).setMessage(getString(R.string.port_busy, PORT)).setCancelable(false)
        .setPositiveButton(R.string.close) { _, _ -> finish() }.show()
      return
    }
    openPage()
  }

  override fun onResume() {
    super.onResume()
    web?.onResume()
  }

  /** In secondo piano la pagina si ferma: niente animazioni né batteria. */
  override fun onPause() {
    web?.onPause()
    super.onPause()
  }

  override fun onDestroy() {
    web?.destroy()
    super.onDestroy()
  }

  private fun fullScreen() {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    WindowInsetsControllerCompat(window, root).apply {
      hide(WindowInsetsCompat.Type.systemBars())
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }
    // Niente comandi sotto il foro della fotocamera.
    ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
      val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
      view.updatePadding(left = cutout.left, top = cutout.top, right = cutout.right, bottom = cutout.bottom)
      insets
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun openPage() {
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    val page = WebView(this)
    web = page
    page.setBackgroundColor(getColor(R.color.background))
    page.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      mediaPlaybackRequiresUserGesture = false
      textZoom = 100 // la grandezza dei caratteri di Android romperebbe l'impaginazione, misurata sullo schermo
    }
    page.webViewClient = Client()
    prepareCache(page)
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      // L'altro capo è src/adapters/android/androidCamera.ts.
      WebViewCompat.addWebMessageListener(page, "arbiterAndroid", setOf(ORIGIN)) { _, message, _, isMainFrame, reply ->
        if (isMainFrame && message.data == "camera") camera.open { reply.postMessage(it.toString()) }
      }
    }
    root.addView(page, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
    page.loadUrl("$ORIGIN/")
  }

  /**
   * La cache della WebView, di solito di 20 MB, deve contenere il motore e il suo codice compilato: senza, si ricompila
   * a ogni partita (ARCHITECTURE_NOTES.md, sezione 14.2). Il limite nuovo vale del tutto dalla seconda apertura.
   * Dopo un aggiornamento si svuota, perché gli stessi indirizzi danno file diversi.
   */
  private fun prepareCache(page: WebView) {
    if (listOf(WebViewFeature.MULTI_PROFILE, WebViewFeature.HTTP_CACHE_MANAGER).all(WebViewFeature::isFeatureSupported)) {
      WebViewCompat.getProfile(page).httpCache.quotaBytes = CACHE_BYTES
    }
    val updated = packageManager.getPackageInfo(packageName, 0).lastUpdateTime
    val saved = getPreferences(MODE_PRIVATE)
    if (saved.getLong(UPDATED, 0) != updated) {
      page.clearCache(true)
      saved.edit().putLong(UPDATED, updated).apply()
    }
  }

  private fun file(path: String): SiteFile? =
    try {
      // Per un asset, available() è quanto manca alla fine: la sua lunghezza.
      assets.open("site/$path").let { SiteFile(it.available(), it) }
    } catch (_: FileNotFoundException) {
      null
    } catch (_: IOException) {
      null
    }

  private inner class Client : WebViewClient() {
    /** I collegamenti fuori dall'app, per esempio a Scryfall, si aprono nel browser. */
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
      if (request.url.toString().startsWith("$ORIGIN/") || !request.isForMainFrame) return false
      try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (_: ActivityNotFoundException) { /* nessun browser */ }
      return true
    }

    /** Android può chiudere la pagina per liberare memoria: si riapre, e il board salvato c'è ancora. */
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
      camera.close()
      root.removeView(view)
      view.destroy()
      openPage()
      return true
    }
  }

  private companion object {
    /** Sotto 32768, dove Android sceglie le porte per i collegamenti delle altre app. Cambiarla farebbe perdere il board salvato. */
    const val PORT = 28417
    const val ORIGIN = "http://localhost:$PORT"
    const val CACHE_BYTES = 320L * 1024 * 1024
    const val UPDATED = "updated"
    /** Vive quanto il processo: la schermata può ricrearsi, la porta è una sola. */
    var server: LocalServer? = null
  }
}

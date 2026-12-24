package app.arbiter

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import org.json.JSONObject

/**
 * La fotocamera sopra la pagina: anteprima, scatto o scelta dalla galleria, lettura. La pagina resta aperta sotto, e la
 * foto non le arriva: solo le righe lette. La foto non si salva, tranne che nelle build di prova (vedi [keep]).
 */
class CameraPanel(private val activity: ComponentActivity, private val parent: ViewGroup) {
  private val permission = activity.registerForActivityResult(RequestPermission()) { granted -> if (granted) start() else say(R.string.no_permission) }
  private val picker = activity.registerForActivityResult(PickVisualMedia()) { uri -> if (uri != null) read { decode(uri) } }
  private val worker = Executors.newSingleThreadExecutor()
  private val text by lazy { PhotoText() }

  private var view: View? = null
  private var answer: ((JSONObject) -> Unit)? = null
  private var cameras: ProcessCameraProvider? = null
  private var capture: ImageCapture? = null

  val isOpen: Boolean get() = view != null

  /** Apre la fotocamera. `answer` arriva una volta sola: le righe, chiusa, o un errore (src/adapters/android/androidCamera.ts). */
  fun open(answer: (JSONObject) -> Unit) {
    finish(JSONObject().put("closed", true))
    this.answer = answer
    view = activity.layoutInflater.inflate(R.layout.camera, parent, false).also(parent::addView)
    find<Button>(R.id.shoot).apply { isEnabled = false }.setOnClickListener { shoot() }
    find<Button>(R.id.gallery).setOnClickListener { picker.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
    find<Button>(R.id.close).setOnClickListener { close() }
    if (activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) start()
    else permission.launch(Manifest.permission.CAMERA)
  }

  fun close() = finish(JSONObject().put("closed", true))

  private fun finish(result: JSONObject) {
    val reply = answer ?: return
    answer = null
    cameras?.unbindAll()
    capture = null
    parent.removeView(view)
    view = null
    reply(result)
  }

  private fun <T : View> find(id: Int): T = view!!.findViewById(id)

  private fun say(message: Int) {
    if (!isOpen) return
    find<TextView>(R.id.message).apply { setText(message); visibility = View.VISIBLE }
    find<Button>(R.id.shoot).visibility = View.GONE
  }

  private fun start() {
    val provider = ProcessCameraProvider.getInstance(activity)
    provider.addListener({
      if (isOpen) try {
        cameras = provider.get().also(::bind)
      } catch (_: Exception) {
        say(R.string.no_camera)
      }
    }, activity.mainExecutor)
  }

  private fun bind(cameras: ProcessCameraProvider) {
    // 4:3 è il formato del sensore: l'anteprima mostra tutto quello che finirà nella foto. La foto alla risoluzione
    // più alta, perché i titoli delle carte su un tavolo sono piccoli.
    val ratio = AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY
    val previewView = find<PreviewView>(R.id.preview).apply { scaleType = PreviewView.ScaleType.FIT_CENTER }
    val preview = Preview.Builder().setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(ratio).build()).build()
    val photo = ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
      .setResolutionSelector(
        ResolutionSelector.Builder().setAspectRatioStrategy(ratio).setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY).build(),
      ).build()
    preview.surfaceProvider = previewView.surfaceProvider
    cameras.unbindAll()
    cameras.bindToLifecycle(activity, CameraSelector.DEFAULT_BACK_CAMERA, preview, photo)
    capture = photo
    find<Button>(R.id.shoot).isEnabled = true
  }

  private fun shoot() {
    find<Button>(R.id.shoot).isEnabled = false
    capture!!.takePicture(activity.mainExecutor, object : ImageCapture.OnImageCapturedCallback() {
      override fun onCaptureSuccess(image: ImageProxy) {
        if (isOpen) read { image.use { upright(it.toBitmap(), it.imageInfo.rotationDegrees) } } else image.close()
      }
      override fun onError(error: ImageCaptureException) = say(R.string.no_camera)
    })
  }

  /** Legge la foto e chiude con le righe trovate. Nell'attesa si vede la foto, ferma, e a che punto è la lettura. */
  private fun read(load: () -> Bitmap) {
    val asked = answer ?: return
    // Chiusa, o riaperta per un'altra foto: questa lettura non interessa più.
    val cancelled = { answer !== asked }
    val onUi = { action: () -> Unit -> activity.runOnUiThread { if (!cancelled()) action() } }
    for (id in listOf(R.id.shoot, R.id.gallery, R.id.message)) find<View>(id).visibility = View.GONE
    find<ProgressBar>(R.id.progress).apply { progress = 0; visibility = View.VISIBLE }
    find<Button>(R.id.close).setText(R.string.cancel)
    worker.execute {
      val result = try {
        val photo = load()
        onUi {
          cameras?.unbindAll()
          find<ImageView>(R.id.photo).apply { setImageBitmap(photo); visibility = View.VISIBLE }
          find<ProgressBar>(R.id.progress).contentDescription = activity.getString(R.string.reading)
        }
        val lines = text.read(photo, cancelled) { percent -> onUi { find<ProgressBar>(R.id.progress).progress = percent } }
        if (BuildConfig.DEBUG) keep(photo)
        JSONObject().put("lines", lines)
      } catch (_: Exception) {
        JSONObject().put("error", activity.getString(R.string.unreadable))
      }
      onUi { finish(result) }
    }
  }

  private fun upright(photo: Bitmap, degrees: Int): Bitmap {
    if (degrees == 0) return photo
    return Bitmap.createBitmap(photo, 0, 0, photo.width, photo.height, Matrix().apply { postRotate(degrees.toFloat()) }, true)
  }

  /** Una foto della galleria, diritta, e non più grande di quelle della fotocamera. */
  private fun decode(uri: Uri): Bitmap =
    ImageDecoder.decodeBitmap(ImageDecoder.createSource(activity.contentResolver, uri)) { decoder, info, _ ->
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      val scale = MAX_SIDE.toFloat() / max(info.size.width, info.size.height)
      if (scale < 1) decoder.setTargetSize((info.size.width * scale).toInt(), (info.size.height * scale).toInt())
    }

  /** Solo nelle build di prova: l'ultima foto letta resta nei file privati dell'app, per capire che cosa non si è letto. */
  private fun keep(photo: Bitmap) {
    File(activity.filesDir, "last-photo.jpg").outputStream().use { photo.compress(Bitmap.CompressFormat.JPEG, 95, it) }
  }

  private companion object {
    const val MAX_SIDE = 4096
  }
}

package app.arbiter

import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Rect
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

/**
 * Le righe di testo di una foto, lette da ML Kit sul telefono. Restituisce i TextLine di src/domain/cardRecognition.ts.
 * Quanto trova e in quanto tempo è in ARCHITECTURE_NOTES.md, sezione 14.4.
 */
class PhotoText {
  private val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

  /**
   * Legge la foto intera e poi a riquadri, che fanno trovare i nomi più piccoli, ogni volta diritta e capovolta. La
   * stessa riga torna quindi più volte: le confronta il riconoscimento dei nomi. Si chiama fuori dal thread della UI.
   */
  fun read(photo: Bitmap, cancelled: () -> Boolean, onProgress: (Int) -> Unit): JSONArray {
    // Una foto piccola si ingrandisce: sotto i 16 pixel di altezza ML Kit legge male.
    val small = max(photo.width, photo.height) < 2400
    val zoom = if (small) 2f else 1f
    val parts = listOf(Rect(0, 0, photo.width, photo.height)) + tiles(photo.width, photo.height, if (small) 640 else 960)
    val lines = JSONArray()
    for ((done, part) in parts.withIndex()) {
      for (turn in TURNS) if (!cancelled()) read(photo, part, turn, zoom, lines)
      onProgress(100 * (done + 1) / parts.size)
    }
    return lines
  }

  /** Riquadri che si sovrappongono: un titolo tagliato dal bordo di uno sta intero in quello accanto. */
  private fun tiles(width: Int, height: Int, size: Int): List<Rect> {
    val starts = { length: Int -> (0 until max(1, length - OVERLAP) step size - OVERLAP) }
    return starts(height).flatMap { top -> starts(width).map { left -> Rect(left, top, min(width, left + size), min(height, top + size)) } }
  }

  private fun read(photo: Bitmap, part: Rect, turn: Int, zoom: Float, lines: JSONArray) {
    // Si girano i pixel: l'angolo che si può dare a ML Kit con la foto non cambia le righe che trova.
    val matrix = Matrix().apply { postRotate(turn.toFloat()); postScale(zoom, zoom) }
    val piece = Bitmap.createBitmap(photo, part.left, part.top, part.width(), part.height(), matrix, true)
    val text = Tasks.await(reader.process(InputImage.fromBitmap(piece, 0)))
    if (piece !== photo) piece.recycle()
    for (line in text.textBlocks.flatMap { it.lines }) {
      val box = line.boundingBox ?: continue
      val width = (box.width() / zoom).roundToInt()
      val height = (box.height() / zoom).roundToInt()
      val left = (box.left / zoom).roundToInt()
      val top = (box.top / zoom).roundToInt()
      // Nei pixel della foto diritta.
      val x = part.left + if (turn == 180) part.width() - left - width else left
      val y = part.top + if (turn == 180) part.height() - top - height else top
      lines.put(
        JSONObject().put("text", line.text).put("confidence", line.confidence.toDouble())
          .put("box", JSONObject().put("x", x).put("y", y).put("width", width).put("height", height)),
      )
    }
  }

  private companion object {
    val TURNS = listOf(0, 180)
    const val OVERLAP = 200
  }
}

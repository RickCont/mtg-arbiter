package app.arbiter

import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URISyntaxException
import java.util.concurrent.Executors

/** Un file dell'app: quanto è lungo e il suo contenuto. */
class SiteFile(val length: Int, val content: InputStream)

/**
 * Dà alla WebView i file dell'app, su http://localhost. Servirebbe anche shouldInterceptRequest, più semplice, ma i suoi
 * file non entrano nella cache della WebView: il motore compilato non si conserverebbe, e a ogni partita la memoria
 * salirebbe oltre 1 GB (ARCHITECTURE_NOTES.md, sezione 14.2).
 *
 * Ascolta solo dentro il telefono, e dà solo i file dell'APK, che non hanno niente di privato.
 */
class LocalServer(port: Int, private val open: (String) -> SiteFile?) {
  // La porta è sempre la stessa: il board salvato appartiene all'indirizzo, porta compresa.
  private val socket = ServerSocket().apply {
    reuseAddress = true
    bind(InetSocketAddress(InetAddress.getByName("127.0.0.1"), port))
  }
  val port: Int get() = socket.localPort
  private val pool = Executors.newCachedThreadPool { task -> Thread(task, "server").apply { isDaemon = true } }

  init {
    pool.execute {
      while (!socket.isClosed) {
        val client = try { socket.accept() } catch (_: IOException) { continue }
        pool.execute { client.use { try { serve(it) } catch (_: IOException) { /* la pagina ha chiuso il collegamento */ } } }
      }
    }
  }

  fun close() {
    socket.close()
    pool.shutdownNow()
  }

  /** Le richieste di un collegamento, una dopo l'altra, finché la pagina lo tiene aperto. */
  private fun serve(client: Socket) {
    client.soTimeout = 30_000
    client.tcpNoDelay = true
    val input = BufferedInputStream(client.getInputStream())
    val output = BufferedOutputStream(client.getOutputStream(), 1 shl 16)
    while (true) {
      val request = readLine(input)?.split(' ') ?: return
      var host = ""
      while (true) {
        val header = readLine(input) ?: return
        if (header.isEmpty()) break
        if (header.startsWith("host:", ignoreCase = true)) host = header.substring(5).trim()
      }
      if (request.size != 3) return
      answer(request[0], request[1], host, output)
      output.flush()
    }
  }

  private fun answer(method: String, target: String, host: String, output: BufferedOutputStream) {
    if (method != "GET" && method != "HEAD") return head(output, "405 Method Not Allowed", 0)
    // Un sito aperto nel browser potrebbe far puntare un suo nome a questo indirizzo: si risponde solo al nostro.
    if (host != "localhost:$port") return head(output, "403 Forbidden", 0)
    val path = try { URI(target).path.orEmpty().trimStart('/') } catch (_: URISyntaxException) { return head(output, "400 Bad Request", 0) }
    if (path.split('/').contains("..")) return head(output, "400 Bad Request", 0)

    var name = path.ifEmpty { INDEX }
    var zipped = false
    var file = open(name)
    if (file == null) {
      file = open("$name.gzip")
      zipped = file != null
    }
    // L'indirizzo di una partita ricaricata, per esempio /game/abc, è una pagina dell'app.
    if (file == null && !name.substringAfterLast('/').contains('.')) {
      name = INDEX
      file = open(name)
    }
    if (file == null) return head(output, "404 Not Found", 0)
    file.content.use {
      head(
        output, "200 OK", file.length,
        "Content-Type: ${TYPES[name.substringAfterLast('.')] ?: "application/octet-stream"}",
        // I file cambiano solo con un aggiornamento dell'app, che svuota la cache (MainActivity).
        "Cache-Control: ${if (name == INDEX) "no-cache" else "public, max-age=31536000, immutable"}",
        *(if (zipped) arrayOf("Content-Encoding: gzip") else emptyArray()),
      )
      if (method == "GET") it.copyTo(output, 1 shl 16)
    }
  }

  private fun head(output: BufferedOutputStream, status: String, length: Int, vararg headers: String) {
    val lines = listOf("HTTP/1.1 $status", "Content-Length: $length", "X-Content-Type-Options: nosniff") + headers
    output.write(lines.joinToString("\r\n", postfix = "\r\n\r\n").toByteArray(Charsets.ISO_8859_1))
  }

  /** Una riga della richiesta, senza l'a capo. Null se il collegamento è chiuso, o se la riga è troppo lunga per essere nostra. */
  private fun readLine(input: InputStream): String? {
    val line = StringBuilder()
    while (line.length < 16_384) {
      when (val c = input.read()) {
        -1 -> return null
        '\n'.code -> return line.toString()
        '\r'.code -> Unit
        else -> line.append(c.toChar())
      }
    }
    return null
  }

  private companion object {
    const val INDEX = "index.html"
    val TYPES = mapOf(
      "html" to "text/html; charset=utf-8", "js" to "text/javascript; charset=utf-8", "css" to "text/css; charset=utf-8",
      "json" to "application/json", "webmanifest" to "application/manifest+json", "wasm" to "application/wasm",
      "svg" to "image/svg+xml", "png" to "image/png", "webp" to "image/webp", "jpg" to "image/jpeg", "ico" to "image/x-icon",
      "woff2" to "font/woff2", "mp3" to "audio/mpeg", "m4a" to "audio/mp4",
    )
  }
}

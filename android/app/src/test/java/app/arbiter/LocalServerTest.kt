package app.arbiter

import java.net.Socket
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LocalServerTest {
  private val files = mapOf("index.html" to "pagina", "assets/app.js" to "codice", "phase/engine.wasm.gzip" to "motore")
  private val opened = mutableListOf<String>()
  private val server = LocalServer(0) { path ->
    opened += path
    files[path]?.let { SiteFile(it.length, it.byteInputStream()) }
  }

  @After fun close() = server.close()

  private fun ask(vararg requests: String): String =
    Socket("127.0.0.1", server.port).use { socket ->
      socket.getOutputStream().write(requests.joinToString("").toByteArray())
      socket.shutdownOutput()
      socket.getInputStream().readBytes().decodeToString()
    }

  private fun get(path: String, method: String = "GET", host: String = "localhost:${server.port}") = "$method $path HTTP/1.1\r\nHost: $host\r\n\r\n"

  @Test fun `dà i file con il loro tipo, da tenere in cache`() {
    val answer = ask(get("/assets/app.js?v=1"))
    assertTrue(answer.startsWith("HTTP/1.1 200 OK\r\n"))
    assertTrue(answer.contains("Content-Type: text/javascript"))
    assertTrue(answer.contains("immutable"))
    assertTrue(answer.endsWith("\r\n\r\ncodice"))
  }

  @Test fun `la pagina si ricontrolla sempre, e vale per ogni indirizzo dell'app`() {
    for (path in listOf("/", "/game/abc")) {
      val answer = ask(get(path))
      assertTrue(answer.contains("Cache-Control: no-cache"))
      assertTrue(answer.endsWith("pagina"))
    }
  }

  @Test fun `il motore arriva compresso, con il tipo che serve per compilarlo mentre arriva`() {
    val answer = ask(get("/phase/engine.wasm"))
    assertTrue(answer.contains("Content-Encoding: gzip"))
    assertTrue(answer.contains("Content-Type: application/wasm"))
  }

  @Test fun `più richieste sullo stesso collegamento`() {
    assertEquals(2, Regex("HTTP/1.1 200 OK").findAll(ask(get("/"), get("/assets/app.js"))).count())
  }

  @Test fun `un file che non c'è non è la pagina`() = assertTrue(ask(get("/audio/manca.m4a")).startsWith("HTTP/1.1 404"))

  @Test fun `HEAD non manda il contenuto`() = assertFalse(ask(get("/", method = "HEAD")).contains("pagina"))

  @Test fun `rifiuta altri metodi, altri nomi e percorsi fuori dall'app`() {
    assertTrue(ask(get("/", method = "POST")).startsWith("HTTP/1.1 405"))
    assertTrue(ask(get("/", host = "example.com:${server.port}")).startsWith("HTTP/1.1 403"))
    assertTrue(ask(get("/../segreto")).startsWith("HTTP/1.1 400"))
    assertTrue(ask(get("/%2e%2e/segreto")).startsWith("HTTP/1.1 400"))
    assertEquals(emptyList<String>(), opened)
  }
}

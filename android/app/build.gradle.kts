import java.util.zip.GZIPOutputStream

plugins { id("com.android.application") }

/**
 * I file dell'app, da dist/ (npm run build) agli asset dell'APK. Restano fuori quelli che qui non servono: il service
 * worker e i suoi pacchetti, il lettore di foto della pagina, i dati completi delle carte, il draft e la musica (41 MB).
 * Il motore si comprime qui, e non nell'APK, perché così il server lo manda com'è: 18 MB invece di 58. Oltre 40 MB la
 * WebView non lo terrebbe nella sua cache, e a ogni partita dovrebbe compilarlo da capo (ARCHITECTURE_NOTES.md, 14.2).
 */
abstract class SiteAssets : DefaultTask() {
  @get:InputDirectory @get:PathSensitive(PathSensitivity.RELATIVE) abstract val dist: DirectoryProperty
  @get:OutputDirectory abstract val output: DirectoryProperty
  @get:Inject abstract val fs: FileSystemOperations

  @TaskAction fun run() {
    val site = output.get().dir("site").asFile
    fs.sync {
      from(dist)
      into(site)
      exclude("sw.js", "**/*.map", "card-shards/*.bin", "card-shards/packs.json", "audio/music/**")
      exclude("assets/ocrWorker-*", "assets/ort-wasm-*", "assets/*.onnx", "assets/dict-*")
      exclude("phase/card-data.json", "phase/scryfall-data.json", "phase/assets/draft_wasm*")
    }
    site.walk().filter { it.extension == "wasm" }.toList().forEach { file ->
      GZIPOutputStream(File("${file.path}.gzip").outputStream()).use { zip -> file.inputStream().use { it.copyTo(zip) } }
      file.delete()
    }
  }
}

val siteAssets = tasks.register<SiteAssets>("siteAssets") { dist = rootProject.layout.projectDirectory.dir("../dist") }

android {
  namespace = "app.arbiter"
  compileSdk = 36
  defaultConfig {
    applicationId = "app.arbiter"
    minSdk = 29
    targetSdk = 36
    versionCode = 1
    versionName = "0.1"
    ndk { abiFilters += "arm64-v8a" }
  }
  buildFeatures { buildConfig = true }
  androidResources { noCompress += listOf("gzip", "jsonz") }
}

androidComponents { onVariants { it.sources.assets?.addGeneratedSourceDirectory(siteAssets, SiteAssets::output) } }

dependencies {
  implementation("androidx.activity:activity-ktx:1.12.4")
  implementation("androidx.webkit:webkit:1.17.1")
  implementation("androidx.camera:camera-camera2:1.6.2")
  implementation("androidx.camera:camera-lifecycle:1.6.2")
  implementation("androidx.camera:camera-view:1.6.2")
  implementation("com.google.mlkit:text-recognition:16.0.1")
  testImplementation("junit:junit:4.13.2")
}

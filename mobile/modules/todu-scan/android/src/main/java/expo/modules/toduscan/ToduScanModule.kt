package expo.modules.toduscan

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.max

// 토두 뒤(땅 위 띠)에 글·그림이 실제로 있는지 칸마다 알려 준다.
// 토두 판(roamer)을 잠깐 빼고 화면의 그 띠만 작은 그림으로 그려, 배경색과 다른 점의 비율을 칸별로 센다.
// 한 번의 UI 스레드 작업 안에서 빼고·그리고·되돌려서 화면엔 깜빡임이 없다.
class ToduScanModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ToduScan")

    AsyncFunction("scan") { tag: Int, stripDp: Double, colDp: Double ->
      val roamer = appContext.findView<View>(tag) ?: return@AsyncFunction null
      val root = roamer.rootView
      if (root.width <= 0 || roamer.height <= 0) return@AsyncFunction null
      val density = roamer.resources.displayMetrics.density
      val loc = IntArray(2)
      roamer.getLocationInWindow(loc)
      val ground = loc[1] + roamer.height
      val stripPx = (stripDp * density).toFloat()
      val scale = 0.5f // 반 크기로만 그려도 글자 획은 남음(빠르게)
      val w = max(1, (root.width * scale).toInt())
      val h = max(1, (stripPx * scale).toInt())
      val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      canvas.scale(scale, scale)
      canvas.translate(0f, -(ground - stripPx))
      val was = roamer.visibility
      roamer.visibility = View.INVISIBLE
      try { root.draw(canvas) } finally { roamer.visibility = was }
      val px = IntArray(w * h)
      bitmap.getPixels(px, 0, w, 0, 0, w, h)
      bitmap.recycle()
      columns(px, w, h, max(1, (colDp * density * scale).toInt()))
    }.runOnQueue(Queues.MAIN)
  }

  private fun far(a: Int, b: Int) =
    max(abs((a shr 16 and 255) - (b shr 16 and 255)), max(abs((a shr 8 and 255) - (b shr 8 and 255)), abs((a and 255) - (b and 255)))) > 40

  // 칸마다 배경과 다른 점의 비율(0~1). 한 색으로 가로지르는 줄(구분선)은 글·그림이 아니라서 뺌.
  private fun columns(px: IntArray, w: Int, h: Int, col: Int): List<Double> {
    val counts = HashMap<Int, Int>()
    for (c in px) { val k = c and 0xF0F0F0; counts[k] = (counts[k] ?: 0) + 1 }
    val bg = counts.maxByOrNull { it.value }!!.key or 0x080808
    val n = (w + col - 1) / col
    val busy = IntArray(n)
    val rows = IntArray(n)
    for (y in 0 until h) {
      val o = y * w
      var diff = 0
      var lineColor = 0
      var same = 0
      for (x in 0 until w) {
        val c = px[o + x]
        if (far(c, bg)) { if (diff == 0) lineColor = c; diff++; if (!far(c, lineColor)) same++ }
      }
      if (diff > w * 0.9 && same > diff * 0.9) continue
      for (x in 0 until w) { val i = x / col; rows[i]++; if (far(px[o + x], bg)) busy[i]++ }
    }
    return List(n) { i -> if (rows[i] == 0) 0.0 else busy[i].toDouble() / rows[i] }
  }
}

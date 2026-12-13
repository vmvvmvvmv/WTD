package com.xkvk11.DusthealthAIMobile

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.pm.PackageManager
import android.os.Build
import android.widget.RemoteViews
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

// 홈 화면 위젯 목록(갤럭시 위젯 고르기·추가 창)의 미리보기 그림을 지금 날씨 장면 그림으로 바꿉니다(안드로이드 15 이상).
// 그림은 res/drawable-nodpi/<위젯>_preview_<장면>.png. 4×4 달력은 기본이 흰색이라 바꾸지 않습니다.
// 이 기능은 시스템이 호출 횟수를 제한하므로, 장면이 바뀌었을 때만 부르고 성공한 장면을 기억합니다.
class WidgetPreviewModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "WidgetPreview"

  @ReactMethod
  fun setScene(scene: String, promise: Promise) {
    if (Build.VERSION.SDK_INT < 35) return promise.resolve(false)
    val prefs = context.getSharedPreferences("widget_preview", 0)
    // 앱을 새로 깔면 그림의 리소스 번호가 바뀔 수 있어, 날씨가 같아도 설치마다 한 번은 다시 넣는다.
    val installed = context.packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0)).lastUpdateTime
    val key = "$scene@$installed"
    if (prefs.getString("scene", null) == key) return promise.resolve(true)
    val suffix = scene.replace(Regex("([A-Z])")) { "_" + it.value.lowercase() }
    val manager = AppWidgetManager.getInstance(context)
    var allSet = true
    for (widget in listOf("TodayWidget", "TodaySmallWidget", "TodayLineWidget", "TodayTallWidget")) {
      val image = context.resources.getIdentifier("${widget.lowercase()}_preview_$suffix", "drawable", context.packageName)
      if (image == 0) { allSet = false; continue }
      val views = RemoteViews(context.packageName, R.layout.widget_preview_image)
      views.setImageViewResource(R.id.widget_preview_image, image)
      val provider = ComponentName(context, "com.xkvk11.DusthealthAIMobile.widget.$widget")
      allSet = try {
        manager.setWidgetPreview(provider, AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN, views) && allSet
      } catch (e: Exception) { false }
    }
    if (allSet) prefs.edit().putString("scene", key).apply()
    promise.resolve(allSet)
  }
}

class WidgetPreviewPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(WidgetPreviewModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

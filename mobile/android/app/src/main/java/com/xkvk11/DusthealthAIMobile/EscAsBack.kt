package com.xkvk11.DusthealthAIMobile

import android.view.KeyEvent
import android.view.Window
import com.facebook.react.interfaces.ExtraWindowEventListener

// 안드로이드 14+ 창(Dialog)은 ESC 키(외부 키보드)를 누르는 순간 스스로 닫혀 앱(JS)이 모른다.
// 그러면 앱은 창이 열린 줄 알아 '일정 추가' 등이 안 먹는다. React Native 창(Modal)이 뜰 때마다
// 그 창으로 오는 ESC를 뒤로 가기 키로 바꿔, 뒤로 가기와 똑같이 앱이 처리하게 한다(바뀐 내용이 있으면 묻기 등).
object EscAsBack : ExtraWindowEventListener {
  override fun onExtraWindowCreate(window: Window) {
    val base = window.callback ?: return
    if (base !is Callback) window.callback = Callback(base)
  }

  override fun onExtraWindowDestroy(window: Window) = Unit

  private class Callback(private val base: Window.Callback) : Window.Callback by base {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
      base.dispatchKeyEvent(
        if (event.keyCode != KeyEvent.KEYCODE_ESCAPE) event
        else KeyEvent(event.downTime, event.eventTime, event.action, KeyEvent.KEYCODE_BACK, event.repeatCount, event.metaState, event.deviceId, event.scanCode, event.flags, event.source)
      )
  }
}

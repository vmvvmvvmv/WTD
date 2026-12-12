# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# expo-notifications는 예약 알림을 Java 직렬화(NotificationContent.writeObject)로 저장한다. 라이브러리 규칙이 앱에 안 붙어
# 줄이기가 이 메서드를 지웠고, 출시 빌드에서 일정 알림 예약이 전부 NotSerializableException으로 실패했다.
-keep class expo.modules.notifications.** { *; }
# expo는 앱이 꺼져 있을 때 JS를 띄우는 로더를 이름으로 찾는다(Class.forName). 줄이기가 이 클래스를 지워 백그라운드 작업이 돌지 못했다.
-keep class expo.modules.adapters.react.apploader.** { *; }
# SDK 58의 최적화 설정(proguard-android-optimize.txt)에서 R8이 expo-background-task의 "이미 예약됐으면 건너뜀" 가드를 지웠다.
# 그러면 앱이 깨어날 때마다 백그라운드 작업이 취소되고 30분 뒤로 다시 밀린다. 이 모듈과 WorkManager 상태 클래스는 최적화하지 않는다.
-keep class expo.modules.backgroundtask.** { *; }
-keep class androidx.work.WorkInfo { *; }
-keep enum androidx.work.WorkInfo$State { *; }

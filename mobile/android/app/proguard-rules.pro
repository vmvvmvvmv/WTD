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

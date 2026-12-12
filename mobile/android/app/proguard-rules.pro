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
# SDK 58(AGP 9)부터 기본이 최적화 설정(proguard-android-optimize.txt)인데, 최적화를 켜니 R8이 WorkManager 데이터베이스 생성자를 지워
# 앱이 켜자마자 죽었고 expo-background-task의 "이미 예약됐으면 건너뜀" 가드도 지웠다. SDK 57까지처럼 줄이기·이름 바꾸기만 하고 최적화는 끈다.
-dontoptimize
# WorkManager 2.10.5(SDK 58)는 자기 데이터베이스(WorkDatabase_Impl) keep 규칙을 빼고 Room에 맡기는데, 같이 들어온 room-runtime 2.6.1 규칙은
# 클래스만 남기고 생성자는 안 지켜서 줄이기가 생성자를 지웠다. WorkManager가 시작하지 못해 앱이 켜자마자 죽었다.
-keep class * extends androidx.room.RoomDatabase { <init>(); }

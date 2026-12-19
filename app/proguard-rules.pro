# LibretroDroid usa JNI: manter classes e campos
-keep class com.swordfish.libretrodroid.** { *; }
-dontwarn com.swordfish.libretrodroid.**

# Ponte JavaScript dos jogos embutidos (Phaser)
-keepclassmembers class com.atx.launcher.games.WebGameActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface

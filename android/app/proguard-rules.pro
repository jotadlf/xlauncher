# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Capacitor: manter plugins nativos (chamados por reflexão)
-keep class com.atx.estoa.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }

# Biblioteca: libkiwix/libzim usam JNI (nomes de classes e campos fixos)
-keep class org.kiwix.** { *; }
-keep class com.getkeepsafe.relinker.** { *; }

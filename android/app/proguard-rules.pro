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
# --- Etapa 5: núcleo do Briar (regras do briar-android, sem as de interface) ---
-dontobfuscate
-keepattributes SourceFile, LineNumberTable, *Annotation*, Signature, InnerClasses, EnclosingMethod
-keep,includedescriptorclasses class org.briarproject.** { *; }
-keep class javax.inject.**
-keep class org.h2.Driver { *; }
-keep class org.h2.engine.Engine { *; }
-keep class org.h2.store.fs.** { *; }
-keep class org.h2.mvstore.db.MVTableEngine { *; }
-dontwarn org.h2.**
-dontnote org.h2.**
-keep class dagger.** { *; }
-dontwarn dagger.**
-keep class net.i2p.crypto.eddsa.** { *; }
-keep class org.whispersystems.curve25519.** { *; }
-keep interface com.fasterxml.jackson.databind.annotation.JsonSerialize
-keep @com.fasterxml.jackson.databind.annotation.JsonSerialize class * { *; }
-keep class com.rometools.rome.feed.synd.impl.** { *; }
-keep class com.rometools.rome.io.impl.** { *; }
-dontwarn javax.xml.stream.**
-dontwarn org.jaxen.**
-dontwarn java.nio.**
-dontwarn org.codehaus.mojo.animal_sniffer.IgnoreJRERequirement
-dontwarn org.slf4j.impl.**
-dontwarn org.conscrypt.**
-dontwarn sun.security.x509.X509Key
-dontwarn sun.misc.Unsafe
-dontwarn com.fasterxml.jackson.databind.ext.Java7SupportImpl
-dontwarn java.beans.**
-dontwarn javax.annotation.**

# Mapas: rotas offline (BRouter, MIT)
-keep class btools.** { *; }
-dontwarn btools.**

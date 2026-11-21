plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.atx.launcher"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.atx.launcher"
        minSdk = 21
        targetSdk = 34
        versionCode = 11
        versionName = "1.10"
    }

    signingConfigs {
        create("fixed") {
            storeFile = file("launcher.jks")
            storePassword = "xlauncher"
            keyAlias = "xlauncher"
            keyPassword = "xlauncher"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("fixed")
        }
        debug { signingConfig = signingConfigs.getByName("fixed") }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.core:core:1.12.0")
}

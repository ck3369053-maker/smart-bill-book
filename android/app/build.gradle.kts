plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.smartbillbook.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.smartbillbook.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        // Always defaults to Google's official Adaptive Banner TEST Ad Unit ID during development.
        // Do NOT hardcode real production AdMob IDs in source control.
        val configuredBannerId = (project.findProperty("ADMOB_BANNER_AD_UNIT_ID") as String?)
            ?: "ca-app-pub-3940256099942544/9214589741"
        buildConfigField("String", "ADMOB_BANNER_AD_UNIT_ID", "\"$configuredBannerId\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            // Official Google Mobile Ads Adaptive Banner Test Ad Unit ID
            buildConfigField(
                "String",
                "ADMOB_BANNER_AD_UNIT_ID",
                "\"ca-app-pub-3940256099942544/9214589741\""
            )
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.material:material:1.12.0")

    // Official Google Mobile Ads Android SDK (Bottom Adaptive Banner only)
    implementation("com.google.android.gms:play-services-ads:23.6.0")
}

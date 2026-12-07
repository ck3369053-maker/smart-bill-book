plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ck3369053.smartbillbook"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ck3369053.smartbillbook"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        // Google AdMob Bottom Adaptive Banner Ad Unit ID
        val configuredBannerId = (project.findProperty("ADMOB_BANNER_AD_UNIT_ID") as String?)
            ?: "ca-app-pub-4100990672727786/9325070991"
        buildConfigField("String", "ADMOB_BANNER_AD_UNIT_ID", "\"$configuredBannerId\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        debug {
            buildConfigField(
                "String",
                "ADMOB_BANNER_AD_UNIT_ID",
                "\"ca-app-pub-4100990672727786/9325070991\""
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

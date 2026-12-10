plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.ck3369053.smartbillbook"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.ck3369053.smartbillbook"
        minSdk = 24
        targetSdk = 36
        versionCode = (project.findProperty("ANDROID_VERSION_CODE") as String?)?.toIntOrNull()
            ?: System.getenv("ANDROID_VERSION_CODE")?.toIntOrNull()
            ?: 1
        versionName = (project.findProperty("ANDROID_VERSION_NAME") as String?)?.takeIf { it.isNotBlank() }
            ?: System.getenv("ANDROID_VERSION_NAME")?.takeIf { it.isNotBlank() }
            ?: "1.0.0"

        // Google AdMob Bottom Adaptive Banner Ad Unit ID
        val configuredBannerId = (project.findProperty("ADMOB_BANNER_AD_UNIT_ID") as String?)
            ?: "ca-app-pub-4100990672727786/9325070991"
        buildConfigField("String", "ADMOB_BANNER_AD_UNIT_ID", "\"$configuredBannerId\"")
    }

    buildFeatures {
        buildConfig = true
    }

    val releaseKeystorePath = (project.findProperty("RELEASE_KEYSTORE_PATH") as String?)
        ?: System.getenv("RELEASE_KEYSTORE_PATH")
        ?: ""
    val releaseKeystorePassword = (project.findProperty("RELEASE_KEYSTORE_PASSWORD") as String?)
        ?: System.getenv("RELEASE_KEYSTORE_PASSWORD")
        ?: ""
    val releaseKeyAlias = (project.findProperty("RELEASE_KEY_ALIAS") as String?)
        ?: System.getenv("RELEASE_KEY_ALIAS")
        ?: ""
    val releaseKeyPassword = (project.findProperty("RELEASE_KEY_PASSWORD") as String?)
        ?: System.getenv("RELEASE_KEY_PASSWORD")
        ?: ""
    val hasReleaseSigning = releaseKeystorePath.isNotBlank()
        && file(releaseKeystorePath).exists()
        && releaseKeystorePassword.isNotBlank()
        && releaseKeyAlias.isNotBlank()
        && releaseKeyPassword.isNotBlank()

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseKeystorePath)
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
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
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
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

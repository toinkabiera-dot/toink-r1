plugins {
    id("com.android.application")
}

android {
    namespace = "com.r1loyalty.wrapper"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.r1loyalty.wrapper"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    flavorDimensions += "experience"

    productFlavors {
        create("customer") {
            dimension = "experience"
            applicationId = "com.r1gasstation.customer"
            buildConfigField("String", "START_URL", "\"https://r1loyalty.com/customer/\"")
            resValue("string", "app_name", "R1 Loyalty")
        }

        create("mobile") {
            dimension = "experience"
            applicationId = "com.r1gasstation.mobile"
            buildConfigField("String", "START_URL", "\"https://r1loyalty.com/mobile/\"")
            resValue("string", "app_name", "R1 Station")
        }

        create("admin") {
            dimension = "experience"
            applicationId = "com.r1gasstation.admin"
            buildConfigField("String", "START_URL", "\"https://r1loyalty.com/admin/\"")
            resValue("string", "app_name", "R1 Admin")
        }
    }
}

# R1 Loyalty Android wrappers

This project builds three Android WebView APKs that open the live R1 Loyalty pages:

| APK | App ID | Start page |
| --- | --- | --- |
| Customer | `com.r1gasstation.customer` | `https://r1loyalty.com/customer/` |
| Staff Mobile | `com.r1gasstation.mobile` | `https://r1loyalty.com/mobile/` |
| Admin | `com.r1gasstation.admin` | `https://r1loyalty.com/admin/` |

The apps require an internet connection. Only the staff app requests camera access for scanning. The admin app supports file selection and sends CSV exports to Android Downloads. Web push notifications are not supported inside these basic WebView wrappers.

Run `bash scripts/build-android-apks.sh` from the workspace root to build debug-signed APKs into `dist/apk/`. These APKs can be sideloaded for testing, but are not Play Store release builds.

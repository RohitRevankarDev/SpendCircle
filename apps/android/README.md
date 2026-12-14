# SpendCircle Android

Native Kotlin and Jetpack Compose companion app. Open this directory in Android Studio and run the `app` configuration (JDK 17, Android SDK 35). Minimum supported Android version is API 26.

The app listens only to payment and messaging app notifications after the user grants Notification access in Android Settings. Matching monetary alerts are kept in a rolling local history and posted to the configured ingestion endpoint using the sync key as a Bearer token. WorkManager retries temporary network and server errors.

The pairing deep link is `spendcircle://pair?url=<encoded-url>&key=<encoded-token>`. The app also accepts the legacy `webhook_url` and `sync_key` query names and defaults to the hosted SpendCircle ingestion URL when no URL is included. Keep pairing links private because they carry the ingestion token.

Alerts are posted as `{ "packageName": "<package>", "title": "<notification title>", "text": "<notification text>", "timestamp": <epoch-ms> }` with `Authorization: Bearer <token>` and `Content-Type: application/json`. The event history is stored encrypted on-device and capped at 25 items.

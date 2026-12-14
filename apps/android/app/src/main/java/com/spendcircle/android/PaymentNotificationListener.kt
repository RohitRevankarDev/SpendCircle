package com.spendcircle.android

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

class PaymentNotificationListener : NotificationListenerService() {
    override fun onListenerConnected() {
        super.onListenerConnected()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        requestRebind(ComponentName(this, PaymentNotificationListener::class.java))
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        if (sbn.packageName !in ALLOWED_PACKAGES) return
        val prefs = SecurePrefs.get(this)
        if (prefs.getString(SyncWorker.KEY_SYNC_KEY, null).isNullOrBlank()) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty().take(MAX_TITLE_LENGTH)
        val text = (
            extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() }
                ?: extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ).orEmpty().trim().take(MAX_TEXT_LENGTH)
        val searchableText = "$title $text"
        if (text.isBlank() || isExcluded(searchableText) || !hasCurrencyMarker(searchableText) || !hasTransactionVerb(searchableText)) return

        val dedupeHash = sha256("${sbn.packageName}|$title|$text")
        if (DuplicateGuard.isDuplicate(this, dedupeHash, System.currentTimeMillis())) return

        val event = SyncEvent(
            id = UUID.randomUUID().toString(),
            packageName = sbn.packageName,
            title = title,
            text = text,
            timestamp = sbn.postTime,
            status = "Sending...",
        )
        EventLogStore.append(this, event)
        SyncWorker.enqueue(this, event.id)
    }

    private fun isExcluded(text: String): Boolean {
        val normalized = text.lowercase()
        return EXCLUDED_PHRASES.any(normalized::contains)
    }

    private fun hasCurrencyMarker(text: String) = CURRENCY_MARKER.containsMatchIn(text)
    private fun hasTransactionVerb(text: String) = TRANSACTION_VERB.containsMatchIn(text)

    companion object {
        private const val KEY_DUPLICATE_HASHES = "recent_notification_hashes"
        private const val MAX_TITLE_LENGTH = 180
        private const val MAX_TEXT_LENGTH = 2_000
        private const val DUPLICATE_WINDOW_MS = 15_000L
        private const val MAX_DUPLICATE_HASHES = 64
        private val ALLOWED_PACKAGES = setOf(
            "com.google.android.apps.nbu.paisa.user",
            "com.phonepe.app",
            "net.one97.paytm",
            "in.org.npci.upiapp",
            "com.dreamplug.androidapp",
            "in.amazon.mShop.android.shopping",
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
        )
        private val EXCLUDED_PHRASES = listOf("otp", "verification code", "failed", "declined", "offer", "cashback up to")
        private val CURRENCY_MARKER = Regex("(?:₹|\\brs\\.?\\s*|\\binr\\b)", RegexOption.IGNORE_CASE)
        private val TRANSACTION_VERB = Regex("\\b(debited|credited|paid|received|sent|spent|deducted|transferred)\\b", RegexOption.IGNORE_CASE)

        private fun sha256(value: String): String = MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
    }

    private object DuplicateGuard {
        @Synchronized
        fun isDuplicate(context: Context, hash: String, now: Long): Boolean {
            val prefs = SecurePrefs.get(context)
            val previous = JSONArray(prefs.getString(KEY_DUPLICATE_HASHES, "[]") ?: "[]")
            val retained = JSONArray()
            var duplicate = false
            for (index in 0 until previous.length()) {
                val entry = previous.optJSONObject(index) ?: continue
                val timestamp = entry.optLong("at")
                if (now - timestamp > DUPLICATE_WINDOW_MS || timestamp > now) continue
                if (entry.optString("hash") == hash) duplicate = true
                retained.put(entry)
            }
            retained.put(JSONObject().put("hash", hash).put("at", now))
            while (retained.length() > MAX_DUPLICATE_HASHES) retained.remove(0)
            prefs.edit().putString(KEY_DUPLICATE_HASHES, retained.toString()).commit()
            return duplicate
        }
    }
}

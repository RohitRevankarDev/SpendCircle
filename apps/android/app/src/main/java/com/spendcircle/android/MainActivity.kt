package com.spendcircle.android

import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.delay

private val SpendCircleColors = lightColorScheme(
    primary = Color(0xFF1B5E3A),
    secondary = Color(0xFF1F9D6B),
    background = Color(0xFFFAF8F3),
    surface = Color(0xFFFFFFFF),
    onPrimary = Color.White,
    onBackground = Color(0xFF1D2A22),
    onSurface = Color(0xFF1D2A22),
)

private data class PairingLink(val uri: Uri, val requestId: Long)

class MainActivity : ComponentActivity() {
    private val pairingLink = mutableStateOf<PairingLink?>(null)
    private var pairingRequestId = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        receivePairIntent(intent)
        val prefs = SecurePrefs.get(this)
        val initialWebhook = prefs.getString(
            SyncWorker.KEY_WEBHOOK_URL,
            SyncWorker.DEFAULT_WEBHOOK_URL,
        ) ?: SyncWorker.DEFAULT_WEBHOOK_URL
        val initialKey = prefs.getString(SyncWorker.KEY_SYNC_KEY, "").orEmpty()
        setContent {
            MaterialTheme(colorScheme = SpendCircleColors) {
                SpendCircleCompanion(
                    initialWebhook = initialWebhook,
                    initialKey = initialKey,
                    pairLink = pairingLink.value,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        receivePairIntent(intent)
    }

    private fun receivePairIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "spendcircle" && uri.host == "pair") {
            pairingLink.value = PairingLink(uri, ++pairingRequestId)
        }
    }
}

@Composable
private fun SpendCircleCompanion(
    initialWebhook: String,
    initialKey: String,
    pairLink: PairingLink?,
) {
    val context = LocalContext.current
    var webhookUrl by remember { mutableStateOf(initialWebhook) }
    var syncKey by remember { mutableStateOf(initialKey) }
    var savedSyncKey by remember { mutableStateOf(initialKey.isNotBlank()) }
    var statusMessage by remember { mutableStateOf("") }
    var errorMessage by remember { mutableStateOf("") }
    var hasListenerAccess by remember { mutableStateOf(hasNotificationAccess(context)) }
    var events by remember { mutableStateOf(EventLogStore.read(context)) }

    LaunchedEffect(pairLink) {
        val uri = pairLink?.uri ?: return@LaunchedEffect
        val pairedWebhook = (uri.getQueryParameter("url")
            ?: uri.getQueryParameter("webhook_url")
            ?: SyncWorker.DEFAULT_WEBHOOK_URL).trim()
        val pairedKey = (uri.getQueryParameter("key")
            ?: uri.getQueryParameter("sync_key")).orEmpty().trim()
        if (isValidWebhookUrl(pairedWebhook) && pairedKey.isNotBlank()) {
            webhookUrl = pairedWebhook
            syncKey = pairedKey
            SecurePrefs.get(context).edit()
                .putString(SyncWorker.KEY_WEBHOOK_URL, pairedWebhook)
                .putString(SyncWorker.KEY_SYNC_KEY, pairedKey)
                .apply()
            savedSyncKey = true
            statusMessage = "Paired with your SpendCircle account"
            errorMessage = ""
        } else {
            errorMessage = "The pairing link is incomplete or invalid. Start pairing again from SpendCircle."
        }
    }

    LaunchedEffect(Unit) {
        while (true) {
            hasListenerAccess = hasNotificationAccess(context)
            savedSyncKey = SecurePrefs.get(context)
                .getString(SyncWorker.KEY_SYNC_KEY, "")
                .orEmpty()
                .isNotBlank()
            events = EventLogStore.read(context)
            delay(2_000)
        }
    }

    fun saveSettings(): Boolean {
        val normalizedUrl = webhookUrl.trim()
        val normalizedKey = syncKey.trim()
        if (!isValidWebhookUrl(normalizedUrl)) {
            errorMessage = "Enter a valid HTTPS webhook URL."
            return false
        }
        if (normalizedKey.isBlank()) {
            errorMessage = "Enter your Personal Sync Key."
            return false
        }
        SecurePrefs.get(context).edit()
            .putString(SyncWorker.KEY_WEBHOOK_URL, normalizedUrl)
            .putString(SyncWorker.KEY_SYNC_KEY, normalizedKey)
            .apply()
        webhookUrl = normalizedUrl
        syncKey = normalizedKey
        savedSyncKey = true
        errorMessage = ""
        statusMessage = "Connection settings saved securely on this device."
        return true
    }

    val isActive = hasListenerAccess && savedSyncKey

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text("SpendCircle", style = MaterialTheme.typography.headlineMedium)
                Text(
                    "Private UPI and bank alert sync",
                    style = MaterialTheme.typography.bodyMedium,
                )
            }

            if (statusMessage.isNotBlank()) {
                Text(
                    statusMessage,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Color(0xFFE7F3EA))
                        .padding(12.dp),
                    color = MaterialTheme.colorScheme.primary,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (errorMessage.isNotBlank()) {
                Text(
                    errorMessage,
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Listener health", style = MaterialTheme.typography.titleMedium)
                        StatusPill(
                            label = if (isActive) "Active & Listening" else "Setup Required",
                            color = if (isActive) Color(0xFF1B5E3A) else Color(0xFF9A6400),
                            background = if (isActive) Color(0xFFE7F3EA) else Color(0xFFFFF1D2),
                        )
                    }
                    Text(
                        if (isActive) {
                            "Notification access and your sync key are ready."
                        } else {
                            "Enable notification access and save your Personal Sync Key to start syncing."
                        },
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedButton(
                        onClick = {
                            context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Open notification access settings") }
                    Text(
                        "Android 13+: if the access toggle is grayed out, open Phone Settings → Apps → SpendCircle → ⋮ → Allow restricted settings.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedButton(
                        onClick = {
                            context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Keep Alive in Background") }
                }
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text("Connection settings", style = MaterialTheme.typography.titleMedium)
                    OutlinedTextField(
                        value = webhookUrl,
                        onValueChange = { webhookUrl = it },
                        label = { Text("Webhook URL") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = syncKey,
                        onValueChange = { syncKey = it },
                        label = { Text("Personal Sync Key") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        TextButton(onClick = {
                            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            syncKey = clipboard.primaryClip
                                ?.takeIf { it.itemCount > 0 }
                                ?.getItemAt(0)
                                ?.coerceToText(context)
                                ?.toString()
                                .orEmpty()
                            if (syncKey.isBlank()) errorMessage = "The clipboard does not contain a sync key."
                            else errorMessage = ""
                        }) { Text("Paste") }
                        Spacer(Modifier.width(8.dp))
                        Button(onClick = { saveSettings() }) { Text("Save") }
                    }
                    OutlinedButton(
                        onClick = {
                            if (saveSettings()) {
                                val testEvent = SyncEvent(
                                    id = UUID.randomUUID().toString(),
                                    packageName = context.packageName,
                                    title = "SpendCircle test alert",
                                    text = "₹1 test alert",
                                    timestamp = System.currentTimeMillis(),
                                    status = "Sending...",
                                )
                                EventLogStore.append(context, testEvent)
                                events = EventLogStore.read(context)
                                SyncWorker.enqueue(context, testEvent.id)
                                statusMessage = "Test alert queued. Check its delivery status in Recent Captured Alerts."
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Send Test Alert (₹1)") }
                    Text(
                        "Your Personal Sync Key is encrypted on this device and sent only over HTTPS.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            Card(modifier = Modifier.fillMaxWidth()) {
                Column(
                    Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Recent Captured Alerts", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Stored on this device only · last ${events.size} of 25",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        TextButton(onClick = {
                            EventLogStore.clear(context)
                            events = emptyList()
                        }) { Text("Clear") }
                    }
                    if (events.isEmpty()) {
                        Text("No payment alerts captured yet.", style = MaterialTheme.typography.bodySmall)
                    } else {
                        events.forEach { event ->
                            HorizontalDivider()
                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        appLabel(event.packageName),
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(20.dp))
                                            .background(Color(0xFFE7F3EA))
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                        color = MaterialTheme.colorScheme.primary,
                                        style = MaterialTheme.typography.labelMedium,
                                        maxLines = 1,
                                    )
                                    DeliveryStatus(status = event.status)
                                }
                                Text(
                                    event.title.ifBlank { appLabel(event.packageName) },
                                    style = MaterialTheme.typography.titleSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    event.text,
                                    style = MaterialTheme.typography.bodySmall,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    formatIstTimestamp(event.timestamp),
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                    }
                }
            }

            Text(
                "SpendCircle reads notifications only from supported UPI and messaging apps. OTPs, failed payments, and promotions are filtered out.",
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun StatusPill(label: String, color: Color, background: Color) {
    Text(
        label,
        modifier = Modifier
            .clip(RoundedCornerShape(20.dp))
            .background(background)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        color = color,
        style = MaterialTheme.typography.labelMedium,
    )
}

@Composable
private fun DeliveryStatus(status: String) {
    val isFailed = status.startsWith("Failed")
    val isSynced = status == "Synced"
    val label = when {
        isFailed -> status
        isSynced -> "Synced"
        else -> "Queued"
    }
    val color = when {
        isFailed -> Color(0xFF9B2525)
        isSynced -> Color(0xFF1B5E3A)
        else -> Color(0xFF9A6400)
    }
    val background = when {
        isFailed -> Color(0xFFFCE8E6)
        isSynced -> Color(0xFFE7F3EA)
        else -> Color(0xFFFFF1D2)
    }
    StatusPill(label, color, background)
}

private fun hasNotificationAccess(context: Context): Boolean =
    NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

private fun isValidWebhookUrl(value: String): Boolean {
    val uri = Uri.parse(value)
    return uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null
}

private fun appLabel(packageName: String): String = when (packageName) {
    "com.google.android.apps.nbu.paisa.user" -> "Google Pay"
    "com.phonepe.app" -> "PhonePe"
    "net.one97.paytm" -> "Paytm"
    "in.org.npci.upiapp" -> "BHIM"
    "com.dreamplug.androidapp" -> "CRED"
    "in.amazon.mShop.android.shopping" -> "Amazon Pay"
    "com.google.android.apps.messaging" -> "Google Messages"
    "com.samsung.android.messaging" -> "Samsung Messages"
    "com.spendcircle.android" -> "SpendCircle Test"
    else -> packageName
}

private fun formatIstTimestamp(timestamp: Long): String {
    val formatter = DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a", Locale.ENGLISH)
        .withZone(ZoneId.of("Asia/Kolkata"))
    return formatter.format(Instant.ofEpochMilli(timestamp)) + " IST"
}

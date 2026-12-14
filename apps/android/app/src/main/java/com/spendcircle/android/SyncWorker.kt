package com.spendcircle.android

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkerParameters
import androidx.work.WorkManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val eventId = inputData.getString(KEY_EVENT_ID) ?: return@withContext Result.failure()
        val event = EventLogStore.read(applicationContext).firstOrNull { it.id == eventId }
            ?: return@withContext Result.failure()
        val prefs = runCatching { SecurePrefs.get(applicationContext) }.getOrElse {
            EventLogStore.updateStatus(applicationContext, eventId, "Could not read secure settings")
            return@withContext Result.failure()
        }
        val endpoint = prefs.getString(KEY_WEBHOOK_URL, DEFAULT_WEBHOOK_URL).orEmpty().trim()
        val syncKey = prefs.getString(KEY_SYNC_KEY, "").orEmpty()
        val webhookUrl = endpoint.toHttpUrlOrNull()?.takeIf { it.isHttps }
        if (webhookUrl == null || syncKey.isBlank()) {
            EventLogStore.updateStatus(applicationContext, eventId, "Failed (Invalid webhook URL or missing sync key)")
            return@withContext Result.failure()
        }

        val payload = JSONObject()
            .put("packageName", event.packageName)
            .put("title", event.title)
            .put("text", event.text)
            .put("timestamp", event.timestamp)
        val request = Request.Builder()
            .url(webhookUrl)
            .header("Authorization", "Bearer $syncKey")
            .header("Content-Type", "application/json")
            .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
            .build()

        EventLogStore.updateStatus(applicationContext, eventId, "Sending...")
        try {
            CLIENT.newCall(request).execute().use { response ->
                when {
                    response.isSuccessful -> {
                        EventLogStore.updateStatus(applicationContext, eventId, "Synced")
                        Result.success()
                    }
                    response.code == 408 || response.code == 425 || response.code == 429 || response.code >= 500 -> {
                        EventLogStore.updateStatus(applicationContext, eventId, "Queued")
                        Result.retry()
                    }
                    response.code == 401 || response.code == 403 -> {
                        EventLogStore.updateStatus(applicationContext, eventId, "Failed (HTTP ${response.code}) - Invalid Sync Key")
                        Result.failure()
                    }
                    else -> {
                        EventLogStore.updateStatus(applicationContext, eventId, "Failed (HTTP ${response.code})")
                        Result.failure()
                    }
                }
            }
        } catch (_: IOException) {
            EventLogStore.updateStatus(applicationContext, eventId, "Queued")
            Result.retry()
        }
    }

    companion object {
        const val KEY_EVENT_ID = "event_id"
        const val KEY_WEBHOOK_URL = "webhook_url"
        const val KEY_SYNC_KEY = "sync_key"
        const val DEFAULT_WEBHOOK_URL = "https://spendcircle-azure.vercel.app/api/v1/ingest/notification"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
        private val CLIENT = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .build()

        fun enqueue(context: Context, eventId: String) {
            val request = OneTimeWorkRequestBuilder<SyncWorker>()
                .setInputData(Data.Builder().putString(KEY_EVENT_ID, eventId).build())
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 20, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                "spendcircle-$eventId",
                ExistingWorkPolicy.KEEP,
                request,
            )
        }
    }
}

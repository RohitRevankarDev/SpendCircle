package com.spendcircle.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class SyncEvent(
    val id: String,
    val packageName: String,
    val title: String,
    val text: String,
    val timestamp: Long,
    val status: String,
)

object EventLogStore {
    private const val KEY = "event_log_json"
    private const val MAX_EVENTS = 25

    @Synchronized
    fun append(context: Context, event: SyncEvent) {
        val events = readJson(context)
        events.put(toJson(event))
        while (events.length() > MAX_EVENTS) events.remove(0)
        SecurePrefs.get(context).edit().putString(KEY, events.toString()).commit()
    }

    @Synchronized
    fun updateStatus(context: Context, id: String, status: String) {
        val oldEvents = read(context)
        val updated = JSONArray()
        oldEvents.forEach { event -> updated.put(toJson(if (event.id == id) event.copy(status = status) else event)) }
        SecurePrefs.get(context).edit().putString(KEY, updated.toString()).commit()
    }

    @Synchronized
    fun read(context: Context): List<SyncEvent> {
        val json = readJson(context)
        return (0 until json.length()).mapNotNull { index ->
            runCatching { fromJson(json.getJSONObject(index)) }.getOrNull()
        }.sortedByDescending { it.timestamp }
    }

    @Synchronized
    fun clear(context: Context) {
        SecurePrefs.get(context).edit().remove(KEY).apply()
    }

    private fun readJson(context: Context): JSONArray = runCatching {
        JSONArray(SecurePrefs.get(context).getString(KEY, "[]"))
    }.getOrElse { JSONArray() }

    private fun toJson(event: SyncEvent) = JSONObject()
        .put("id", event.id)
        .put("packageName", event.packageName)
        .put("title", event.title)
        .put("text", event.text)
        .put("timestamp", event.timestamp)
        .put("status", event.status)

    private fun fromJson(json: JSONObject) = SyncEvent(
        id = json.getString("id"),
        packageName = json.optString("packageName"),
        title = json.optString("title"),
        text = json.optString("text"),
        timestamp = json.optLong("timestamp"),
        status = json.optString("status", "Queued"),
    )
}

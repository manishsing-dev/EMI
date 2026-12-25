package `in`.emiguard.portal

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.*
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale
import java.time.LocalDate

private fun rupees(value: Long) = NumberFormat.getCurrencyInstance(Locale("en","IN")).format(value.toBigDecimal().movePointLeft(2))
private data class Item(val day: String, val amount: Long, val paid: Long = 0, val number: String = "")
private data class Statement(
    val model: String, val agreement: String, val asOf: String, val terms: String,
    val schedule: List<Item>, val receipts: List<Item>
) {
    val balance = schedule.sumOf { it.amount - it.paid }
}

private fun parseStatement(raw: String): Statement {
    val doc = JSONObject(raw)
    require(doc.getString("format") == "EMIGuard-demo-1")
    fun records(key: String): List<Item> {
        val rows = doc.getJSONArray(key)
        require(rows.length() <= 2000)
        return List(rows.length()) { i ->
            val obj = rows.getJSONObject(i)
            val day = LocalDate.parse(obj.getString("day")).toString()
            val amount = obj.getLong("amount")
            require(amount in -30000000000L..30000000000L)
            if (key == "schedule") {
                val paid = obj.getLong("paid")
                require(paid in 0L..amount)
                Item(day, amount, paid)
            } else Item(day, amount, number = obj.getString("number").take(8))
        }
    }
    val schedule = records("schedule")
    val receipts = records("receipts")
    require(schedule.size in 1..120 && schedule.sumOf { it.paid } == receipts.sumOf { it.amount })
    val terms = "Price " + rupees(doc.getLong("price")) + " · Down " + rupees(doc.getLong("deposit")) +
        " · Fees " + rupees(doc.getLong("fee")) + " · " + doc.getString("rate").take(32)
    return Statement(doc.getString("model").take(80),doc.getString("agreement").take(8),
        LocalDate.parse(doc.getString("asOf")).toString(),terms,schedule,receipts)
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            var statement by remember { mutableStateOf<Statement?>(null) }
            var error by remember { mutableStateOf(false) }
            var loading by remember { mutableStateOf(false) }
            val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
                if (uri != null) lifecycleScope.launch {
                    loading = true
                    statement = withContext(Dispatchers.IO) {
                        runCatching {
                            contentResolver.openInputStream(uri)!!.bufferedReader().use { reader ->
                                val buffer = CharArray(262145)
                                var count = 0
                                while (count < buffer.size) {
                                    val n = reader.read(buffer,count,buffer.size-count)
                                    if (n < 0) break
                                    count += n
                                }
                                require(count < buffer.size)
                                parseStatement(String(buffer,0,count))
                            }
                        }.getOrNull()
                    }
                    error = statement == null
                    loading = false
                }
            }
            MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFFC44808))) {
                LazyColumn(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal=20.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    item {
                        Text("EMIGuard",style=MaterialTheme.typography.headlineLarge,color=MaterialTheme.colorScheme.primary)
                        Text("Offline demo · Unverified statement")
                        Button(enabled=!loading,onClick={ picker.launch(arrayOf("application/json","text/plain")) }) {
                            Text(if (loading) "Opening…" else "Open statement")
                        }
                        if (error) Text("Unable to read this statement. Export a new demo file.")
                    }
                    val data = statement
                    if (data == null) {
                        item { Text("Choose the JSON file exported from your demo agreement. Payments and live updates are unavailable offline.") }
                    } else {
                        item {
                            Card(Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                                    Text("Outstanding as of " + data.asOf)
                                    Text(rupees(data.balance),style=MaterialTheme.typography.headlineMedium)
                                    Text(data.model + " · " + data.agreement)
                                    Text(data.terms)
                                }
                            }
                        }
                        item { Text("Installment schedule",style=MaterialTheme.typography.titleLarge) }
                        items(data.schedule) { row ->
                            Text(row.day + " · " + rupees(row.amount))
                            Text("Paid " + rupees(row.paid) + " · Remaining " + rupees(row.amount-row.paid))
                            HorizontalDivider()
                        }
                        item { Text("Cash receipts and reversals",style=MaterialTheme.typography.titleLarge) }
                        items(data.receipts) { row -> Text(row.day+" · "+row.number+" · "+rupees(row.amount)) }
                        item {
                            Text("For corrections, ask the retailer to open a dispute against agreement " + data.agreement + ".")
                            TextButton(onClick={ statement=null }) { Text("Clear statement from view") }
                        }
                    }
                }
            }
        }
    }
}

package `in`.emiguard.portal.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/**
 * Professional company asset recovery / Theft Mode screen.
 * Privacy rule: NEVER displays employee name, employee photo, personal phone,
 * home address, EMI amounts, or payment demands on a publicly visible recovery screen.
 * Always preserves emergency calling (112 / 100 / 108).
 */
@Composable
internal fun TheftModeScreen(
    companyName: String,
    assetId: String,
    companyAddress: String,
    supportPhone: String,
    recoveryStatus: String = "Lost / Theft Mode Active",
    recoveryMessage: String = "This device is a registered company-owned asset and has been reported lost or stolen. Please contact the company using the information below to arrange its safe return.",
) {
    val context = LocalContext.current
    Surface(
        color = MaterialTheme.colorScheme.background,
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("Safety Guard", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            Text(companyName.ifBlank { "Company Asset" }, style = MaterialTheme.typography.headlineSmall)
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.errorContainer,
            ) {
                Text(
                    recoveryStatus,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(recoveryMessage, style = MaterialTheme.typography.bodyMedium)
                    HorizontalDivider()
                    Text("Asset ID: $assetId", style = MaterialTheme.typography.titleSmall)
                    if (companyAddress.isNotBlank()) {
                        Text("Address: $companyAddress", style = MaterialTheme.typography.bodySmall)
                    }
                    if (supportPhone.isNotBlank()) {
                        Text("IT Support: $supportPhone", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (supportPhone.isNotBlank()) {
                Button(
                    onClick = {
                        runCatching {
                            context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$supportPhone")))
                        }
                    },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    Text("Call Company Support ($supportPhone)")
                }
            }
            OutlinedButton(
                onClick = {
                    runCatching {
                        context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")))
                    }
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) {
                Text("Emergency Call (112 / 100 / 108)")
            }
        }
    }
}

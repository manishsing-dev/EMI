package `in`.emiguard.admin

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.unit.dp
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.delay
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

internal enum class AdminInviteKind { DEVICE, CUSTOMER }

/** Ephemeral invitation. Never save, log, or send the payload to image services. */
internal data class AdminInvite(
    val agreementId: String,
    val kind: AdminInviteKind,
    val payload: String,
    val expiresAt: String? = null,
) {
    override fun toString(): String = "AdminInvite(kind=$kind, payload=[redacted])"
}

private val inviteUuid = Regex("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}")
private val invitationCode = Regex("[a-f0-9]{64}")

internal fun deviceInvitePayload(agreementId: String, code: String): String {
    require(inviteUuid.matches(agreementId)) { "Invalid invitation agreement." }
    require(invitationCode.matches(code)) { "Invalid device invitation." }
    return "EMIGUARD:ACT:1:$agreementId:$code"
}

internal fun customerInvitePayload(code: String): String {
    require(invitationCode.matches(code)) { "Invalid customer invitation." }
    return "EMIGUARD:CUSTOMER:1:$code"
}

private fun AdminInvite.matchesAgreement(id: String): Boolean {
    if (agreementId != id) return false
    return runCatching {
        when (kind) {
            AdminInviteKind.DEVICE -> payload == deviceInvitePayload(id, payload.substringAfterLast(':'))
            AdminInviteKind.CUSTOMER -> payload == customerInvitePayload(payload.substringAfterLast(':'))
        }
    }.getOrDefault(false)
}

private fun inviteExpiry(value: String?): Instant? = value
    ?.let { runCatching { OffsetDateTime.parse(it).toInstant() }.getOrNull() }

internal fun adminInviteExpired(expiresAt: String?, now: Instant): Boolean =
    expiresAt != null && (inviteExpiry(expiresAt)?.isAfter(now) != true)

private fun renderInviteQr(payload: String): Bitmap {
    // ZXing encodes locally with its standard QR quiet zone. Use true
    // black and white (independent of theme) for reliable camera scanning.
    val matrix = QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, 512, 512)
    val pixels = IntArray(matrix.width * matrix.height) { index ->
        if (matrix[index % matrix.width, index / matrix.width]) android.graphics.Color.BLACK
        else android.graphics.Color.WHITE
    }
    return Bitmap.createBitmap(pixels, matrix.width, matrix.height, Bitmap.Config.ARGB_8888)
}

private fun AdminInviteKind.title(): String = when (this) {
    AdminInviteKind.DEVICE -> "Device pairing"
    AdminInviteKind.CUSTOMER -> "Customer account"
}

@Composable
internal fun AdminInvitePanel(
    agreement: Agreement,
    invite: AdminInvite?,
    owner: Boolean,
    busy: Boolean,
    error: String?,
    onIssue: (AdminInviteKind) -> Unit,
    onClear: () -> Unit,
) {
    if (!owner) {
        Text(
            "Only shop owners can issue enrollment and customer invitations.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        return
    }

    var confirmation by remember(agreement.id) { mutableStateOf<AdminInviteKind?>(null) }
    val currentInvite = invite?.takeIf { it.matchesAgreement(agreement.id) }
    val expiresAt = currentInvite?.expiresAt
    var now by remember(currentInvite) { mutableStateOf(Instant.now()) }
    LaunchedEffect(currentInvite) {
        while (currentInvite != null) {
            now = Instant.now()
            if (adminInviteExpired(expiresAt, now) || expiresAt == null) break
            delay(1_000)
        }
    }
    val expired = currentInvite != null && adminInviteExpired(expiresAt, now)
    val visibleInvite = currentInvite?.takeIf { !expired && !adminInviteExpired(expiresAt, Instant.now()) && !busy }
    val qrBitmap = remember(visibleInvite) {
        visibleInvite?.let { runCatching { renderInviteQr(it.payload) }.getOrNull()?.asImageBitmap() }
    }

    Column(
        Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(AdminSpacing.md),
    ) {
        Text("Invitations", style = MaterialTheme.typography.titleLarge)
        Text(
            "Choose the correct invitation for this agreement. Share it only with the intended recipient, in person or through an approved secure channel.",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium,
        )

        InviteActionCard(
            title = "Device pairing",
            description = "For pairing the financed device with EMIGuard. This is not a customer sign-in QR.",
            button = if (currentInvite?.kind == AdminInviteKind.DEVICE) "Regenerate device QR" else "Issue device QR",
            enabled = !busy,
            onIssue = { confirmation = AdminInviteKind.DEVICE },
        )
        InviteActionCard(
            title = "Customer account",
            description = "For linking the agreement to the customer's account using Scan Agreement QR. It does not enroll the device.",
            button = if (currentInvite?.kind == AdminInviteKind.CUSTOMER) "Regenerate account QR" else "Issue account QR",
            enabled = !busy,
            onIssue = { confirmation = AdminInviteKind.CUSTOMER },
        )

        if (busy) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            Text("Requesting invitation from the server…", style = MaterialTheme.typography.bodySmall)
        }
        if (error != null) {
            // Do not echo arbitrary backend payloads/errors that might contain a token.
            Text(
                "Could not issue the invitation. Verify access and connectivity, then retry.",
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall,
            )
        }
        if (!busy && invite != null && currentInvite == null) {
            Text("Invitation data could not be verified. Issue a fresh invitation.", color = MaterialTheme.colorScheme.error)
        }
        if (!busy && expired) {
            Text(
                "This invitation has expired, or its expiry could not be verified. Issue a fresh invitation.",
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        if (visibleInvite != null && qrBitmap != null) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(AdminRadius.lg),
                tonalElevation = AdminSpacing.xs,
            ) {
                Column(
                    Modifier.padding(AdminSpacing.lg),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
                ) {
                    Text(visibleInvite.kind.title() + " QR", style = MaterialTheme.typography.titleMedium)
                    Text("One-use invitation", style = MaterialTheme.typography.labelLarge)
                    Image(
                        painter = BitmapPainter(qrBitmap, filterQuality = FilterQuality.None),
                        contentDescription = visibleInvite.kind.title() + " invitation QR",
                        modifier = Modifier.sizeIn(maxWidth = 280.dp).fillMaxWidth().aspectRatio(1f),
                    )
                    val expiration = inviteExpiry(visibleInvite.expiresAt)
                    if (expiration != null) {
                        val formatted = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM)
                            .format(expiration.atZone(ZoneId.systemDefault()))
                        Text("Expires $formatted", style = MaterialTheme.typography.bodySmall)
                    } else {
                        Text("Use promptly. Server expiry was not supplied.", style = MaterialTheme.typography.bodySmall)
                    }
                    Text(
                        "Scan with the intended EMIGuard app. Do not share in public or group chats.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        } else if (visibleInvite != null) {
            Text("QR rendering failed. Close this invitation and issue a fresh one.", color = MaterialTheme.colorScheme.error)
        }
        if (invite != null) {
            OutlinedButton(onClick = onClear, enabled = !busy, modifier = Modifier.fillMaxWidth()) {
                Text("Close invitation")
            }
        }
    }

    confirmation?.let { kind ->
        AlertDialog(
            onDismissRequest = { confirmation = null },
            title = { Text("Issue ${kind.title().lowercase()} invitation?") },
            text = {
                Text(
                    "The server will create a one-use invitation for this agreement. Issuing a new invitation may invalidate an earlier one. Confirm you are assisting the intended recipient."
                )
            },
            confirmButton = {
                Button(enabled = !busy && owner, onClick = {
                    confirmation = null
                    onIssue(kind)
                }) { Text("Issue invitation") }
            },
            dismissButton = { TextButton(onClick = { confirmation = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun InviteActionCard(
    title: String,
    description: String,
    button: String,
    enabled: Boolean,
    onIssue: () -> Unit,
) {
    OutlinedCard(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(AdminRadius.lg),
    ) {
        Column(
            Modifier.padding(AdminSpacing.md),
            verticalArrangement = Arrangement.spacedBy(AdminSpacing.sm),
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedButton(enabled = enabled, onClick = onIssue, modifier = Modifier.fillMaxWidth()) {
                Text(button)
            }
        }
    }
}

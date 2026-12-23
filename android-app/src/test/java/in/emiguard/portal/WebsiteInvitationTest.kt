package `in`.emiguard.portal

import com.google.zxing.BinaryBitmap
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import org.junit.Assert.assertEquals
import org.junit.Test

class WebsiteInvitationTest {
    @Test fun websiteMatrixDecodesWithAndroidReader() {
        val rows = requireNotNull(javaClass.getResourceAsStream("/website-invitation.txt"))
            .bufferedReader().use { it.readLines() }
        val width = 800
        val height = 450
        val pixels = IntArray(width * height) { i ->
            val y = (i / width) / 5 - 26
            val x = (i % width) / 5 - 61
            if (rows.getOrNull(y)?.getOrNull(x) == '1') 0xff111827.toInt() else -1
        }
        val source = RGBLuminanceSource(width, height, pixels)
        val payload = QRCodeReader().decode(BinaryBitmap(HybridBinarizer(source))).text
        assertEquals("ab".repeat(32), CustomerInvitation.code(payload))
    }
}

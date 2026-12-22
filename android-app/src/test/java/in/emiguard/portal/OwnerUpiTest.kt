package `in`.emiguard.portal

import `in`.emiguard.portal.ui.OwnerUpi
import com.google.zxing.*
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import org.junit.Assert.*
import org.junit.Test

class OwnerUpiTest {
    @Test fun roundTripOwnerOnly() {
        val uri = OwnerUpi.uri("shop@upi", "Shivam & Co")!!
        assertEquals("upi://pay?pa=shop%40upi&pn=Shivam%20%26%20Co&cu=INR", uri)
        val matrix = OwnerUpi.matrix(uri)
        val pixels = IntArray(512*512) { if (matrix[it%512,it/512]) 0xff000000.toInt() else -1 }
        val image = BinaryBitmap(HybridBinarizer(RGBLuminanceSource(512,512,pixels)))
        assertEquals(uri, QRCodeReader().decode(image).text)
    }
    @Test fun rejectsMissingOrInjectedRecipient() {
        listOf("", "null", "shop@upi&am=99", "shop@@bank", "bad @bank").forEach {
            assertNull(OwnerUpi.uri(it,"Shivam"))
        }
        assertNull(OwnerUpi.uri("shop@upi", ""))
    }
}

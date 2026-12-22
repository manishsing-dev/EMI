package `in`.emiguard.portal.ui

import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import java.net.URLEncoder

internal object OwnerUpi {
    private val valid = Regex("[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}")
    private fun encode(value: String) = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
    fun uri(vpa: String, shop: String): String? {
        val id = vpa.trim()
        if (id.length > 128 || !valid.matches(id) || shop.isBlank()) return null
        return "upi://pay?pa=" + encode(id) + "&pn=" + encode(shop.trim().take(50)) + "&cu=INR"
    }
    fun matrix(value: String) = QRCodeWriter().encode(value, BarcodeFormat.QR_CODE, 512, 512)
}

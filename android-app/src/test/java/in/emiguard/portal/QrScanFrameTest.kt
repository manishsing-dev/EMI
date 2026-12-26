package `in`.emiguard.portal

import `in`.emiguard.portal.ui.scanFrameSize
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QrScanFrameTest {
    @Test fun portraitAndLandscapeKeepTheirAspectRatio() {
        assertEquals(540 to 960, scanFrameSize(1080, 1920))
        assertEquals(960 to 540, scanFrameSize(1920, 1080))
        assertEquals(960 to 960, scanFrameSize(1440, 1440))
    }

    @Test fun smallAndUnavailablePreviewsDoNotAllocateOversizedFrames() {
        assertEquals(480 to 320, scanFrameSize(480, 320))
        assertNull(scanFrameSize(0, 320))
        assertNull(scanFrameSize(480, 0))
        assertNull(scanFrameSize(480, 320, 0))
    }
}

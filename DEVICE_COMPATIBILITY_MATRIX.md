# EMIGuard Device Compatibility Matrix (14 Target Manufacturers)

> **Honesty & Safety Rule:** Compatibility is tracked by **exact model, Android version, and firmware** in `public.device_compatibility_registry` (Migration #18) — never by manufacturer name alone. Until physical hardware evidence and official authorization are logged, every manufacturer below stays **`untested`** for commercial financing.

## Capability & Verification Status Legend
- **Detected:** Classified via documented public `Build.*` / `PackageManager` APIs in `DeviceCompatibilityEngine.kt`.
- **Simulated:** Evaluated safely with `SimulatedFinancingProvider` (`ENABLE_REAL_RESTRICTIONS = false`).
- **Emulator-tested:** Not used to claim OEM compatibility.
- **Physically verified:** Requires authorized spare hardware evidence logged in Admin Web → Compatibility.
- **Unsupported:** Pre-API 26 or unauthorized commercial financing provider.

## Target Manufacturer Baseline (Android 14 / 15 / 16+)

| # | Manufacturer | OEM Classification Unit Test | Simulated Mode (`ENABLE_REAL_RESTRICTIONS=false`) | Documented Background Caveat | Physical Hardware QA | Commercial Financing Auth (Globetek / Trustonic) | Overall Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Samsung | Detected (`DeviceCompatibilityTest`) | Simulated | One UI battery optimization exclusions for `JobScheduler` | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 2 | Google Pixel | Detected (`DeviceCompatibilityTest`) | Simulated | None documented | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 3 | Motorola | Detected (`DeviceCompatibilityTest`) | Simulated | None documented | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 4 | OnePlus | Detected (`DeviceCompatibilityTest`) | Simulated | OxygenOS battery optimization / App Lock settings | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 5 | Oppo | Detected (`DeviceCompatibilityTest`) | Simulated | ColorOS aggressively suspends background jobs unless excluded | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 6 | Realme | Detected (`DeviceCompatibilityTest`) | Simulated | Realme UI restricts background sync unless allowed | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 7 | Vivo | Detected (`DeviceCompatibilityTest`) | Simulated | Funtouch OS may stop background sync without exemption | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 8 | iQOO | Detected (`DeviceCompatibilityTest`) | Simulated | OriginOS/Funtouch OS may restrict background sync | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 9 | Nothing | Detected (`DeviceCompatibilityTest`) | Simulated | None documented | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 10 | Xiaomi | Detected (`DeviceCompatibilityTest`) | Simulated | HyperOS/MIUI battery saver & autostart rules | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 11 | Redmi | Detected (`DeviceCompatibilityTest`) | Simulated | HyperOS/MIUI battery saver & autostart rules | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 12 | POCO | Detected (`DeviceCompatibilityTest`) | Simulated | HyperOS/MIUI battery saver & autostart rules | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 13 | Infinix | Detected (`DeviceCompatibilityTest`) | Simulated | XOS Power Marathon may defer periodic jobs | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |
| 14 | Tecno | Detected (`DeviceCompatibilityTest`) | Simulated | HiOS power saving may defer periodic jobs | **Pending hardware** | Blocked (`EMIA-010`) | **Untested** |

## Future Official Provider Architecture (`FinancingProvider.kt`)
- `SimulatedFinancingProvider` — default active in dev/staging.
- `ManagedDeviceTestProvider` — lab/shop-owned test devices only; never substitutes for consumer financing.
- `OfficialDeviceLockManagerProvider` — reserved for Android 14+ `DeviceLockManager` via Google-confirmed partners **Globetek** or **Trustonic** (`OfficialDlcPartner`).
- `AuthorizedOemFinancingProvider` — reserved for active OEM financing SDK agreements.
- `UnsupportedDeviceProvider` — safe fallback keeping the device unrestricted.

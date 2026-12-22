# Authorized device financing

Android documents DeviceLockManager beginning at API level 34. Calling its privileged operations requires the device-lock permission. Check device feature support and obtain written eligibility and enrollment requirements for the exact manufacturer, model, region and software build before treating a model as supported. Installing the EMIGuard APK does not establish device enrollment or authorization. [Android DeviceLockManager reference](https://developer.android.com/reference/android/devicelock/DeviceLockManager)

The user's Redmi Note 13 Pro+ 5G (model 23090RA98I, Android 16, SDK 36, June 2026 patch) reports Android Device Lock available. The installed EMIGuard app lacks the authorization to control it. There is no provider agreement or verified enrollment for this handset.

## India provider shortlist

| Provider | Published capabilities and open questions |
| --- | --- |
| RocketPay / Trustonic | RocketPay lists Xiaomi, advertises Trustonic Device Lock Controller distribution, and offers lock, unlock and status APIs for an existing loan system. Its published enrollment workflow is at the point of sale. Confirm the exact handset, whether an already-activated shop-owned unit can join a sandbox, and whether the API is available to an independent retailer. [RocketPay](https://www.rocketpay.co.in/mobile-locking) · [Enrollment workflow](https://www.rocketpay.co.in/blog/device-lock-controller) · [API documentation request](https://tally.so/r/RGJWYl) |
| Xiaomi Easy Finance / axio | Axio documents restrictions on devices bought under its program at participating Xiaomi stores, with enrollment during activation. Its FAQ supplies no enrollment or self-hosted API for independent retailers. [Axio program FAQ](https://www.axio.co.in/xef) |
| Loksiz | Lists Xiaomi at the brand level, advertises a sandbox, and requires customers to bring their own financing partner. Obtain written confirmation of the exact model and firmware and the approved device-level mechanism used on that handset. [Loksiz FAQ](https://www.loksiz.com/client-faqs) |

## Provider inquiry draft

**Subject**

India Device Lock Controller pilot for Redmi Note 13 Pro+ 5G

Hello, Shivam Electronics is an independent mobile retailer in India. We run EmiLock, our own EMI administration app, and are evaluating an integration for authorized Android device financing.

Can you confirm in writing whether your India program supports the Redmi Note 13 Pro+ 5G, model 23090RA98I, running Android 16, and whether we can enroll one already-activated shop-owned handset in a sandbox? If a new handset is required, please specify the eligible SKU and the provisioning stage. Please also clarify whether an independent retailer can use your service directly or needs an authorized lending partner, and share the approval and pilot requirements.

Our application, PostgreSQL database, agreements, customer records, KYC documents and payments must stay on our own infrastructure. Can we use only your device-control API for enrollment, status, lock, unlock and permanent release? Please share your sandbox documentation, minimum required data and retention, device-event delivery, pricing, and recovery procedures for offline, disputed and wrongly restricted devices.

## Self-hosted pilot boundary

Keep the portal, accounts, agreements, receipts, collections and audit records in EmiLock. Connect an authorized device provider from a backend service and keep provider credentials server-side. The provider may need a device identifier and an opaque financing reference for enrollment. RocketPay's published policy also lists device metadata and lock events, shared with its technology partners as needed. Confirm the required fields and retention before onboarding. [RocketPay locking data policy](https://www.rocketpay.co.in/privacypolicy)

Before enabling any live action, verify provider eligibility and approval, the applicable requirements for the lending entity, the authorized enrollment process and the device data agreement. Test on a provider-approved shop-owned handset. Require provider-confirmed results and test emergency access, restoration, offline recovery, and permanent release. The RBI's bank and NBFC recovery amendments take effect on 1 January 2027. They address financed-device restrictions, notice, essential services and reversal. [RBI bank directions](https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13665) · [RBI NBFC directions](https://rbi.org.in/Scripts/NotificationUser.aspx?Id=13672&Mode=0)

No live restriction or release test has been performed. The existing QA agreement verifies EMI synchronization independently of device financing.

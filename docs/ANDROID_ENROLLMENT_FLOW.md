# Retailer-first Android enrollment

Install EMIGuard 0.9-staging. On the phone, choose **Retailer setup**, use the existing shop owner account, and enter the code from its enrolled authenticator. Select the shop and branch, enter the customer's name and phone, enter the verified serial from packaging, and record acknowledgement of the contact-and-device notice. Review the details and submit. The screen displays a QR and a backend-issued reference after saving and clears the retailer session.

Open the staff portal and refresh. The customer and phone appear under Customers and Inventory. Create the EMI using those records. Under Customers, choose **Link account**, enter the customer's email and save the invitation. On Android, the customer chooses **Create customer account**, verifies their email, then signs in within 24 hours. Existing customers with an already verified email can sign in directly. The app claims the invitation against the verified email without copying an Auth UUID. Remove access from the same customer row if the email was incorrect or access needs to end.

For the existing ₹100 QA sale, use the same invitation flow on QA Test Customer. Keep that agreement and its original payment. On the Android customer sign-in screen, choose **Create customer account** to open the separate signup form. Enter the invited email, choose and confirm a password of at least 12 characters, and tap **Send verification email**. Open the verification link before signing in. If you already verified your account, sign in directly. Android should show ₹15,800 after the test customer claims access and refreshes.

## Scope and verification

The registration operation requires an MFA-verified owner and a branch already configured for the shop. It creates or reuses the customer, inserts the device and stores the consent evidence in one transaction. The retry reference avoids duplicate writes in the same setup session. Customer invitations expire and are consumed on claim. Customer access is bound to verified identity rather than handset hardware. Retailer credentials stay in memory. No direct hardware identifiers are read.

Migration 20261220161400 was applied to EmiLock staging. The guarded hosted SQL fixture passed registration retry, branch rejection, verified email claim, payment reconciliation and customer isolation before rolling back its sample records. The actual Android owner login, customer email delivery and two-person handover still require interactive testing. Manual serial entry is implemented. Barcode and dual-IMEI intake, registration details views, device-bound recovery and provider-authorized controls remain open.
## Registration QR

After Android saves a retailer enrollment and clears its staff session, the confirmation screen displays a QR and a copyable registration reference. The QR contains only the reference. It neither authorizes access to customer data nor changes any Android management permissions.

In the staff portal, choose **Inventory → Open Android registration**. Scan the QR using the workstation camera or paste the reference. The portal resolves it within the current shop and preselects the registered customer and available device for financial review. Device registration and scanning leave the agreement unsigned. Use the existing agreement review and customer invitation flow to finish the sale and grant customer access.

Migration `20261220161600_enrollment_lookup.sql` is applied on EmiLock staging. A rollback-only test resolved the saved customer and device, returned no record for an unknown reference, and confirmed anonymous execution was disabled. The signed-in portal also rejected an unknown reference through the real staging API. The lookup enforces owner access and MFA on the database. The camera is processed in the browser and stops when a code is accepted or the dialog closes. A physical phone-to-webcam scan remains to be checked.

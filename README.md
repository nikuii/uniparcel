# UniParcel - Campus Mail & Parcel Pickup System

A modern university campus parcel collection system featuring **clean production views**, **dedicated demo instances**, and **hardware 1D barcode scanner gun integration**:

---

## 📂 System Architecture & Instances

### 1. Official Clean Views (Non-Demo)
- **🎓 Student Portal &rarr; [`student.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/student.html)**: Clean student self-service portal for parcel tracking, fee checkout, and digital QR/1D gatepass.
- **🏢 Staff Counter Terminal &rarr; [`staff.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/staff.html)**: Mailroom counter workstation with hardware 1D/2D scanner integration, shelf locator, and handover release.
- **🏠 Main Portal Hub &rarr; [`index.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/index.html)**: Central entrance gateway with counter location and hours.

### 2. Dedicated Demo & Testing Instances
- **🧪 Demo & 1D Scanner Lab Hub &rarr; [`demo.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/demo.html)**: Interactive laboratory with 1D barcode generation, hardware scanner gun console, and side-by-side launch.
- **🧪 Student Demo Instance &rarr; [`demo-student.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/demo-student.html)**: Testing playground with one-click flowchart scenarios and payment loopback retry tester.
- **🧪 Staff Demo Instance &rarr; [`demo-staff.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/demo-staff.html)**: Staff counter test bench with mock scan triggers and 1D barcode test card generator.

---

## 🎯 1D Barcode Scanner Integration

Physical USB and Bluetooth handheld 1D laser barcode scanner guns (Zebra, Honeywell, Netum, Eyoyo, Datalogic, etc.) are integrated directly into the system:

1. **Global Keystroke Listener (No Click Required)**:
   - Handheld 1D barcode scanners operate as HID keyboard wedges, streaming decoded characters in rapid bursts (< 60ms) ending with an `Enter` keystroke.
   - The web app listens globally across the entire window (`HardwareBarcodeScanner` class in [`shared-db.js`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/shared-db.js)).
   - Mailroom staff can hold packages in one hand, aim the laser gun, and pull the trigger **without needing to click on the input box first**.
2. **Standard 1D Barcode (Code 39) on Student Tickets**:
   - Both the clean student ticket and demo ticket render an official vector **1D Barcode (Code 39 ISO/IEC 16388)** in addition to the 2D QR Code.
   - Traditional 1D laser barcode scanners can scan the barcode directly from paper printouts or mobile screens!
3. **On-Screen 1D Barcode Generator & Test Bench**:
   - [`demo.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/demo.html) and [`demo-staff.html`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/demo-staff.html) include an on-screen barcode generator to test physical laser scanner guns.
   - Also includes a *"Simulate Hardware Scanner Keystroke Burst"* button for testing when physical hardware is not plugged in.

---

## ⚡ Real-Time Cross-Instance Synchronization

All instances synchronize in real-time through the shared storage engine ([`shared-db.js`](file:///c:/Users/Asus/Documents/WEBku%20BOOOOSku/shared-db.js)):
- When a student completes payment in `student.html` or `demo-student.html`, the parcel instantly shows as **PAID** on the counter terminal.
- When staff scans the barcode and clicks **"Confirm Handover"** in `staff.html` or `demo-staff.html`, the student's screen **automatically flips in real-time** to *"Parcel Successfully Collected 🎉"*.

---

## 📦 Sample Parcel Records in Database

| Tracking Number | Student Name | Matric ID | Courier | Shelf Location | Status |
|---|---|---|---|---|---|
| `SPXMY0829104` | Ahmad bin Zulkifli | `B032110045` | Shopee Xpress | `SHELF A3-12` | Ready (Awaiting RM 1.00 fee) |
| `JNT982341201` | Nurul Izzah binti Rosli | `B032110088` | J&T Express | `SHELF B2-04` | Paid (1D & QR Pass Active) |
| `POS883719022` | Chong Wei Lun | `B032110112` | Pos Laju | `Pending` | In Transit to Campus |
| `NINJA5540192` | Priya a/p Mohan | `B032110199` | Ninja Van | `SHELF C1-09` | Handed Over (Completed) |

# Shivamogga Smart Auto (`KA-14`) — Judge Pitch & Demo Cheat Sheet

> **1-Line Pitch:** A digital platform for **Shivamogga Traffic Police** that replaces manual auto-rickshaw registers with **tamper-proof QR checks, official prepaid fares (₹40/1.5 km), virtual stand queues, One-Tap SOS, Kannada AI help, and a live GIS command dashboard.**

---

## Quick Demo Logins (1-Click Fill on `/login`)
- **Admin:** `admin@shivamoggapolice.gov.in` / `admin123`
- **Police Officer:** `inspector.devaraj@shivamoggapolice.gov.in` / `officer123`
- **Driver (`KA-14-A-4821`):** `ramesh.driver@auto.in` / `driver123`
- **Passengers (4 Seeded Mock Accounts with History, password `passenger123`):**
  - `ananya.passenger@citizen.in` *(Completed Prepaid Ride `BK-SMG-1001`)*
  - `deepa.passenger@citizen.in` *(Priority Queue Pass `Q-SHI-001` + Grievance)*
  - `harish.passenger@citizen.in` *(Active Prepaid Ride `BK-SMG-1002` + Queue Pass `Q-SHI-002`)*
  - `lakshmi.passenger@citizen.in` *(Dispatched Queue Pass `Q-KSR-003`)*
  - *(Plus 4 quick-fill Sign-Up mock passenger templates in the **Passenger Sign Up** tab)*

---

## Core Features: What, Why & Tech Stack

| Feature | Why It Is There (Problem Solved) | Tech Stack Used |
|---|---|---|
| **1. Dual-Mode QR Verification** | Stops fake autos **and protects driver privacy**. Citizens see only safety status + **Trust Score (0–100)**; Police see full DL/Insurance/Permit expiry & violation history. | **HMAC-SHA256** (tamper-proof tokens), `qrcode.react`, `html5-qrcode`, FastAPI RBAC |
| **2. Staff-Escrow 5-Step Prepaid Booking (Razorpay TEST)** | Stops overcharging, driver cash disputes & fake receipts. **Both the ₹1 starting fee AND the ride fare are paid directly to Traffic Police Prepaid Staff (₹0 paid to the rickshaw driver)**; staff escrow settles the driver after OTP trip completion (max 10 km radius, auto-calculated distance). | Python Haversine Routing (`max 10 km`), Staff-Escrow Fare Engine, **Razorpay TEST Mode (HMAC-SHA256)**, Leaflet Click-Map |
| **3. Passenger Stand Queue + Priority Lane** | Eliminates crowding at Railway Station & Bus Stands. Auto-calculates distance (max 10 km), shows **live 5s wait times**, validates 10-digit Indian mobile numbers, issues a **Virtual QR Pass**, and prioritizes **Women at Night / Elderly / Medical**. | FastAPI Queue Engine, SQLAlchemy (`StandQueueToken`), Live Polling, React |
| **4. One-Tap Passenger SOS Guardian** | Instant passenger safety during rides. Captures **live GPS**, alerts Police in real time, and drops a **red SOS pin** on the Police map. | Browser Geolocation API, FastAPI, Leaflet Map, Simulated SMS/WhatsApp Webhooks |
| **5. Groq Bilingual AI & Voice Sahayaka (`EN / ಕನ್ನಡ`)** | Makes the app usable hands-free for every Shivamogga citizen & driver in **English or ಕನ್ನಡ** — **Mic voice input + spoken audio replies** with live fare & stand-wait answers. | **Groq API (`llama-3.3-70b-versatile`)**, **Web Speech API (STT + TTS)**, `httpx`, React Context i18n |
| **6. Driver Registration + OCR Auto-Fill** | Replaces paper forms. Uploading DL/RC **auto-fills** licence/RC numbers & expiry dates for fast police approval. | `pytesseract` OCR + Regex + RTO Fallback, FastAPI Multipart Upload |
| **7. Night-Duty Permits (Signed)** | Stops expired night autos after 10 PM. Issues digitally signed permits (`SMG-NDP-...`) and **auto-expires** them when dates lapse. | **HMAC-SHA256** Permit Signing, Automated Validity Engine |
| **8. AI Grievance Categorizer** | Speeds up complaint handling. Auto-tags (*Overcharging, Refusal, Misconduct, Unsafe Driving*) and marks **night/safety issues as HIGH priority**. | **scikit-learn (TF-IDF)** + Severity Rules |
| **9. Human-in-the-Loop Command Dashboard** | Prevents false automated fines. AI flags **repeat offenders (≥2 complaints)** & expiring docs as `PENDING_REVIEW` — **only an Officer can enforce**. | **Leaflet GIS Map**, **Recharts**, Append-Only `audit_logs`, PostgreSQL / SQLite |
| **10. Live Auto Availability Radar** | Passengers see **real-time available autos** (`AVAILABLE`, `BUSY`, `OFF_DUTY`) & nearest prepaid stands across Shivamogga **without booking**; Driver app updates live counts automatically. | FastAPI (`VehicleLiveStatus`), Haversine Distance, **Leaflet Interactive Pins** |
| **11. Driver Smart Route Advisor** | Saves fuel & passenger wait time by recommending **Fastest, Shortest & Alternative routes** with distance, travel time, and live traffic conditions. | Python Shivamogga Routing Engine (`routing_engine.py`), **Leaflet Route Polylines** |
| **12. WhatsApp Guardian Sharing** | Lets passengers optionally share **ride details + OTP-gated live Leaflet tracking (`/track/<token>`)** via WhatsApp (`wa.me/91...`). Stops tracking immediately when ride completes/cancels. | FastAPI (`RideGuardianTrack`), `secrets.token_urlsafe`, `wa.me` deep-link, **Leaflet Map** |
| **13. Driver Assigned Rides, Live Sync & OTP Start** | Closes the real-time two-sided booking loop: Drivers get **4-second auto-synced live ride alerts**, verify the **passenger's 4-digit OTP** to start trips, complete rides, and update passenger screens live alongside **earnings (₹)**. | FastAPI (`PrepaidBooking`, OTP verification, `/fares/booking/{code}`), Live Auto-Polling, SQLAlchemy |
| **14. Role-Trimmed Police & Admin Consoles** | Removes dead read-only Admin config pages from Field Officers and merges Document + Permit queues into one **Unified Approvals Console (`/police/approvals`)**, plus live **Prepaid Revenue KPIs** on Admin Dashboard. | React Router RBAC (`Layout.jsx`), FastAPI Analytics (`analytics.py`) |

---

## Screen-by-Screen Demo Walkthrough (4 Role-Specific Interfaces)

### 1. Passenger / Citizen Interface — Clean Light & Emerald Topbar (No Login Needed)
- **Passenger Hub (`/`):** Clean mobility hub with live fare tariff, quick Book/Live/Verify buttons, and live Shivamogga map of all **6 Prepaid Stands & Ready Autos** + **ENG / ಕನ್ನಡ** + **SOS** + floating **AI & Voice Sahayaka**.
- **Book Ride (`/fare-calculator`):** Search **any registered stand, Shivamogga place (OpenStreetMap), or click anywhere inside the 10 km ring** (distance auto-calculated) → pay **Auto Fare + ₹1 Staff Fee together to Prepaid Staff (₹0 to Driver)** → get **Guaranteed Confirmed Auto + QR + 4-digit OTP** → once Driver enters OTP, view **Uber/Ola-style live tracking map**, **submit 1–5 Star Feedback**, and **SOS automatically pre-fills your Auto Reg Plate (`KA-14-...`)**.
- **Live Autos (`/availability`):** Shows **live available auto count at every stand**, `AVAILABLE / BUSY` pins on the map, and **Find Nearest Stand (GPS)** without booking.
- **Stand Queue (`/queue`):** Shows live wait times at Railway Station / KSRTC / McGann Hospital. Tick **Priority Boarding Lane** to get a QR boarding pass (`Q-SHI-...`).
- **Verify QR (`/verify`):** Scan via webcam, upload a QR PNG file, or use **"Accepted Demo QR (Always Valid)"** / simulator buttons (`KA-14-A-4821` / `KA-14-B-7732` / Tampered QR).
- **Guardian Live Tracker (`/track/<token>`):** Opens **without login**; unlocks **live Leaflet map** after entering the **Ride OTP**, and stops tracking (`"Ride completed"` / `"Ride cancelled"`) when the trip ends.
- **Grievance (`/grievances`) & My Rides (`/my-passes`):** Submit AI-prioritized complaints; logged-in Passengers (`ananya.passenger@citizen.in`) see **Prepaid Bookings, Ride OTPs, WhatsApp Share, Complete Ride**, queue passes, and SOS history.

### 2. Driver Partner Console — Charcoal & Amber High-Contrast Topbar (`ramesh.driver@auto.in`)
- **Rides, OTP & Routes (`/driver/routes`):** 1-click **Available / Busy / Off Duty** toggle + Live GPS sync, **Verify Passenger 4-digit OTP** (shows Passenger details, Route & Staff Payment DONE confirmation + starts live tracking on passenger's map), **Passenger Ratings & Feedback**, and **Fastest, Shortest & Alternative route polylines**.
- **My Auto & QR ID (`/driver/register`):** *(When logged out)* Upload DL/RC for **OCR Auto-Fill**; *(when logged in)* shows Driver Digital ID, `KA-14` QR badge, documents, and violation record.
- **Night Permits (`/driver/permits`):** Apply/renew Night-Duty Permit and view the **HMAC-signed Digital Night Permit card**.

### 3. Traffic Police Inspector Interface — Cobalt Blue Enforcement Workspace (`inspector.devaraj@shivamoggapolice.gov.in`)
- **Field QR Inspection (`/police/inspection`):** Scan QR or lookup `KA-14` plate -> reveals full DL/Insurance dates, Night Permit, complaint history, and 1-click **Log Inspection + Issue Notice/Fine**.
- **Approvals Queue (`/police/approvals`):** Unified 3-tab queue to approve/reject **Pending Drivers (`KA-14-C-1190`)**, **OCR Documents**, and **Night-Duty Permits (`KA-14-D-3345`)**.
- **Violations & SOS (`/police/violations`):** Respond/Resolve **live SOS alerts**, confirm/dismiss **Human-in-the-Loop repeat-offender alerts**, and resolve citizen grievances.

### 4. Commissioner / Senior Admin Interface — Obsidian & Gold Command Center (`admin@shivamoggapolice.gov.in`)
- **Command Overview (`/admin/dashboard`):** Real-time KPIs (**Prepaid Bookings & Revenue ₹**, Active SOS, Live Autos), **1-click CSV Compliance Exports (Drivers/Vehicles/Stands/Permits)**, **Shivamogga GIS Map**, and **Recharts** analytics.
- **Tariff & Stands (GIS) (`/admin/operations`):** Unified console for ₹40 base fare / per-km / night multiplier, prepaid trip receipts, and click-map GIS stand management.
- **QR Registry (`/admin/qr-codes`):** View/Download PNG QR decals for all `KA-14` autos and **Revoke & Reissue** compromised tokens.
- **Users & Audit Logs (`/admin/system`):** Provision Officer/Commissioner accounts and inspect the **append-only immutable audit trail**.

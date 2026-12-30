# Shivamogga Smart Auto — Prepaid Auto-Rickshaw & Traffic Police Management System (PS 5)

A centralized, backend-driven web application for **Shivamogga Traffic Police** to digitize and regulate `KA-14` prepaid auto-rickshaw operations, Night-Duty Permits, Dual-Mode QR verification, field inspections, and public grievance redressal.

---

## Architecture & Tech Stack
- **Backend:** FastAPI, SQLAlchemy ORM, Pydantic v2, JWT (`python-jose`), `passlib[bcrypt]`, HMAC-SHA256 QR & Permit signing, `pytesseract` OCR (+ deterministic RTO fallback parser), `scikit-learn` TF-IDF + rule-based NLP grievance classifier.
- **Database:** PostgreSQL via `DATABASE_URL` or automatic zero-friction SQLite (`shivamogga_auto.db`) fallback.
- **Frontend:** React (Vite), Tailwind CSS, Lucide Icons, Leaflet (`react-leaflet`) Shivamogga GIS Map, `qrcode.react`, `html5-qrcode`, Recharts.

---

## Quick Start (Local Demo)

### 1. Backend Setup & Run
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
The database auto-initializes and pre-seeds Shivamogga (`KA-14`) data on first startup.

### 2. Run Backend Tests
```powershell
cd backend
pytest -v
```

### 3. Frontend Setup & Run
```powershell
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173** in your browser. (Or run `.\start_dev.ps1` after installing dependencies.)

---

## Demo Accounts (1-Click Fill on `/login`)
| Role | Email | Password |
|---|---|---|
| **Senior Officer / Admin** | `admin@shivamoggapolice.gov.in` | `admin123` |
| **Traffic Police Officer** | `inspector.devaraj@shivamoggapolice.gov.in` | `officer123` |
| **Registered Driver (`KA-14-A-4821`)** | `ramesh.driver@auto.in` | `driver123` |
| **Passenger / Citizen (Ananya Rao)** | `ananya.passenger@citizen.in` | `passenger123` |

*Default Shivamogga Tariff:* Base **₹40** for first **1.5 km**, **₹15/km** thereafter, **1.5x** Night Surcharge (10:00 PM – 5:00 AM).  
See [FEATURES_AND_DOCUMENTATION.md](file:///c:/Users/user/Desktop/pesitm/FEATURES_AND_DOCUMENTATION.md) for the complete feature & architecture reference.

---

## Live Judging Flows
1. **Citizen QR Scan (Zero-PII):** Go to `/verify` and click **Simulate QR Scan: Compliant (`KA-14-A-4821`)** — displays verified status and Night-Duty authorization while strictly withholding driver phone, address, and DL details. Click **Test Tampered QR** to see `INVALID / TAMPERED QR`.
2. **5-Step Prepaid Fare & Booking:** Go to `/fare-calculator`, get a fare estimate, pay ₹1 online (Razorpay TEST) to generate the 15-min single-use Official Receipt (`₹1 PAID`), then click **Book Prepaid Auto** and pay the ride fare online to receive the assigned `KA-14` auto, verification QR, and 4-digit OTP.
3. **Night Police Inspection:** Sign in as Officer (`inspector.devaraj@shivamoggapolice.gov.in`), go to `/police/inspection`, and click **Simulate QR Scan: Expired Night Permit (`KA-14-B-7732`)** — reveals expired Night-Duty Permit, DL/Insurance dates, and 2 prior fare complaints, with 1-click **Log Inspection**.
4. **Driver Registration + OCR Auto-Fill:** Go to `/driver/register` (when logged out), upload any DL/RC file to trigger `/api/drivers/ocr-extract` auto-fill, submit, and approve from the Officer Document Queue (`/police/documents`).
5. **AI Grievance & Human-in-the-Loop Alerts:** Submit a late-night complaint on `/grievances` (auto-classified & prioritized `HIGH`), then review repeat-offender alerts on `/police/violations`.

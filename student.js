/**
 * UniParcel — Student Instance Controller
 * Connected to n8n Webhook + Telegram Mini App
 */

const StudentApp = {
  API_URL: 'https://ranging-issue-unthawed.ngrok-free.dev/webhook-test/parcel-lookup',
  currentParcel: null,
  activeFlowStep: 'student_login',
  selectedPaymentType: 'fpx',
  selectedBank: 'Maybank2u',

  init() {
    // Initialize Telegram Mini App
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready();
      window.Telegram.WebApp.expand();
    }

    const urlParams = new URLSearchParams(window.location.search);
    const trackingParam = urlParams.get('tracking');
    if (trackingParam) {
      const input = document.getElementById('studentTrackingInput');
      if (input) input.value = trackingParam;
      this.handleSearch({ trackingNo: trackingParam });
    }

    document.body.addEventListener('click', () => {
      if (typeof UniSound !== 'undefined') UniSound.init();
    }, { once: true });
  },

  // ── Show result area (triggers CSS slide-in animation) ─────────────────
  showResultPanel() {
    const grid = document.getElementById('studentPortalGrid');
    const panel = document.getElementById('studentMainDisplay');
    if (grid && !grid.classList.contains('has-result')) {
      grid.classList.add('has-result');
    }
    if (panel) panel.style.display = 'block';
  },

  async handleSearch(overrideData = null) {
    const nameInput  = document.getElementById('studentNameInput');
    const trackInput = document.getElementById('studentTrackingInput');

    const name       = overrideData?.name       || (nameInput  ? nameInput.value.trim()  : '');
    const trackingNo = overrideData?.trackingNo || (trackInput ? trackInput.value.trim() : '');

    if (!trackingNo) {
      showAppToast('Please enter your Tracking Number.', 'error');
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      return;
    }

    const searchBtn = document.getElementById('searchSubmitBtn');
    if (searchBtn) {
      searchBtn.disabled = true;
      searchBtn.innerHTML = '<span>⏳ Searching database...</span>';
    }

    // Show loading placeholder immediately so the panel opens
    this.showResultPanel();
    const container = document.getElementById('studentMainDisplay');
    if (container) {
      container.innerHTML = `
        <div style="background:white;border-radius:20px;border:1px solid #e2e8f0;box-shadow:0 4px 12px rgba(0,0,0,.08);padding:3rem 1.5rem;text-align:center;color:#64748b;">
          <div style="font-size:2.5rem;margin-bottom:0.75rem;animation:spin 1s linear infinite;display:inline-block;">⏳</div>
          <p style="font-weight:700;color:#334155;">Searching Pusat Mel database…</p>
          <p style="font-size:0.82rem;margin-top:0.25rem;">Checking live parcel records</p>
        </div>
        <style>@keyframes spin{to{transform:rotate(360deg);}}</style>`;
    }

    try {
      const url = `${this.API_URL}?tracking=${encodeURIComponent(trackingNo)}&name=${encodeURIComponent(name)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'ngrok-skip-browser-warning': 'true'
        }
      });

      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }

      const data = await res.json();

      if (!data.found) {
        if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
        this.renderNotAvailableView({
          trackingNo: trackingNo.toUpperCase(),
          studentName: name || 'Receiver',
          notes: `No parcel found matching "${trackingNo}" in the Pusat Mel database. Please double-check your tracking number.`
        });
        return;
      }

      const parcel = {
        ...data,
        studentName: name || data.studentName || 'Receiver',
        holdingFee: typeof data.holdingFee === 'number' ? data.holdingFee : 1.00,
        courier: data.courier || 'Pusat Mel'
      };

      this.currentParcel = parcel;

      if (parcel.status === 'not_available') {
        this.renderNotAvailableView(parcel);
      } else if (parcel.status === 'completed') {
        this.renderCompletedView(parcel);
      } else if (parcel.status === 'paid_ready') {
        this.renderQRTicketView(parcel);
      } else {
        if (typeof UniSound !== 'undefined') UniSound.successChime();
        this.renderDetailsView(parcel);
      }
    } catch (err) {
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      showAppToast('Unable to connect to Pusat Mel server.', 'error');
      this.renderNotAvailableView({
        trackingNo: trackingNo.toUpperCase(),
        studentName: name || 'Receiver',
        notes: 'Could not reach the server. Please make sure the n8n workflow is active/listening and try again.'
      });
    } finally {
      if (searchBtn) {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<span>🔍 Find &amp; Verify Parcel</span>';
      }
    }
  },

  // ── Render: Parcel ready for pickup ────────────────────────────────────
  renderDetailsView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;
    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-ready">
          <div>
            <span class="status-badge-mini">Ready for Pickup</span>
            <h3 style="font-size:1.3rem;font-weight:900;margin-top:0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.72rem;opacity:0.85;">Courier</div>
            <div style="font-weight:900;font-size:1.05rem;">${parcel.courier}</div>
          </div>
        </div>

        <div class="card-body">
          <div class="shelf-location-highlight">
            <div class="shelf-code-label">📍 Assigned Shelf Location</div>
            <div class="shelf-code-display">${parcel.shelfLocation}</div>
            <div class="shelf-instruction">Secured at Pusat Mel Campus Hub. Ready for counter verification.</div>
          </div>

          <div class="fee-highlight-card">
            <div class="fee-info">
              <h4>Holding &amp; Handling Fee</h4>
              <p>FPX Online Banking &amp; Touch 'n Go eWallet</p>
            </div>
            <div class="fee-amount">RM ${parcel.holdingFee.toFixed(2)}</div>
          </div>

          <table class="detail-table">
            <tr><td>Receiver Name</td><td>${parcel.studentName}</td></tr>
            <tr><td>Payment Status</td><td>${parcel.paymentStatus || 'Unpaid'}</td></tr>
            <tr><td>Storage Center</td><td>Pusat Mel, Counter 1</td></tr>
          </table>

          <button class="btn btn-primary btn-block" style="font-size:1rem;" onclick="StudentApp.openPaymentModal()">
            <span>💳 Proceed to Payment (RM 1.00) →</span>
          </button>
        </div>
      </div>`;
  },

  // ── Render: Parcel not available / in transit ───────────────────────────
  renderNotAvailableView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;
    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-not-ready">
          <div>
            <span class="status-badge-mini">In Transit</span>
            <h3 style="font-size:1.2rem;font-weight:900;margin-top:0.35rem;">Parcel Not Yet Available</h3>
          </div>
          <div style="font-size:2rem;">🚚</div>
        </div>

        <div class="card-body" style="text-align:center;padding:2rem 1.5rem;">
          <div style="font-size:3rem;margin-bottom:0.5rem;">📦⏳</div>
          <h3 style="font-size:1.15rem;font-weight:800;color:#92400e;margin-bottom:0.5rem;">
            Your parcel hasn't arrived at Pusat Mel yet
          </h3>
          <p style="font-size:0.875rem;color:#64748b;max-width:380px;margin:0 auto 1.5rem auto;line-height:1.6;">
            ${parcel.notes || 'This parcel is still in transit. Please check back later or contact Pusat Mel.'}
          </p>
          <div style="background:#f8fafc;border:1.5px dashed #cbd5e1;border-radius:12px;padding:1rem;text-align:left;font-size:0.83rem;margin-bottom:1.25rem;">
            <div style="display:flex;justify-content:space-between;margin-bottom:0.35rem;">
              <span style="color:#64748b;">Tracking No.</span>
              <strong>${parcel.trackingNo || 'N/A'}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;">
              <span style="color:#64748b;">Status</span>
              <span style="color:#ea580c;font-weight:800;">In Transit</span>
            </div>
          </div>
          <button class="btn btn-secondary" onclick="StudentApp.resetSearch()">
            ← Try Another Tracking Number
          </button>
        </div>
      </div>`;
  },

  // ── Render: QR + 1D Barcode ticket (already paid) ──────────────────────
  renderQRTicketView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    const qrPayload = JSON.stringify({
      pkgId: parcel.id, tracking: parcel.trackingNo,
      name: parcel.studentName, shelf: parcel.shelfLocation,
      paid: true, ts: Date.now()
    });
    const qrSVG      = generateDynamicQRSVG(qrPayload, 160);
    const barcodeSVG = generate1DBarcodeSVG(parcel.trackingNo, 260, 65);

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-paid" style="background:linear-gradient(135deg,#065f46,#047857);">
          <div>
            <span class="status-badge-mini">✅ Payment Confirmed</span>
            <h3 style="font-size:1.2rem;font-weight:900;margin-top:0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.72rem;opacity:0.85;">Paid via</div>
            <div style="font-weight:800;font-size:0.9rem;">${parcel.paymentMethod || 'ToyyibPay / Online'}</div>
          </div>
        </div>

        <div class="card-body">
          <div class="ticket-wrapper">
            <div class="ticket-header">
              <div>
                <div style="font-size:0.68rem;text-transform:uppercase;letter-spacing:0.06em;opacity:0.8;">Digital Pick-Up Pass</div>
                <div style="font-size:1rem;font-weight:900;">UniParcel · Pusat Mel</div>
              </div>
              <div style="text-align:right;font-size:0.78rem;">
                <div style="opacity:0.8;">Shelf</div>
                <div style="font-family:'JetBrains Mono',monospace;font-weight:900;font-size:1.1rem;">${parcel.shelfLocation}</div>
              </div>
            </div>
            <div class="ticket-body">
              <div class="ticket-codes-row">
                <div class="ticket-qr-block">
                  <div class="ticket-qr-label">QR Code (2D)</div>
                  ${qrSVG}
                </div>
                <div class="ticket-1d-block">
                  <div class="ticket-qr-label">Code 39 Barcode (1D Scanner)</div>
                  ${barcodeSVG}
                  <div style="font-size:0.7rem;color:#64748b;margin-top:0.3rem;">Scan with handheld laser scanner</div>
                </div>
              </div>
              <table class="detail-table" style="font-size:0.78rem;">
                <tr><td>Receiver Name</td><td>${parcel.studentName}</td></tr>
                <tr><td>Courier</td><td>${parcel.courier}</td></tr>
                <tr><td>Shelf</td><td style="color:#16a34a;font-family:'JetBrains Mono',monospace;">${parcel.shelfLocation}</td></tr>
              </table>
              <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:0.85rem;text-align:center;font-size:0.8rem;color:#15803d;font-weight:700;">
                🎓 Present this pass at Pusat Mel Counter 1 to collect your parcel
              </div>
            </div>
          </div>
        </div>
      </div>`;
  },

  // ── Render: Already collected ───────────────────────────────────────────
  renderCompletedView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;
    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-completed">
          <div>
            <span class="status-badge-mini">✅ Collected</span>
            <h3 style="font-size:1.2rem;font-weight:900;margin-top:0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="font-size:2rem;">🎉</div>
        </div>
        <div class="card-body" style="text-align:center;padding:2rem 1.5rem;">
          <div style="font-size:3rem;margin-bottom:0.5rem;">✅</div>
          <h3 style="font-weight:800;color:#374151;margin-bottom:0.35rem;">Parcel Successfully Collected</h3>
          <p style="font-size:0.85rem;color:#64748b;">This parcel has already been handed over. Thank you for using UniParcel!</p>
          <div style="margin-top:1.25rem;font-size:0.8rem;color:#94a3b8;">Collected: ${parcel.completedAt || 'Recently'}</div>
        </div>
      </div>`;
  },

  // ── Reset search (collapse result panel) ────────────────────────────────
  resetSearch() {
    const grid = document.getElementById('studentPortalGrid');
    if (grid) grid.classList.remove('has-result');
    const panel = document.getElementById('studentMainDisplay');
    if (panel) { panel.style.display = 'none'; panel.innerHTML = ''; }
    this.currentParcel = null;
  },

  // ── Payment modal ───────────────────────────────────────────────────────
  openPaymentModal() {
    const modal = document.getElementById('studentPaymentModal');
    if (modal) modal.classList.add('open');
  },

  closePaymentModal() {
    const modal = document.getElementById('studentPaymentModal');
    if (modal) modal.classList.remove('open');
  },

  selectPaymentTab(type) {
    this.selectedPaymentType = type;
    document.getElementById('fpxTabBtn').classList.toggle('active', type === 'fpx');
    document.getElementById('ewalletTabBtn').classList.toggle('active', type === 'ewallet');
    document.getElementById('fpxBankOptions').style.display  = type === 'fpx'     ? 'grid' : 'none';
    document.getElementById('ewalletOptions').style.display  = type === 'ewallet' ? 'grid' : 'none';
  },

  selectBank(bank, el) {
    this.selectedBank = bank;
    el.closest('.gateway-options-grid').querySelectorAll('.gateway-option')
      .forEach(o => o.classList.remove('selected'));
    el.classList.add('selected');
  },

  processPayment(success) {
    if (!this.currentParcel) return;
    this.closePaymentModal();

    if (!success) {
      showAppToast('Payment failed. Please try again.', 'error');
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      return;
    }

    const methodLabel = this.selectedPaymentType === 'fpx'
      ? `${this.selectedBank} (FPX)` : this.selectedBank;
    const now = new Date().toLocaleTimeString('en-MY',{hour:'2-digit',minute:'2-digit',hour12:true});

    const updated = {
      ...this.currentParcel,
      status: 'paid_ready',
      paymentStatus: 'Paid',
      paidAt: `Today, ${now}`,
      paymentMethod: methodLabel
    };

    this.currentParcel = updated;
    if (typeof UniSound !== 'undefined') UniSound.successChime();
    showAppToast(`Payment confirmed via ${methodLabel}! Generating your pickup pass…`, 'success');
    setTimeout(() => this.renderQRTicketView(updated), 600);
  }
};

document.addEventListener('DOMContentLoaded', () => StudentApp.init());
```[cite: 10, 11]

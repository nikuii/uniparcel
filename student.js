/**
 * UniParcel — Student Instance Controller
 * Connected to OVS Hosting (n8n) Webhook + Telegram Mini App
 */

const StudentApp = {
  // OVS Hosting n8n Webhook URLs
  API_URL: 'https://uniparcel.ovsweb.com/webhook/student-lookup',
  TOYYIBPAY_CALLBACK_URL: 'https://uniparcel.ovsweb.com/webhook/toyyibpay-callback',
  STAFF_MARK_TAKEN_URL: 'https://uniparcel.ovsweb.com/webhook/staff-api/mark-taken',
  PENDING_PAY_KEY: 'uniparcel_pending_toyyibpay',
  currentParcel: null,
  activeFlowStep: 'student_login',

  init() {
    // Initialize Telegram Mini App
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready();
      window.Telegram.WebApp.expand();
    }

    const urlParams = new URLSearchParams(window.location.search);
    const statusId      = urlParams.get('status_id');
    const billCode      = urlParams.get('billcode');
    const trackingParam = urlParams.get('tracking');
    const nameParam     = urlParams.get('name');

    // Handle return from ToyyibPay payment page
    if (statusId) {
      let saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(this.PENDING_PAY_KEY) || 'null'); } catch (e) {}

      const name = nameParam || saved?.studentName || '';
      const tracking = trackingParam || saved?.trackingNo || '';

      if (name && document.getElementById('studentNameInput')) {
        document.getElementById('studentNameInput').value = name;
      }
      if (tracking && document.getElementById('studentTrackingInput')) {
        document.getElementById('studentTrackingInput').value = tracking;
      }

      if (statusId === '1') {
        showAppToast('ToyyibPay payment confirmed! Generating your 1D barcode pass…', 'success');
        if (saved) {
          const paidParcel = { ...saved, status: 'paid_ready', paymentStatus: 'Paid', billCode: billCode || saved.billCode };
          this.currentParcel = paidParcel;
          this.showResultPanel();
          this.renderBarcodePassView(paidParcel);
          sessionStorage.removeItem(this.PENDING_PAY_KEY);
        } else if (tracking) {
          this.handleSearch({ name, trackingNo: tracking, forcePaid: true });
        }
      } else {
        showAppToast('Payment was not completed. Please try again.', 'error');
        if (saved) {
          this.currentParcel = saved;
          this.showResultPanel();
          this.renderPaymentPageView(saved);
        }
      }
    } else if (trackingParam) {
      const input = document.getElementById('studentTrackingInput');
      if (input) input.value = trackingParam;
      if (nameParam && document.getElementById('studentNameInput')) {
        document.getElementById('studentNameInput').value = nameParam;
      }
      if (nameParam) this.handleSearch({ name: nameParam, trackingNo: trackingParam });
    }

    document.body.addEventListener('click', () => {
      if (typeof UniSound !== 'undefined') UniSound.init();
    }, { once: true });
  },

  // ── Show result area (triggers fluid CSS glide transition) ──────────────
  showResultPanel() {
    const grid = document.getElementById('studentPortalGrid');
    if (grid && !grid.classList.contains('has-result')) {
      requestAnimationFrame(() => grid.classList.add('has-result'));
    }
  },

  async handleSearch(overrideData = null) {
    const nameInput  = document.getElementById('studentNameInput');
    const trackInput = document.getElementById('studentTrackingInput');

    const name       = overrideData?.name       || (nameInput  ? nameInput.value.trim()  : '');
    const trackingNo = overrideData?.trackingNo || (trackInput ? trackInput.value.trim() : '');

    if (!name) {
      showAppToast('Please enter your Receiver Name.', 'error');
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      if (nameInput) nameInput.focus();
      return;
    }

    if (!trackingNo) {
      showAppToast('Please enter your Tracking Number.', 'error');
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      if (trackInput) trackInput.focus();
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
      const res = await fetch(this.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiverName: name,
          trackingNumber: trackingNo.toUpperCase()
        })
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
          notes: `No parcel found matching "${trackingNo}" for "${name}" in the Pusat Mel database. Please double-check your name and tracking number.`
        });
        return;
      }

      const rawParcelNo = String(data.parcelNo || data.parcel_no || data.id || String(Date.now()).slice(-5)).replace(/^PKG-/i, '');
      const colStatus = data.collectionStatus || data.collection_status || '';
      const payStatus = String(data.paymentStatus || data.payment_status || '').toLowerCase();
      const isPaid = overrideData?.forcePaid || payStatus === 'paid' || data.paid === true || data.status === 'paid_ready';
      const mappedStatus = colStatus.toLowerCase() === 'collected'
        ? 'completed'
        : (isPaid ? 'paid_ready' : (data.status || 'ready_for_pickup'));

      const parcel = {
        ...data,
        id: rawParcelNo,
        parcelNo: rawParcelNo,
        trackingNo: (data.trackingNumber || data.tracking_number || data.trackingNo || trackingNo).toUpperCase(),
        studentName: data.receiverName || data.receiver_name || name || data.studentName || 'Receiver',
        holdingFee: typeof data.holdingFee === 'number' ? data.holdingFee : 1.00,
        courier: data.courier || 'Pusat Mel',
        shelfLocation: data.shelfNo || data.shelf_no || data.shelfLocation || 'COUNTER 1',
        collectionStatus: colStatus || 'Ready for Pickup',
        paymentStatus: isPaid ? 'Paid' : (data.paymentStatus || data.payment_status || 'Unpaid'),
        paymentUrl: data.paymentUrl || data.toyyibpayUrl || data.billUrl || data.checkoutUrl || null,
        billCode: data.billCode || data.bill_code || null,
        status: mappedStatus
      };

      this.currentParcel = parcel;

      // Sync fetched n8n parcel into SharedDB so Staff Terminal can also access it
      if (typeof SharedDB !== 'undefined') {
        const existing = SharedDB.findSimilarTracking(parcel.trackingNo);
        if (existing && existing.isExact) {
          SharedDB.updateParcel(existing.parcel.id, {
            studentName: parcel.studentName,
            courier: parcel.courier,
            shelfLocation: parcel.shelfLocation,
            status: parcel.status || existing.parcel.status
          });
        } else {
          SharedDB.addParcel({
            ...parcel,
            status: parcel.status || 'ready_for_pickup',
            arrivedAt: parcel.arrivedAt || 'Today'
          });
        }
      }

      if (parcel.status === 'not_available') {
        this.renderNotAvailableView(parcel);
      } else if (parcel.status === 'completed') {
        this.renderCompletedView(parcel);
      } else if (isPaid) {
        if (typeof UniSound !== 'undefined') UniSound.successChime();
        this.renderBarcodePassView(parcel);
      } else {
        if (typeof UniSound !== 'undefined') UniSound.successChime();
        this.renderPaymentPageView(parcel);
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

  // ── Render: ToyyibPay Payment Page (before 1D barcode pass) ─────────────
  renderPaymentPageView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    const fee = (typeof parcel.holdingFee === 'number' ? parcel.holdingFee : 1.00).toFixed(2);

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-ready">
          <div>
            <span class="status-badge-mini">💳 Payment Required · ToyyibPay</span>
            <h3 style="font-size:1.3rem;font-weight:900;margin-top:0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.72rem;opacity:0.85;">Holding Fee</div>
            <div style="font-weight:900;font-size:1.2rem;color:#fde047;">RM ${fee}</div>
          </div>
        </div>

        <div class="card-body">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.85rem;margin-bottom:1rem;">
            <div class="shelf-location-highlight" style="margin-bottom:0;">
              <div class="shelf-code-label">📍 Shelf No</div>
              <div class="shelf-code-display">${parcel.shelfLocation}</div>
            </div>
            <div class="shelf-location-highlight" style="margin-bottom:0;">
              <div class="shelf-code-label">📦 Parcel No</div>
              <div class="shelf-code-display">#${parcel.parcelNo || parcel.id}</div>
            </div>
          </div>

          <table class="detail-table">
            <tr><td>Receiver Name</td><td>${parcel.studentName}</td></tr>
            <tr><td>Tracking Number</td><td style="font-family:'JetBrains Mono',monospace;">${parcel.trackingNo}</td></tr>
            <tr><td>Payment Status</td><td><span style="color:#d97706;font-weight:800;">${parcel.paymentStatus || 'Unpaid'}</span></td></tr>
            <tr><td>Total Amount</td><td style="color:#5b189a;font-weight:900;">RM ${fee}</td></tr>
          </table>

          <button id="toyyibPayBtn" class="btn btn-primary btn-block" style="font-size:1rem;padding:0.85rem;" onclick="StudentApp.goToToyyibPay()">
            <span>💳 Pay RM ${fee} via ToyyibPay →</span>
          </button>
        </div>
      </div>`;
  },

  async goToToyyibPay() {
    if (!this.currentParcel) return;
    const p = this.currentParcel;

    // Save parcel in sessionStorage so return from ToyyibPay restores the 1D barcode pass
    try { sessionStorage.setItem(this.PENDING_PAY_KEY, JSON.stringify(p)); } catch (e) {}

    // 1. Direct ToyyibPay URL or billCode already provided by student-lookup
    if (p.paymentUrl) {
      window.location.href = p.paymentUrl;
      return;
    }
    if (p.billCode) {
      window.location.href = `https://toyyibpay.com/${p.billCode}`;
      return;
    }

    // 2. Otherwise request a ToyyibPay bill URL from n8n
    const btn = document.getElementById('toyyibPayBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ Connecting to ToyyibPay...</span>';
    }

    const email = p.email || 'student@uniparcel.com';
    const phone = p.phone || '0123456789';
    const returnUrl = `${window.location.origin}${window.location.pathname}?tracking=${encodeURIComponent(p.trackingNo)}&name=${encodeURIComponent(p.studentName)}`;

    try {
      const res = await fetch(this.TOYYIBPAY_CALLBACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_bill',
          trackingNumber: p.trackingNo,
          tracking_number: p.trackingNo,
          receiverName: p.studentName,
          parcelNo: p.parcelNo || p.id,
          shelfNo: p.shelfLocation,
          amount: p.holdingFee || 1.00,
          email,
          phone,
          returnUrl,
          callbackUrl: this.TOYYIBPAY_CALLBACK_URL
        })
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      const redirectUrl = data.paymentUrl || data.toyyibpayUrl || data.billUrl || data.url ||
        (data.billCode ? `https://toyyibpay.com/${data.billCode}` : null);

      if (redirectUrl) {
        window.location.href = redirectUrl;
        return;
      }

      throw new Error('ToyyibPay payment URL was not returned by n8n.');
    } catch (err) {
      console.error(err);
      if (typeof UniSound !== 'undefined') UniSound.errorBuzz();
      showAppToast('Could not open ToyyibPay page. Check n8n ToyyibPay workflow.', 'error');
      if (btn) {
        btn.disabled = false;
        const fee = (typeof p.holdingFee === 'number' ? p.holdingFee : 1.00).toFixed(2);
        btn.innerHTML = `<span>💳 Pay RM ${fee} via ToyyibPay →</span>`;
      }
    }
  },

  // ── Render: 1D Barcode Confirmation Pass for Staff ─────────────────────
  renderBarcodePassView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    const barcodeSVG = generate1DBarcodeSVG(parcel.trackingNo, 320, 88);

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-ready">
          <div>
            <span class="status-badge-mini">✅ Parcel Found · Ready for Staff Scan</span>
            <h3 style="font-size:1.3rem;font-weight:900;margin-top:0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="text-align:right;">
            <div style="font-size:0.72rem;opacity:0.85;">Courier</div>
            <div style="font-weight:900;font-size:1.05rem;">${parcel.courier}</div>
          </div>
        </div>

        <div class="card-body">
          <div class="ticket-wrapper" style="margin-bottom:1.15rem;">
            <div class="ticket-body" style="text-align:center;">
              <div style="font-size:0.7rem;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.5rem;">
                1D Barcode (Counter Scanner)
              </div>
              <div style="background:#ffffff;border:1.5px solid #e2e8f0;border-radius:12px;padding:1rem 0.75rem;display:inline-block;max-width:100%;">
                ${typeof JsBarcode === 'function' ? '<svg id="studentPassBarcode"></svg>' : barcodeSVG}
              </div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.85rem;margin-bottom:1rem;">
            <div class="shelf-location-highlight" style="margin-bottom:0;">
              <div class="shelf-code-label">📍 Shelf No</div>
              <div class="shelf-code-display">${parcel.shelfLocation}</div>
            </div>
            <div class="shelf-location-highlight" style="margin-bottom:0;">
              <div class="shelf-code-label">📦 Parcel No</div>
              <div class="shelf-code-display">#${parcel.parcelNo || parcel.id}</div>
            </div>
          </div>

          <table class="detail-table" style="margin-bottom:0;">
            <tr><td>Receiver Name</td><td>${parcel.studentName}</td></tr>
            <tr><td>Tracking Number</td><td style="font-family:'JetBrains Mono',monospace;">${parcel.trackingNo}</td></tr>
            <tr><td>Status</td><td><span style="color:#16a34a;font-weight:800;">${parcel.collectionStatus || 'In Store · Ready for Pickup'}</span></td></tr>
          </table>
        </div>
      </div>`;

    if (typeof JsBarcode === 'function') {
      try {
        JsBarcode('#studentPassBarcode', parcel.trackingNo, {
          format: 'CODE128',
          lineColor: '#0f172a',
          width: 2,
          height: 75,
          displayValue: true
        });
      } catch (e) {
        console.warn('JsBarcode render fallback:', e);
      }
    }
  },

  // ── Render: Parcel ready for pickup (legacy alias) ──────────────────────
  renderDetailsView(parcel) {
    this.renderBarcodePassView(parcel);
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

  // ── Reset search (collapse result panel smoothly) ───────────────────────
  resetSearch() {
    const grid = document.getElementById('studentPortalGrid');
    if (grid) grid.classList.remove('has-result');
    const panel = document.getElementById('studentMainDisplay');
    if (panel) {
      setTimeout(() => {
        if (grid && !grid.classList.contains('has-result')) panel.innerHTML = '';
      }, 500);
    }
    this.currentParcel = null;
  }
};

document.addEventListener('DOMContentLoaded', () => StudentApp.init());

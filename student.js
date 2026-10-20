/**
 * UniParcel - Student Instance Controller
 * Clean, production student self-service portal
 */

const StudentApp = {
  currentParcel: null,
  activeFlowStep: 'student_login',
  selectedPaymentType: 'fpx',
  selectedBank: 'Maybank2u',

  init() {
    // Subscribe to cross-instance real-time updates from staff
    SharedDB.subscribe(event => {
      this.handleStoreEvent(event);
    });

    const urlParams = new URLSearchParams(window.location.search);
    const trackingParam = urlParams.get('tracking');
    if (trackingParam) {
      const input = document.getElementById('studentTrackingInput');
      if (input) input.value = trackingParam;
      this.handleSearch({ trackingNo: trackingParam });
    } else {
      this.setFlowStep('student_login');
    }

    document.body.addEventListener('click', () => UniSound.init(), { once: true });
  },

  setFlowStep(stepId) {
    this.activeFlowStep = stepId;
    const badge = document.getElementById('studentStepBadge');
    if (badge) {
      badge.innerHTML = `<span class="pulse-dot"></span> Status: ${this.getStepLabel(stepId)}`;
    }

    document.querySelectorAll('.step-node').forEach(node => {
      const nid = node.getAttribute('data-step');
      node.classList.toggle('active', nid === stepId);
    });
  },

  getStepLabel(stepId) {
    const map = {
      'student_login': '1. Credentials Lookup',
      'check_db': '2. Checking Database',
      'decision_ready': '3. Verifying Status',
      'display_details': '3. Shelf Location & Fee',
      'payment_screen': '4. Checkout (RM 1.00)',
      'payment_failed_loop': 'Payment Retry',
      'generate_qr': '5. Digital Pick-Up Pass',
      'counter_pending': '5. Ready for Counter Pickup',
      'status_completed': '6. Collected'
    };
    return map[stepId] || stepId;
  },

  // Cross-tab real-time event handler
  handleStoreEvent(event) {
    if (!this.currentParcel) return;

    if (event.type === 'PARCEL_UPDATED' || event.type === 'CROSS_TAB_SYNC') {
      const refreshed = SharedDB.getById(this.currentParcel.id);
      if (refreshed) {
        const prevStatus = this.currentParcel.status;
        this.currentParcel = refreshed;

        // If staff marked it completed at counter
        if (prevStatus !== 'completed' && refreshed.status === 'completed') {
          UniSound.successChime();
          showAppToast(`Parcel handed over by Pusat Mel staff! Status: COMPLETED.`, 'success');
          this.setFlowStep('status_completed');
          this.renderCompletedView(refreshed);
        }
      }
    }
  },

  handleSearch(overrideData = null) {
    const nameInput = document.getElementById('studentNameInput');
    const idInput = document.getElementById('studentIdInput');
    const trackInput = document.getElementById('studentTrackingInput');
    const phoneInput = document.getElementById('studentPhoneInput');

    const name = overrideData?.name || (nameInput ? nameInput.value.trim() : '');
    const studentId = overrideData?.studentId || (idInput ? idInput.value.trim() : '');
    const trackingNo = overrideData?.trackingNo || (trackInput ? trackInput.value.trim() : '');
    const phone = overrideData?.phone || (phoneInput ? phoneInput.value.trim() : '');

    if (!trackingNo) {
      showAppToast('Please enter your Tracking Number.', 'error');
      UniSound.errorBuzz();
      return;
    }

    this.setFlowStep('check_db');
    const searchBtn = document.getElementById('searchSubmitBtn');
    if (searchBtn) {
      searchBtn.disabled = true;
      searchBtn.innerHTML = '<span>⏳ Searching Database for Similar Tracking...</span>';
    }

    setTimeout(() => {
      if (searchBtn) {
        searchBtn.disabled = false;
        searchBtn.innerHTML = '<span>🔍 Find &amp; Verify Parcel</span>';
      }

      // Query database for similar or exact tracking number
      const matchResult = SharedDB.findSimilarTracking(trackingNo);

      if (!matchResult) {
        this.setFlowStep('decision_ready');
        UniSound.errorBuzz();
        this.renderNotAvailableView({
          trackingNo: trackingNo.toUpperCase(),
          studentName: name || 'Student',
          studentId: studentId || 'N/A',
          notes: `No parcel found matching or similar to tracking number "${trackingNo}" in Pusat Mel database.`
        });
        return;
      }

      let parcel = matchResult.parcel;

      // Bind entered student credentials to the parcel record
      const updates = {};
      if (name) updates.studentName = name;
      if (studentId) updates.studentId = studentId.toUpperCase();
      if (phone) updates.phone = phone;

      if (Object.keys(updates).length > 0) {
        parcel = SharedDB.updateParcel(parcel.id, updates);
      }

      this.currentParcel = parcel;
      this.matchResult = matchResult;

      this.setFlowStep('decision_ready');

      if (!matchResult.isExact) {
        showAppToast(`Found matching parcel: ${parcel.trackingNo} (${matchResult.matchReason})`, 'info');
      }

      setTimeout(() => {
        if (parcel.status === 'not_available') {
          this.renderNotAvailableView(parcel);
        } else if (parcel.status === 'completed') {
          this.setFlowStep('status_completed');
          this.renderCompletedView(parcel);
        } else if (parcel.status === 'paid_ready') {
          this.setFlowStep('generate_qr');
          this.renderQRTicketView(parcel);
        } else {
          this.setFlowStep('display_details');
          UniSound.successChime();
          this.renderDetailsView(parcel);
        }
      }, 350);
    }, 450);
  },

  renderDetailsView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-ready">
          <div>
            <span class="status-badge-mini">Ready for Pickup</span>
            <h3 style="font-size: 1.35rem; font-weight: 800; margin-top: 0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 0.75rem; opacity: 0.85;">Courier</div>
            <div style="font-weight: 800; font-size: 1.1rem;">${parcel.courier}</div>
          </div>
        </div>

        <div class="card-body">
          <div class="shelf-location-highlight">
            <div class="shelf-code-label">📍 Assigned Shelf Location Code</div>
            <div class="shelf-code-display">${parcel.shelfLocation}</div>
            <div class="shelf-instruction">Secured at Pusat Mel Campus Hub. Ready for pickup counter verification.</div>
          </div>

          <div class="fee-highlight-card">
            <div class="fee-info">
              <h4>Holding & Handling Fee</h4>
              <p>Supported: FPX Online Banking &amp; Touch 'n Go eWallet</p>
            </div>
            <div class="fee-amount">RM ${parcel.holdingFee.toFixed(2)}</div>
          </div>

          <table class="detail-table">
            <tr><td>Student Name</td><td>${parcel.studentName}</td></tr>
            <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
            <tr><td>Phone Number</td><td>${parcel.phone}</td></tr>
            <tr><td>Arrival Timestamp</td><td>${parcel.arrivedAt || 'Recently'}</td></tr>
            <tr><td>Storage Center</td><td>Pusat Mel Universiti, Counter 1</td></tr>
          </table>

          <button class="btn btn-primary btn-block" style="font-size: 1.05rem;" onclick="StudentApp.openPaymentModal()">
            <span>💳 Proceed to Payment (RM 1.00) →</span>
          </button>
        </div>
      </div>
    `;
  },

  renderNotAvailableView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-not-ready">
          <div>
            <span class="status-badge-mini">In Transit</span>
            <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.35rem;">Parcel Not Available</h3>
          </div>
          <div style="font-size: 2rem;">📦⏳</div>
        </div>

        <div class="card-body" style="text-align: center; padding: 2.5rem 1.5rem;">
          <div style="font-size: 3.5rem; margin-bottom: 0.5rem;">🚚</div>
          <h3 style="font-size: 1.3rem; font-weight: 800; color: #9a3412; margin-bottom: 0.5rem;">
            Parcel Not Available for Pickup Yet
          </h3>
          <p style="font-size: 0.9rem; color: var(--gray-600); max-width: 440px; margin: 0 auto 1.5rem auto;">
            ${parcel.notes || 'This parcel has not arrived at Pusat Mel campus facility yet or is currently undergoing sorting.'}
          </p>

          <div style="background: var(--gray-50); border: 1.5px dashed var(--gray-300); border-radius: 12px; padding: 1.25rem; max-width: 400px; margin: 0 auto 1.5rem auto; text-align: left;">
            <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:0.4rem;">
              <span style="color:var(--gray-500);">Tracking Number:</span>
              <strong>${parcel.trackingNo || 'N/A'}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:0.85rem;">
              <span style="color:var(--gray-500);">Current Status:</span>
              <span style="color:#ea580c; font-weight:800;">In Transit to Pusat Mel</span>
            </div>
          </div>

          <button class="btn btn-secondary" onclick="location.reload()">
            <span>🔍 Lookup Another Parcel</span>
          </button>
        </div>
      </div>
    `;
  },

  renderQRTicketView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    this.setFlowStep('counter_pending');

    const qrPayload = JSON.stringify({
      pkgId: parcel.id,
      tracking: parcel.trackingNo,
      matric: parcel.studentId,
      shelf: parcel.shelfLocation,
      fee: 'PAID_RM1.00',
      timestamp: Date.now()
    });

    const qrSvg = generateDynamicQRSVG(qrPayload, 175);
    const barcode1dSvg = generate1DBarcodeSVG(parcel.trackingNo, 250, 65);

    container.innerHTML = `
      <div class="ticket-container">
        <div class="ticket-header-strip">
          <h3>UniParcel Pick-Up Ticket</h3>
          <p>Pusat Mel Universiti &bull; Electronic Gatepass</p>
        </div>

        <div class="ticket-body">
          <div class="qr-code-box">
            <div class="qr-canvas-container">
              ${qrSvg}
            </div>
            <div class="qr-live-badge">
              <span class="pulse-dot"></span> Dynamic QR &bull; Active Pass
            </div>
            <div style="margin-top: 0.85rem; padding-top: 0.75rem; border-top: 1px dashed var(--gray-200); width: 100%; display: flex; flex-direction: column; align-items: center;">
              <span style="font-size: 0.65rem; text-transform: uppercase; font-weight: 800; color: var(--gray-400); letter-spacing: 0.05em; margin-bottom: 0.25rem;">
                1D Laser Barcode (Code 39)
              </span>
              ${barcode1dSvg}
            </div>
          </div>

          <div class="ticket-divider">
            <div class="ticket-notch-left"></div>
            <div class="ticket-notch-right"></div>
          </div>

          <div class="ticket-details-grid">
            <div class="ticket-info-item ticket-shelf-badge">
              <div class="item-label">Assigned Shelf</div>
              <div class="item-val">${parcel.shelfLocation}</div>
            </div>
            <div class="ticket-info-item">
              <div class="item-label">Holding Fee Status</div>
              <div class="item-val" style="color: var(--success);">PAID (RM 1.00) ✓</div>
            </div>
            <div class="ticket-info-item">
              <div class="item-label">Student Name</div>
              <div class="item-val">${parcel.studentName}</div>
            </div>
            <div class="ticket-info-item">
              <div class="item-label">Matric ID</div>
              <div class="item-val">${parcel.studentId}</div>
            </div>
          </div>

          <div style="background: #eff6ff; border: 1.5px solid #bfdbfe; border-radius: 10px; padding: 0.85rem 1.25rem; width: 100%; margin-bottom: 1.25rem; font-size: 0.825rem; color: #1e40af; text-align: center;">
            📍 Present this Dynamic QR Pass on your mobile device at Pusat Mel Counter 1 to receive your parcel.
          </div>

          <div style="display: flex; gap: 0.75rem; width: 100%;">
            <button class="btn btn-secondary" style="flex: 1;" onclick="window.print()">
              <span>🖨️ Print / Save Pass</span>
            </button>
            <button class="btn btn-primary" style="flex: 1;" onclick="location.reload()">
              <span>🔍 Check Another Parcel</span>
            </button>
          </div>
        </div>
      </div>
    `;
  },

  renderCompletedView(parcel) {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-completed">
          <div>
            <span class="status-badge-mini">Order Finished</span>
            <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.35rem;">${parcel.trackingNo}</h3>
          </div>
          <div style="color: #4ade80; font-weight: 800;">✓ HANDED OVER</div>
        </div>

        <div class="card-body" style="text-align: center; padding: 2.5rem 1.5rem;">
          <div style="font-size: 4rem; margin-bottom: 0.5rem;">🎉</div>
          <h3 style="font-size: 1.35rem; font-weight: 800; color: var(--gray-900); margin-bottom: 0.35rem;">
            Parcel Successfully Collected!
          </h3>
          <p style="font-size: 0.85rem; color: var(--gray-500); margin-bottom: 1.5rem;">
            This package has been verified by counter staff and released from Pusat Mel.
          </p>

          <table class="detail-table" style="max-width: 440px; margin: 0 auto 1.5rem auto;">
            <tr><td>Recipient</td><td>${parcel.studentName}</td></tr>
            <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
            <tr><td>Shelf Retrieved</td><td>${parcel.shelfLocation}</td></tr>
            <tr><td>Holding Fee Paid</td><td>RM ${parcel.holdingFee.toFixed(2)} (${parcel.paymentMethod || 'FPX/eWallet'})</td></tr>
            <tr><td>Collection Timestamp</td><td>${parcel.completedAt || 'Recently'}</td></tr>
          </table>

          <button class="btn btn-secondary" onclick="location.reload()">
            <span>🔍 Lookup Another Parcel</span>
          </button>
        </div>
      </div>
    `;
  },

  openPaymentModal() {
    this.setFlowStep('payment_screen');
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

    document.getElementById('fpxBankOptions').style.display = type === 'fpx' ? 'grid' : 'none';
    document.getElementById('ewalletOptions').style.display = type === 'ewallet' ? 'grid' : 'none';
  },

  selectBank(name, el) {
    this.selectedBank = name;
    document.querySelectorAll('.gateway-option').forEach(e => e.classList.remove('selected'));
    if (el) el.classList.add('selected');
  },

  processPayment(isSuccess = true) {
    const payBtn = document.getElementById('paySuccessBtn');
    if (payBtn) {
      payBtn.disabled = true;
      payBtn.innerText = 'Connecting to Secure Gateway...';
    }

    setTimeout(() => {
      if (payBtn) {
        payBtn.disabled = false;
        payBtn.innerText = '🔒 Confirm & Pay RM 1.00';
      }

      this.closePaymentModal();

      if (isSuccess) {
        UniSound.successChime();
        const updated = SharedDB.updateParcel(this.currentParcel.id, {
          status: 'paid_ready',
          paidAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          paymentMethod: `${this.selectedBank} (${this.selectedPaymentType.toUpperCase()})`
        });

        this.currentParcel = updated;
        showAppToast(`Payment of RM 1.00 via ${this.selectedBank} Successful!`, 'success');
        this.setFlowStep('generate_qr');
        this.renderQRTicketView(updated);
      } else {
        UniSound.errorBuzz();
        showAppToast('Payment could not be completed. Please try again.', 'error');
        this.setFlowStep('payment_failed_loop');

        setTimeout(() => {
          this.renderDetailsView(this.currentParcel);
          this.renderPaymentRetryAlert();
        }, 600);
      }
    }, 600);
  },

  renderPaymentRetryAlert() {
    const container = document.getElementById('studentMainDisplay');
    if (!container) return;

    const retryBox = document.createElement('div');
    retryBox.style.background = '#fef2f2';
    retryBox.style.border = '2px dashed #f87171';
    retryBox.style.padding = '1rem';
    retryBox.style.borderRadius = '12px';
    retryBox.style.marginBottom = '1.25rem';
    retryBox.style.display = 'flex';
    retryBox.style.alignItems = 'center';
    retryBox.style.justifyContent = 'space-between';

    retryBox.innerHTML = `
      <div style="display:flex; align-items:center; gap:0.6rem;">
        <span style="font-size:1.5rem;">⚠️</span>
        <div>
          <h4 style="font-size:0.9rem; font-weight:800; color:#991b1b;">Payment Unsuccessful</h4>
          <p style="font-size:0.75rem; color:#b91c1c;">The transaction was not completed. Please select another bank or eWallet and try again.</p>
        </div>
      </div>
      <button class="btn btn-primary" style="padding:0.4rem 0.8rem; font-size:0.8rem;" onclick="StudentApp.openPaymentModal()">
        Retry Payment
      </button>
    `;

    const body = container.querySelector('.card-body');
    if (body) {
      body.insertBefore(retryBox, body.firstChild);
    }
  }
};

document.addEventListener('DOMContentLoaded', () => StudentApp.init());

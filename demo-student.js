/**
 * UniParcel - Dedicated Student Demo Controller
 * Features scenario presets, payment loopback tests, and 1D Barcode + QR generation
 */

const DemoStudentApp = {
  currentParcel: null,
  activeFlowStep: 'student_login',
  selectedPaymentType: 'fpx',
  selectedBank: 'Maybank2u',

  init() {
    SharedDB.subscribe(event => {
      this.handleStoreEvent(event);
    });

    const urlParams = new URLSearchParams(window.location.search);
    const tracking = urlParams.get('tracking');
    if (tracking) {
      const trackInput = document.getElementById('demoTrackingInput');
      if (trackInput) trackInput.value = tracking;
      this.handleSearch({ trackingNo: tracking });
    } else {
      this.setFlowStep('student_login');
    }

    document.body.addEventListener('click', () => UniSound.init(), { once: true });
  },

  setFlowStep(stepId) {
    this.activeFlowStep = stepId;
    const badge = document.getElementById('demoStudentStepBadge');
    if (badge) {
      badge.innerHTML = `<span class="pulse-dot"></span> Flowchart: ${this.getStepLabel(stepId)}`;
    }

    document.querySelectorAll('.step-node').forEach(node => {
      const nid = node.getAttribute('data-step');
      node.classList.toggle('active', nid === stepId);
    });
  },

  getStepLabel(stepId) {
    const map = {
      'student_login': '1. Credentials Lookup',
      'check_db': '2. Checking DB',
      'decision_ready': '3. Ready for Pickup?',
      'display_details': '4. Shelf & Fee (RM 1.00)',
      'payment_screen': '5. Payment Screen',
      'payment_failed_loop': '↩ Payment Failed (Green Loopback)',
      'generate_qr': '6. 1D & QR Pass Generated',
      'counter_pending': '7. Present at Counter',
      'status_completed': '8. Handover Completed'
    };
    return map[stepId] || stepId;
  },

  handleStoreEvent(event) {
    if (!this.currentParcel) return;

    if (event.type === 'PARCEL_UPDATED' || event.type === 'CROSS_TAB_SYNC') {
      const refreshed = SharedDB.getById(this.currentParcel.id);
      if (refreshed) {
        const prev = this.currentParcel.status;
        this.currentParcel = refreshed;

        if (prev !== 'completed' && refreshed.status === 'completed') {
          UniSound.successChime();
          showAppToast(`🎉 Staff marked parcel ${refreshed.trackingNo} as COMPLETED!`, 'success');
          this.setFlowStep('status_completed');
          this.renderCompletedView(refreshed);
        }
      }
    }
  },

  handleSearch(overrideData = null) {
    const nameInput = document.getElementById('demoNameInput');
    const idInput = document.getElementById('demoIdInput');
    const trackInput = document.getElementById('demoTrackingInput');
    const phoneInput = document.getElementById('demoPhoneInput');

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
    const btn = document.getElementById('demoSearchBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ Searching Database for Similar Tracking...</span>';
    }

    setTimeout(() => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>🔍 Find Similar Tracking &amp; Verify</span>';
      }

      // Find exact or similar tracking number in database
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
      }, 300);
    }, 450);
  },

  renderDetailsView(parcel) {
    const container = document.getElementById('demoStudentMainDisplay');
    if (!container) return;

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-ready">
          <div>
            <span class="status-badge-mini">Demo: Ready for Pickup</span>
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
            <div class="shelf-instruction">Secured at Pusat Mel Campus Hub Rack.</div>
          </div>

          <div class="fee-highlight-card">
            <div class="fee-info">
              <h4>Holding & Storage Fee</h4>
              <p>Supported: FPX Online Banking &amp; Touch 'n Go eWallet</p>
            </div>
            <div class="fee-amount">RM ${parcel.holdingFee.toFixed(2)}</div>
          </div>

          <table class="detail-table">
            <tr><td>Student Name</td><td>${parcel.studentName}</td></tr>
            <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
            <tr><td>Phone Number</td><td>${parcel.phone}</td></tr>
            <tr><td>Arrival Timestamp</td><td>${parcel.arrivedAt || 'Recently'}</td></tr>
          </table>

          <button class="btn btn-primary btn-block" style="font-size: 1.05rem;" onclick="DemoStudentApp.openPaymentModal()">
            <span>💳 Proceed to Payment Screen (RM 1.00) →</span>
          </button>
        </div>
      </div>
    `;
  },

  renderNotAvailableView(parcel) {
    const container = document.getElementById('demoStudentMainDisplay');
    if (!container) return;

    container.innerHTML = `
      <div class="parcel-result-card">
        <div class="parcel-banner banner-not-ready">
          <div>
            <span class="status-badge-mini">Decision: Not Ready</span>
            <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.35rem;">Parcel Not Available</h3>
          </div>
          <div style="font-size: 2rem;">📦⏳</div>
        </div>

        <div class="card-body" style="text-align: center; padding: 2.5rem 1.5rem;">
          <div style="font-size: 3.5rem; margin-bottom: 0.5rem;">🚚</div>
          <h3 style="font-size: 1.3rem; font-weight: 800; color: #9a3412; margin-bottom: 0.5rem;">
            Parcel Not Ready for Pickup
          </h3>
          <p style="font-size: 0.9rem; color: var(--gray-600); max-width: 440px; margin: 0 auto 1.5rem auto;">
            ${parcel.notes || 'In transit to campus mail facility.'}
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

          <button class="btn btn-secondary" onclick="DemoStudentApp.simulateArrival('${parcel.id}')">
            <span>🚚 Simulate Arrival at Pusat Mel (Assign Shelf)</span>
          </button>
        </div>
      </div>
    `;
  },

  renderQRTicketView(parcel) {
    const container = document.getElementById('demoStudentMainDisplay');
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
    const barcode1dSvg = generate1DBarcodeSVG(parcel.trackingNo, 260, 68);

    container.innerHTML = `
      <div class="ticket-container">
        <div class="ticket-header-strip" style="background: linear-gradient(135deg, #7c3aed, #4f46e5);">
          <h3>UniParcel Pick-Up Ticket [DEMO]</h3>
          <p>Features 1D Barcode &amp; Dynamic QR Code</p>
        </div>

        <div class="ticket-body">
          <div class="qr-code-box">
            <div class="qr-canvas-container">
              ${qrSvg}
            </div>
            <div class="qr-live-badge">
              <span class="pulse-dot"></span> Dynamic 2D QR Pass
            </div>

            <!-- 1D Barcode Integration -->
            <div style="margin-top: 1rem; padding-top: 0.85rem; border-top: 1px dashed var(--gray-200); width: 100%; display: flex; flex-direction: column; align-items: center;">
              <span style="font-size: 0.7rem; text-transform: uppercase; font-weight: 800; color: #6d28d9; letter-spacing: 0.05em; margin-bottom: 0.35rem;">
                🎯 1D Laser Barcode (Code 39) - Scannable by 1D Guns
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
              <div class="item-label">Holding Fee</div>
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

          <div style="background: #eff6ff; border: 1.5px solid #bfdbfe; border-radius: 10px; padding: 0.85rem 1.25rem; width: 100%; margin-bottom: 1.25rem; font-size: 0.8rem; color: #1e40af; text-align: center;">
            ⚡ <strong>1D Barcode Ready:</strong> You can point a handheld 1D USB/Bluetooth barcode scanner directly at the barcode above!
          </div>

          <div style="display: flex; gap: 0.75rem; width: 100%;">
            <button class="btn btn-secondary" style="flex: 1;" onclick="window.print()">
              <span>🖨️ Print Ticket</span>
            </button>
            <a href="demo-staff.html?scan=${parcel.trackingNo}" target="_blank" class="btn btn-primary" style="flex: 1.5; text-decoration: none; background: #059669;">
              <span>🏢 Scan in Staff Counter Demo →</span>
            </a>
          </div>
        </div>
      </div>
    `;
  },

  renderCompletedView(parcel) {
    const container = document.getElementById('demoStudentMainDisplay');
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
            Parcel Collected &amp; Completed!
          </h3>
          <p style="font-size: 0.85rem; color: var(--gray-500); margin-bottom: 1.5rem;">
            Verified and handed over by counter staff.
          </p>

          <table class="detail-table" style="max-width: 440px; margin: 0 auto 1.5rem auto;">
            <tr><td>Recipient</td><td>${parcel.studentName}</td></tr>
            <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
            <tr><td>Shelf Retrieved</td><td>${parcel.shelfLocation}</td></tr>
            <tr><td>Holding Fee Paid</td><td>RM ${parcel.holdingFee.toFixed(2)} (${parcel.paymentMethod || 'FPX/eWallet'})</td></tr>
            <tr><td>Collection Timestamp</td><td>${parcel.completedAt || 'Recently'}</td></tr>
          </table>

          <button class="btn btn-secondary" onclick="location.reload()">
            <span>🔄 Test Another Parcel</span>
          </button>
        </div>
      </div>
    `;
  },

  openPaymentModal() {
    this.setFlowStep('payment_screen');
    const modal = document.getElementById('demoPaymentModal');
    if (modal) modal.classList.add('open');
  },

  closePaymentModal() {
    const modal = document.getElementById('demoPaymentModal');
    if (modal) modal.classList.remove('open');
  },

  selectPaymentTab(type) {
    this.selectedPaymentType = type;
    document.getElementById('demoFpxTab').classList.toggle('active', type === 'fpx');
    document.getElementById('demoEwalletTab').classList.toggle('active', type === 'ewallet');

    document.getElementById('demoFpxOptions').style.display = type === 'fpx' ? 'grid' : 'none';
    document.getElementById('demoEwalletOptions').style.display = type === 'ewallet' ? 'grid' : 'none';
  },

  selectBank(name, el) {
    this.selectedBank = name;
    document.querySelectorAll('.gateway-option').forEach(e => e.classList.remove('selected'));
    if (el) el.classList.add('selected');
  },

  processPayment(isSuccess = true) {
    const btn = document.getElementById('demoPaySuccessBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerText = 'Connecting...';
    }

    setTimeout(() => {
      if (btn) {
        btn.disabled = false;
        btn.innerText = '✅ Simulate Success (RM 1.00)';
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
        showAppToast('Payment Failed! Testing flowchart green loopback arrow.', 'error');
        this.setFlowStep('payment_failed_loop');

        setTimeout(() => {
          this.renderDetailsView(this.currentParcel);
          this.renderPaymentRetryAlert();
        }, 600);
      }
    }, 500);
  },

  renderPaymentRetryAlert() {
    const container = document.getElementById('demoStudentMainDisplay');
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
          <h4 style="font-size:0.9rem; font-weight:800; color:#991b1b;">Payment Failed (Flowchart Green Loopback)</h4>
          <p style="font-size:0.75rem; color:#b91c1c;">Green arrow followed: Returned to parcel details to retry checkout.</p>
        </div>
      </div>
      <button class="btn btn-primary" style="padding:0.4rem 0.8rem; font-size:0.8rem;" onclick="DemoStudentApp.openPaymentModal()">
        Retry Payment
      </button>
    `;

    const body = container.querySelector('.card-body');
    if (body) {
      body.insertBefore(retryBox, body.firstChild);
    }
  },

  quickFill(preset) {
    const all = SharedDB.getAll();
    let target = null;
    if (preset === 'ready') target = all.find(p => p.status === 'ready_for_pickup');
    else if (preset === 'transit') target = all.find(p => p.status === 'not_available');
    else if (preset === 'paid') target = all.find(p => p.status === 'paid_ready');
    else if (preset === 'completed') target = all.find(p => p.status === 'completed');

    if (target) {
      const nameInput = document.getElementById('demoNameInput');
      const idInput = document.getElementById('demoIdInput');
      const trackInput = document.getElementById('demoTrackingInput');
      const phoneInput = document.getElementById('demoPhoneInput');

      if (nameInput) nameInput.value = target.studentName;
      if (idInput) idInput.value = target.studentId;
      if (trackInput) trackInput.value = target.trackingNo;
      if (phoneInput) phoneInput.value = target.phone;

      this.handleSearch({
        name: target.studentName,
        studentId: target.studentId,
        trackingNo: target.trackingNo,
        phone: target.phone
      });
    }
  },

  simulateArrival(parcelId) {
    const updated = SharedDB.updateParcel(parcelId, {
      status: 'ready_for_pickup',
      shelfLocation: 'SHELF B3-19',
      arrivedAt: 'Just now'
    });
    this.currentParcel = updated;
    showAppToast(`Parcel ${updated.trackingNo} assigned to ${updated.shelfLocation}! Ready for pickup.`, 'success');
    this.renderDetailsView(updated);
  }
};

document.addEventListener('DOMContentLoaded', () => DemoStudentApp.init());

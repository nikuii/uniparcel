/**
 * UniParcel - Staff Demo Controller with 1D Barcode Integration & Test Lab
 */

const DemoStaffApp = {
  currentScannedParcel: null,
  activeFilter: 'all',
  hardwareScanner: null,

  init() {
    this.renderStats();
    this.renderInventoryTable();

    // Initialize 1D / 2D Hardware Barcode Scanner listener
    this.hardwareScanner = new HardwareBarcodeScanner((scannedCode) => {
      const input = document.getElementById('demoStaffScanInput');
      if (input) input.value = scannedCode;
      this.handleScan(scannedCode);
    });

    // Check URL parameters for direct scan
    const urlParams = new URLSearchParams(window.location.search);
    const scanParam = urlParams.get('scan');
    if (scanParam) {
      document.getElementById('demoStaffScanInput').value = scanParam;
      this.handleScan(scanParam);
    }

    SharedDB.subscribe(event => {
      this.renderStats();
      this.renderInventoryTable();

      if (event.type === 'PARCEL_UPDATED' && event.parcel) {
        if (this.currentScannedParcel && this.currentScannedParcel.id === event.parcel.id) {
          this.currentScannedParcel = event.parcel;
          this.renderVerificationScreen(event.parcel);
        }
      }
    });

    document.body.addEventListener('click', () => UniSound.init(), { once: true });
  },

  renderStats() {
    const parcels = SharedDB.getAll();
    document.getElementById('demoStatTotal').innerText = parcels.length;
    document.getElementById('demoStatReady').innerText = parcels.filter(p => p.status === 'ready_for_pickup').length;
    document.getElementById('demoStatPaid').innerText = parcels.filter(p => p.status === 'paid_ready').length;
    document.getElementById('demoStatCompleted').innerText = parcels.filter(p => p.status === 'completed').length;
  },

  handleScan(overrideCode = null) {
    const input = document.getElementById('demoStaffScanInput');
    const code = overrideCode || (input ? input.value : '');

    if (!code.trim()) {
      showAppToast('Please scan a 1D barcode or enter a tracking number.', 'error');
      UniSound.errorBuzz();
      return;
    }

    const btn = document.getElementById('demoStaffScanBtn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⚡ Decoding 1D/2D Barcode...</span>';
    }

    UniSound.scanBeep();

    setTimeout(() => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>📷 Manual Scan / Enter</span>';
      }

      let query = code.trim();
      try {
        const parsed = JSON.parse(code);
        if (parsed.tracking) query = parsed.tracking;
      } catch (e) {}

      const parcel = SharedDB.findByQuery(query);

      if (!parcel) {
        UniSound.errorBuzz();
        showAppToast(`Barcode "${query}" not found in database.`, 'error');
        this.renderNotFoundScreen(query);
        return;
      }

      this.currentScannedParcel = parcel;
      UniSound.successChime();
      this.renderVerificationScreen(parcel);
      showAppToast(`Scanned: ${parcel.trackingNo} (${parcel.studentName})`, 'success');
    }, 350);
  },

  simulateHardwareBurst(code) {
    if (this.hardwareScanner) {
      this.hardwareScanner.simulateScan(code);
    }
  },

  renderVerificationScreen(parcel) {
    const container = document.getElementById('demoStaffDisplayArea');
    if (!container) return;

    const isPaid = parcel.status === 'paid_ready' || parcel.status === 'completed';

    container.innerHTML = `
      <div class="verification-result-box" style="animation: fadeIn 0.3s ease;">
        
        <div class="verified-stamp" style="${isPaid ? '' : 'background: #fef2f2; border-color: #fecaca; color: #dc2626;'}">
          <span style="font-size: 1.5rem;">${isPaid ? '✅' : '⚠️'}</span>
          <div>
            <div style="font-size: 1.05rem; font-weight: 800;">
              ${isPaid ? 'PAYMENT AUTO-VERIFIED: PAID (RM 1.00)' : 'PAYMENT REQUIRED: UNPAID (RM 1.00)'}
            </div>
            <div style="font-size: 0.8rem; font-weight: 500; opacity: 0.9;">
              ${isPaid ? `Authorized via ${parcel.paymentMethod || 'FPX/eWallet'} &bull; Digital Gatepass Valid` : 'Student must settle fee before parcel handover.'}
            </div>
          </div>
        </div>

        <!-- Shelf Location Code -->
        <div class="shelf-location-highlight" style="background: #eff6ff; border: 2.5px solid #2563eb; padding: 1.5rem;">
          <div class="shelf-code-label" style="color: #1e40af; font-size: 0.85rem;">
            🎯 TARGET SHELF LOCATION FOR RETRIEVAL
          </div>
          <div class="shelf-code-display" style="color: #1e3a8a; font-size: 3rem; margin: 0.35rem 0;">
            ${parcel.shelfLocation}
          </div>
          <div class="shelf-instruction" style="font-size: 0.85rem; color: #1e3a8a;">
            Staff: Retrieve package from shelf <strong>${parcel.shelfLocation}</strong> and verify student ID.
          </div>
        </div>

        <table class="detail-table" style="margin-top: 1rem;">
          <tr><td>Student Recipient</td><td><strong>${parcel.studentName}</strong></td></tr>
          <tr><td>Matric ID</td><td><code>${parcel.studentId}</code></td></tr>
          <tr><td>Tracking Number</td><td>${parcel.trackingNo}</td></tr>
          <tr><td>Courier</td><td>${parcel.courier}</td></tr>
          <tr><td>Status</td><td><span class="status-pill ${isPaid ? 'paid' : 'unpaid'}">${parcel.status.toUpperCase()}</span></td></tr>
        </table>

        ${parcel.status === 'completed' ? `
          <div style="background: #f1f5f9; border: 1px solid var(--gray-300); padding: 1.25rem; border-radius: 12px; text-align: center; font-weight: 700; color: #475569; margin-top: 1.25rem;">
            ✓ Parcel already completed and collected at ${parcel.completedAt || 'earlier'}.
          </div>
        ` : `
          <div class="staff-handover-banner" style="margin-top: 1.25rem;">
            <div style="font-size: 0.85rem; font-weight: 700; color: #1e40af; margin-bottom: 0.6rem;">
              Staff Action: Verify Student Identity &amp; Confirm Handover
            </div>
            <button 
              class="btn btn-success btn-block" 
              style="font-size: 1.05rem; padding: 0.9rem;"
              onclick="DemoStaffApp.completeHandover('${parcel.id}')"
              ${!isPaid ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}
            >
              <span>🤝 Confirm Handover &amp; Release Package</span>
            </button>
            ${!isPaid ? '<p style="color:#dc2626; font-size:0.75rem; margin-top:0.4rem; font-weight:700;">Cannot release parcel until holding fee is paid in student view.</p>' : ''}
          </div>
        `}

      </div>
    `;
  },

  renderNotFoundScreen(query) {
    const container = document.getElementById('demoStaffDisplayArea');
    if (!container) return;

    container.innerHTML = `
      <div class="verification-result-box" style="text-align: center; padding: 3rem 1.5rem;">
        <div style="font-size: 3rem; margin-bottom: 0.5rem;">❌</div>
        <h3 style="font-size: 1.25rem; font-weight: 800; color: #991b1b; margin-bottom: 0.35rem;">Barcode Not Found</h3>
        <p style="font-size: 0.85rem; color: var(--gray-600); max-width: 360px; margin: 0 auto 1.25rem auto;">
          No parcel record exists matching code <code>${query}</code>.
        </p>
        <button class="btn btn-secondary" onclick="document.getElementById('demoStaffScanInput').focus()">
          <span>Try Another Barcode</span>
        </button>
      </div>
    `;
  },

  completeHandover(parcelId) {
    UniSound.successChime();
    const updated = SharedDB.updateParcel(parcelId, {
      status: 'completed',
      completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    this.currentScannedParcel = updated;
    this.renderStats();
    this.renderInventoryTable();
    this.renderVerificationScreen(updated);
    showAppToast(`✅ Handover Complete! Parcel ${updated.trackingNo} status updated to COMPLETED.`, 'success');
  },

  filterInventory(filterType) {
    this.activeFilter = filterType;
    document.querySelectorAll('.filter-pill-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-filter') === filterType);
    });
    this.renderInventoryTable();
  },

  renderInventoryTable() {
    const tableBody = document.getElementById('demoStaffInventoryTable');
    if (!tableBody) return;

    let parcels = SharedDB.getAll();
    if (this.activeFilter === 'ready') parcels = parcels.filter(p => p.status === 'ready_for_pickup');
    else if (this.activeFilter === 'paid') parcels = parcels.filter(p => p.status === 'paid_ready');
    else if (this.activeFilter === 'completed') parcels = parcels.filter(p => p.status === 'completed');

    tableBody.innerHTML = parcels.map(p => `
      <tr>
        <td>
          <strong>${p.trackingNo}</strong><br>
          <small style="color:var(--gray-500);">${p.courier}</small>
        </td>
        <td>
          ${p.studentName}<br>
          <code style="font-size:0.75rem; color:var(--gray-500);">${p.studentId}</code>
        </td>
        <td>
          <span style="font-family: monospace; font-weight:800; background:#f1f5f9; padding:0.2rem 0.5rem; border-radius:4px;">
            ${p.shelfLocation}
          </span>
        </td>
        <td>RM ${p.holdingFee.toFixed(2)}</td>
        <td>
          <span class="status-pill ${p.status === 'ready_for_pickup' ? 'ready' : p.status === 'paid_ready' ? 'paid' : p.status === 'completed' ? 'completed' : 'transit'}">
            ${p.status.replace(/_/g, ' ').toUpperCase()}
          </span>
        </td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button class="btn btn-secondary" style="padding: 0.25rem 0.5rem; font-size: 0.72rem;" onclick="DemoStaffApp.showBarcodeForParcel('${p.trackingNo}')">
              📊 1D Barcode
            </button>
            <button class="btn btn-secondary" style="padding: 0.25rem 0.5rem; font-size: 0.72rem; background: #059669; color: white;" onclick="DemoStaffApp.simulateHardwareBurst('${p.trackingNo}')">
              ⚡ 1D Scan
            </button>
          </div>
        </td>
      </tr>
    `).join('');
  },

  // 1D Barcode Modal for testing physical scanner guns
  openBarcodeGeneratorModal() {
    this.loadModalBarcode('SPXMY0829104');
    document.getElementById('barcodeTestModal').classList.add('open');
  },

  closeBarcodeModal() {
    document.getElementById('barcodeTestModal').classList.remove('open');
  },

  showBarcodeForParcel(trackingNo) {
    this.loadModalBarcode(trackingNo);
    document.getElementById('barcodeTestModal').classList.add('open');
  },

  loadModalBarcode(code) {
    const container = document.getElementById('barcodeModalContainer');
    if (container) {
      container.innerHTML = generate1DBarcodeSVG(code, 340, 85);
    }
  }
};

document.addEventListener('DOMContentLoaded', () => DemoStaffApp.init());

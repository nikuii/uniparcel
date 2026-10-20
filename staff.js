/**
 * UniParcel - Dedicated Pusat Mel Staff Counter Controller
 * Handles the Staff Flowchart sequence (Scan QR -> Auto-verify & Show Shelf -> Handover -> Complete)
 */

const StaffApp = {
  currentScannedParcel: null,
  activeFilter: 'all',

  init() {
    this.renderStats();
    this.renderInventoryTable();

    // Hardware 1D / 2D Barcode Scanner Integration (USB / Bluetooth HID)
    this.hardwareScanner = new HardwareBarcodeScanner((scannedCode) => {
      const input = document.getElementById('staffScanInput');
      if (input) input.value = scannedCode;
      this.handleScan(scannedCode);
    });

    // Subscribe to cross-instance real-time updates from student.html
    SharedDB.subscribe(event => {
      this.renderStats();
      this.renderInventoryTable();

      if (event.type === 'PARCEL_UPDATED' && event.parcel) {
        // If a student just paid in student.html while staff has that parcel opened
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
    const total = parcels.length;
    const ready = parcels.filter(p => p.status === 'ready_for_pickup').length;
    const paid = parcels.filter(p => p.status === 'paid_ready').length;
    const completed = parcels.filter(p => p.status === 'completed').length;

    const elTotal = document.getElementById('statTotal');
    const elReady = document.getElementById('statReady');
    const elPaid = document.getElementById('statPaid');
    const elCompleted = document.getElementById('statCompleted');

    if (elTotal) elTotal.innerText = total;
    if (elReady) elReady.innerText = ready;
    if (elPaid) elPaid.innerText = paid;
    if (elCompleted) elCompleted.innerText = completed;
  },

  /**
   * Flowchart Step: Counter scanner scans QR code
   */
  handleScan(overrideCode = null) {
    const input = document.getElementById('staffScanInput');
    const code = overrideCode || (input ? input.value : '');

    if (!code.trim()) {
      showAppToast('Please scan a QR code ticket or enter a tracking number.', 'error');
      UniSound.errorBuzz();
      return;
    }

    const scanBtn = document.getElementById('staffScanBtn');
    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.innerHTML = '<span>⚡ Scanning & Decoding QR...</span>';
    }

    UniSound.scanBeep();

    setTimeout(() => {
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.innerHTML = '<span>📷 Scan QR Ticket</span>';
      }

      // Check if input is a JSON payload from the dynamic QR code
      let trackingToFind = code.trim();
      try {
        const parsed = JSON.parse(code);
        if (parsed.tracking) trackingToFind = parsed.tracking;
      } catch (e) {
        // Plain tracking number or student ID
      }

      const parcel = SharedDB.findByQuery(trackingToFind);

      if (!parcel) {
        UniSound.errorBuzz();
        showAppToast('QR Ticket / Tracking Number not recognized in Pusat Mel database.', 'error');
        this.renderNotFoundScreen(trackingToFind);
        return;
      }

      this.currentScannedParcel = parcel;
      UniSound.successChime();

      // Flowchart Step: Screen shows Shelf location & auto verifies payment
      this.renderVerificationScreen(parcel);
      showAppToast(`Scanned: ${parcel.trackingNo} for student ${parcel.studentName}`, 'success');
    }, 450);
  },

  /**
   * Flowchart Step: Screen shows Shelf location & auto verifies payment
   */
  renderVerificationScreen(parcel) {
    const container = document.getElementById('staffDisplayArea');
    if (!container) return;

    const isPaid = parcel.status === 'paid_ready' || parcel.status === 'completed';

    container.innerHTML = `
      <div class="verification-result-box" style="animation: fadeIn 0.3s ease;">
        
        <!-- Auto Verify Payment Badge -->
        <div class="verified-stamp" style="${isPaid ? '' : 'background: #fef2f2; border-color: #fecaca; color: #dc2626;'}">
          <span style="font-size: 1.5rem;">${isPaid ? '✅' : '⚠️'}</span>
          <div>
            <div style="font-size: 1.05rem; font-weight: 800;">
              ${isPaid ? 'PAYMENT AUTO-VERIFIED: PAID (RM 1.00)' : 'PAYMENT REQUIRED: UNPAID (RM 1.00)'}
            </div>
            <div style="font-size: 0.8rem; font-weight: 500; opacity: 0.9;">
              ${isPaid ? `Authorized via ${parcel.paymentMethod || 'FPX/eWallet'} &bull; Digital Gatepass Valid` : 'Student must complete payment in Student Portal before parcel can be released.'}
            </div>
          </div>
        </div>

        <!-- Flowchart: Screen shows Shelf Location -->
        <div class="shelf-location-highlight" style="background: #eff6ff; border: 2.5px solid #2563eb; padding: 1.5rem;">
          <div class="shelf-code-label" style="color: #1e40af; font-size: 0.85rem;">
            🎯 TARGET SHELF LOCATION FOR RETRIEVAL
          </div>
          <div class="shelf-code-display" style="color: #1e3a8a; font-size: 3rem; margin: 0.35rem 0;">
            ${parcel.shelfLocation}
          </div>
          <div class="shelf-instruction" style="font-size: 0.85rem; color: #1e3a8a;">
            Staff: Retrieve package from rack <strong>${parcel.shelfLocation}</strong> and verify student identity.
          </div>
        </div>

        <!-- Verification Detail Grid -->
        <table class="detail-table" style="margin-top: 1rem;">
          <tr>
            <td>Student Recipient</td>
            <td><strong>${parcel.studentName}</strong></td>
          </tr>
          <tr>
            <td>Matric ID</td>
            <td><code style="background:#f1f5f9; padding:0.2rem 0.5rem; border-radius:4px; font-weight:700;">${parcel.studentId}</code></td>
          </tr>
          <tr>
            <td>Tracking Number</td>
            <td>${parcel.trackingNo}</td>
          </tr>
          <tr>
            <td>Courier Service</td>
            <td>${parcel.courier}</td>
          </tr>
          <tr>
            <td>Status</td>
            <td>
              <span class="status-pill ${isPaid ? 'paid' : 'unpaid'}">
                ${parcel.status.replace(/_/g, ' ').toUpperCase()}
              </span>
            </td>
          </tr>
        </table>

        <!-- Flowchart: Staff hands over parcel & Update status: "Completed" -->
        ${parcel.status === 'completed' ? `
          <div style="background: #f1f5f9; border: 1px solid var(--gray-300); padding: 1.25rem; border-radius: 12px; text-align: center; font-weight: 700; color: #475569; margin-top: 1.25rem;">
            ✓ Parcel has already been collected and marked as COMPLETED at ${parcel.completedAt || 'earlier'}.
          </div>
        ` : `
          <div class="staff-handover-banner" style="margin-top: 1.25rem;">
            <div style="font-size: 0.85rem; font-weight: 700; color: #1e40af; margin-bottom: 0.6rem;">
              Staff Action: Verify Student Identity &amp; Confirm Package Handover
            </div>
            <button 
              class="btn btn-success btn-block" 
              style="font-size: 1.05rem; padding: 0.9rem;"
              onclick="StaffApp.completeHandover('${parcel.id}')"
              ${!isPaid ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}
            >
              <span>🤝 Confirm Handover &amp; Release Package</span>
            </button>
            ${!isPaid ? '<p style="color:#dc2626; font-size:0.75rem; margin-top:0.4rem; font-weight:700;">Cannot release parcel until holding fee (RM 1.00) is paid.</p>' : ''}
          </div>
        `}

      </div>
    `;
  },

  renderNotFoundScreen(query) {
    const container = document.getElementById('staffDisplayArea');
    if (!container) return;

    container.innerHTML = `
      <div class="verification-result-box" style="text-align: center; padding: 3rem 1.5rem;">
        <div style="font-size: 3rem; margin-bottom: 0.5rem;">❌</div>
        <h3 style="font-size: 1.25rem; font-weight: 800; color: #991b1b; margin-bottom: 0.35rem;">Parcel Not Found</h3>
        <p style="font-size: 0.85rem; color: var(--gray-600); max-width: 360px; margin: 0 auto 1.25rem auto;">
          No parcel record exists matching code <code>${query}</code>. Please double-check or register an arriving package.
        </p>
        <button class="btn btn-secondary" onclick="document.getElementById('staffScanInput').focus()">
          <span>Try Another Code</span>
        </button>
      </div>
    `;
  },

  /**
   * Flowchart Step: Staff hands over parcel -> Update status: "Completed" -> End
   */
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

  // Inventory Table
  filterInventory(filterType) {
    this.activeFilter = filterType;
    document.querySelectorAll('.filter-pill-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-filter') === filterType);
    });
    this.renderInventoryTable();
  },

  renderInventoryTable() {
    const tableBody = document.getElementById('staffInventoryTable');
    if (!tableBody) return;

    let parcels = SharedDB.getAll();

    if (this.activeFilter === 'ready') parcels = parcels.filter(p => p.status === 'ready_for_pickup');
    else if (this.activeFilter === 'paid') parcels = parcels.filter(p => p.status === 'paid_ready');
    else if (this.activeFilter === 'completed') parcels = parcels.filter(p => p.status === 'completed');

    if (parcels.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 2rem; color: var(--gray-400);">No parcels match filter "${this.activeFilter}".</td></tr>`;
      return;
    }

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
          <button class="btn btn-secondary" style="padding: 0.3rem 0.65rem; font-size: 0.75rem;" onclick="StaffApp.quickScanFromTable('${p.trackingNo}')">
            ⚡ Load Scanner
          </button>
        </td>
      </tr>
    `).join('');
  },

  quickScanFromTable(trackingNo) {
    const input = document.getElementById('staffScanInput');
    if (input) input.value = trackingNo;
    this.handleScan(trackingNo);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  openAddParcelModal() {
    const modal = document.getElementById('addParcelModal');
    if (modal) modal.classList.add('open');
  },

  closeAddParcelModal() {
    const modal = document.getElementById('addParcelModal');
    if (modal) modal.classList.remove('open');
  },

  submitNewParcel(e) {
    e.preventDefault();
    const trackingNo = document.getElementById('newTracking').value.trim();
    const studentName = document.getElementById('newName').value.trim();
    const studentId = document.getElementById('newMatric').value.trim();
    const phone = document.getElementById('newPhone').value.trim();
    const courier = document.getElementById('newCourier').value;
    const shelf = document.getElementById('newShelf').value.trim();

    if (!trackingNo || !studentName || !studentId || !shelf) {
      showAppToast('Please fill in all required fields.', 'error');
      return;
    }

    const newPkg = {
      id: `PKG-${Date.now().toString().slice(-4)}`,
      trackingNo: trackingNo.toUpperCase(),
      studentId: studentId.toUpperCase(),
      phone: phone || '012-3456789',
      studentName: studentName,
      courier: courier,
      shelfLocation: shelf.toUpperCase(),
      holdingFee: 1.00,
      status: 'ready_for_pickup',
      arrivedAt: 'Today, Just now',
      paidAt: null,
      completedAt: null,
      paymentMethod: null,
      notes: 'New parcel logged by staff'
    };

    SharedDB.addParcel(newPkg);
    this.closeAddParcelModal();
    UniSound.successChime();
    showAppToast(`New parcel ${newPkg.trackingNo} assigned to ${newPkg.shelfLocation}! Ready for pickup.`, 'success');
  },

  resetAllData() {
    if (confirm('Reset shared database back to initial sample parcels?')) {
      SharedDB.reset();
      this.currentScannedParcel = null;
      this.renderStats();
      this.renderInventoryTable();
      showAppToast('Shared database reset to defaults.', 'info');
      location.reload();
    }
  }
};

document.addEventListener('DOMContentLoaded', () => StaffApp.init());

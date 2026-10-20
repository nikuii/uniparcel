/**
 * UniParcel - Campus Mail & Parcel Pickup System
 * Implementation aligned with flowchart specifications
 */

// ============================================================================
// 1. Data Store & Initial Mock Database
// ============================================================================

const INITIAL_PARCELS = [
  {
    id: "PKG-101",
    trackingNo: "SPXMY0829104",
    studentId: "B032110045",
    phone: "012-3456789",
    studentName: "Ahmad bin Zulkifli",
    courier: "Shopee Xpress",
    shelfLocation: "SHELF A3-12",
    holdingFee: 1.00,
    status: "ready_for_pickup", // ready_for_pickup, paid_ready, not_available, completed
    arrivedAt: "Today, 08:30 AM",
    paidAt: null,
    completedAt: null,
    paymentMethod: null,
    notes: "Fragile - Electronics"
  },
  {
    id: "PKG-102",
    trackingNo: "JNT982341201",
    studentId: "B032110088",
    phone: "017-8899123",
    studentName: "Nurul Izzah binti Rosli",
    courier: "J&T Express",
    shelfLocation: "SHELF B2-04",
    holdingFee: 1.00,
    status: "paid_ready", // Already paid, ready for counter pickup
    arrivedAt: "Today, 09:15 AM",
    paidAt: "Today, 09:45 AM",
    completedAt: null,
    paymentMethod: "Touch 'n Go eWallet",
    notes: "Clothing parcel"
  },
  {
    id: "PKG-103",
    trackingNo: "POS883719022",
    studentId: "B032110112",
    phone: "019-2233445",
    studentName: "Chong Wei Lun",
    courier: "Pos Laju",
    shelfLocation: "Not Assigned",
    holdingFee: 1.00,
    status: "not_available", // Parcel not ready for pickup
    arrivedAt: null,
    paidAt: null,
    completedAt: null,
    paymentMethod: null,
    notes: "In transit from Main Distribution Hub (Expected tomorrow)"
  },
  {
    id: "PKG-104",
    trackingNo: "NINJA5540192",
    studentId: "B032110199",
    phone: "013-9988776",
    studentName: "Priya a/p Mohan",
    courier: "Ninja Van",
    shelfLocation: "SHELF C1-09",
    holdingFee: 1.00,
    status: "completed", // Already picked up
    arrivedAt: "Yesterday, 02:10 PM",
    paidAt: "Yesterday, 03:00 PM",
    completedAt: "Yesterday, 04:15 PM",
    paymentMethod: "Maybank2u (FPX)",
    notes: "Books / Documents"
  }
];

class UniParcelDB {
  constructor() {
    this.storageKey = "uniparcel_db_v1";
    this.init();
  }

  init() {
    if (!localStorage.getItem(this.storageKey)) {
      this.reset();
    }
  }

  reset() {
    localStorage.setItem(this.storageKey, JSON.stringify(INITIAL_PARCELS));
  }

  getAll() {
    try {
      return JSON.parse(localStorage.getItem(this.storageKey)) || INITIAL_PARCELS;
    } catch (e) {
      return INITIAL_PARCELS;
    }
  }

  saveAll(data) {
    localStorage.setItem(this.storageKey, JSON.stringify(data));
  }

  findByCredentials(query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return null;
    const all = this.getAll();
    return all.find(p => 
      p.trackingNo.toLowerCase() === q ||
      p.studentId.toLowerCase() === q ||
      p.phone.replace(/[^0-9]/g, '') === q.replace(/[^0-9]/g, '')
    ) || null;
  }

  getById(id) {
    const all = this.getAll();
    return all.find(p => p.id === id) || null;
  }

  updateParcel(id, updates) {
    const all = this.getAll();
    const idx = all.findIndex(p => p.id === id);
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates };
      this.saveAll(all);
      return all[idx];
    }
    return null;
  }
}

const db = new UniParcelDB();

// ============================================================================
// 2. Audio Effects (Web Audio API)
// ============================================================================

class SoundFX {
  static initContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  static playBeep(freq = 880, type = 'sine', duration = 0.15) {
    try {
      this.initContext();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      // Audio autoplay policy fallback
    }
  }

  static playSuccess() {
    this.playBeep(523.25, 'sine', 0.12);
    setTimeout(() => this.playBeep(659.25, 'sine', 0.12), 100);
    setTimeout(() => this.playBeep(783.99, 'triangle', 0.25), 200);
  }

  static playScanSuccess() {
    this.playBeep(1046.50, 'square', 0.08);
    setTimeout(() => this.playBeep(1318.51, 'sine', 0.15), 90);
  }

  static playError() {
    this.playBeep(220, 'sawtooth', 0.25);
    setTimeout(() => this.playBeep(180, 'sawtooth', 0.35), 180);
  }
}

// ============================================================================
// 3. Lightweight Self-Contained QR Code Generator (SVG Vector Rendering)
// ============================================================================

function generateQRCodeSVG(text, size = 180) {
  // A clean standard QR-like visual with encoded bits + locator pattern
  // Ensures offline rendering without external dependencies
  const hash = Array.from(text).reduce((acc, char, i) => acc + char.charCodeAt(0) * (i + 1), 0);
  const matrixSize = 25; // 25x25 grid
  const cellSize = size / matrixSize;

  let rects = '';

  // Draw 3 standard corner position finder patterns
  function drawFinderPattern(startX, startY) {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = (r === 0 || r === 6 || c === 0 || c === 6);
        const isInner = (r >= 2 && r <= 4 && c >= 2 && c <= 4);
        if (isBorder || isInner) {
          rects += `<rect x="${(startX + c) * cellSize}" y="${(startY + r) * cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a" />`;
        }
      }
    }
  }

  drawFinderPattern(0, 0); // Top-left
  drawFinderPattern(matrixSize - 7, 0); // Top-right
  drawFinderPattern(0, matrixSize - 7); // Bottom-left

  // Deterministic pseudo-random payload grid based on text hash
  let state = hash;
  function nextBit() {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return (state & 1) === 1;
  }

  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      // Skip finder zones
      const inTL = r < 8 && c < 8;
      const inTR = r < 8 && c >= matrixSize - 8;
      const inBL = r >= matrixSize - 8 && c < 8;
      if (inTL || inTR || inBL) continue;

      // Timing tracks
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) {
          rects += `<rect x="${c * cellSize}" y="${r * cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a" />`;
        }
        continue;
      }

      if (nextBit()) {
        rects += `<rect x="${c * cellSize}" y="${r * cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a" />`;
      }
    }
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges">
      <rect width="100%" height="100%" fill="#ffffff" />
      ${rects}
    </svg>
  `;
}

// ============================================================================
// 4. Application State & Flowchart Tracker Controller
// ============================================================================

const AppState = {
  activeRole: 'student',       // 'student', 'counter', 'flowchart', 'database'
  currentParcel: null,         // currently active / loaded parcel
  currentFlowStep: 'start',    // key corresponding to flowchart node
  selectedPaymentType: 'fpx',  // 'fpx' or 'ewallet'
  selectedGateway: 'Maybank2u',
  simulatedAlertParcel: null,
  dynamicTicketTimer: null
};

// Flowchart Step definitions matching user image
const FLOWCHART_STEPS = [
  { id: 'start', label: 'Start' },
  { id: 'alert_sent', label: '1. Alert Sent' },
  { id: 'open_website', label: '2. Open Web' },
  { id: 'student_login', label: '3. Credentials Login' },
  { id: 'check_db', label: '4. Check DB' },
  { id: 'decision_ready', label: '5. Ready for Pickup?' },
  { id: 'display_details', label: '6. Details & Fee' },
  { id: 'payment_screen', label: '7. Payment Screen' },
  { id: 'decision_payment', label: '8. Payment Success?' },
  { id: 'payment_failed_loop', label: '↩ Retry Payment' },
  { id: 'generate_qr', label: '9. Dynamic QR Ticket' },
  { id: 'counter_arrive', label: '10. Arrive Pusat Mel' },
  { id: 'counter_scan', label: '11. Scanner Reads QR' },
  { id: 'auto_verify', label: '12. Shelf & Auto Verify' },
  { id: 'handover_parcel', label: '13. Staff Handover' },
  { id: 'status_completed', label: '14. Completed' },
  { id: 'end', label: 'End' }
];

function updateFlowStep(stepId, reason = '') {
  AppState.currentFlowStep = stepId;
  
  // Update step tracker bar
  const container = document.getElementById('flowchartTrackerSteps');
  if (container) {
    const nodes = container.querySelectorAll('.step-node');
    let passedCurrent = false;

    nodes.forEach(node => {
      const nid = node.getAttribute('data-step');
      node.classList.remove('active', 'completed', 'warning', 'danger');

      if (nid === stepId) {
        node.classList.add('active');
        passedCurrent = true;
      } else if (!passedCurrent) {
        node.classList.add('completed');
      }
    });

    // Auto scroll active step into view smoothly
    const activeElem = container.querySelector(`.step-node[data-step="${stepId}"]`);
    if (activeElem) {
      activeElem.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  // Update status badge
  const badge = document.getElementById('currentStepBadge');
  if (badge) {
    const stepObj = FLOWCHART_STEPS.find(s => s.id === stepId);
    badge.innerHTML = `<span class="pulse-dot"></span> Flowchart: ${stepObj ? stepObj.label : stepId}`;
  }

  // Update visual flowchart modal active highlights
  highlightFlowchartModal(stepId);
}

function highlightFlowchartModal(stepId) {
  document.querySelectorAll('.fc-node').forEach(node => {
    node.classList.remove('active-glow', 'loopback-target');
  });

  const target = document.querySelector(`.fc-node[data-fc-id="${stepId}"]`);
  if (target) {
    target.classList.add('active-glow');
  }

  if (stepId === 'payment_failed_loop') {
    const retryTarget = document.querySelector('.fc-node[data-fc-id="display_details"]');
    if (retryTarget) {
      retryTarget.classList.add('loopback-target');
    }
  }
}

// ============================================================================
// 5. Toast Notifications
// ============================================================================

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'error') icon = '❌';

  toast.innerHTML = `<span>${icon}</span> <div>${message}</div>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ============================================================================
// 6. View Switcher & Navigation
// ============================================================================

function switchRole(role) {
  AppState.activeRole = role;

  // Toggle active tab buttons
  document.querySelectorAll('.role-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-role') === role);
  });

  // Toggle view containers
  const studentView = document.getElementById('viewStudentPortal');
  const counterView = document.getElementById('viewCounterStaff');
  const flowchartView = document.getElementById('viewFlowchartDiagram');
  const databaseView = document.getElementById('viewDatabaseManager');

  if (studentView) studentView.style.display = role === 'student' ? 'block' : 'none';
  if (counterView) counterView.style.display = role === 'counter' ? 'block' : 'none';
  if (flowchartView) flowchartView.style.display = role === 'flowchart' ? 'block' : 'none';
  if (databaseView) databaseView.style.display = role === 'database' ? 'block' : 'none';

  if (role === 'database') {
    renderDatabaseTable();
  } else if (role === 'counter') {
    // Sync counter with current parcel if paid
    if (AppState.currentParcel && AppState.currentParcel.status === 'paid_ready') {
      updateFlowStep('counter_arrive');
    }
  } else if (role === 'student') {
    if (!AppState.currentParcel) {
      updateFlowStep('open_website');
    }
  }
}

// ============================================================================
// 7. Student Lookup & Flowchart Logic
// ============================================================================

function handleCredentialSearch(queryOverride = null) {
  const input = document.getElementById('searchInput');
  const query = queryOverride || (input ? input.value : '');

  if (!query.trim()) {
    showToast('Please enter your Student ID, Tracking No., or Phone No.', 'error');
    SoundFX.playError();
    return;
  }

  // Update flowchart state
  updateFlowStep('check_db');

  const searchBtn = document.getElementById('searchBtn');
  if (searchBtn) {
    searchBtn.disabled = true;
    searchBtn.innerHTML = '<span>⏳ Checking Database...</span>';
  }

  // Realistic micro-delay to simulate database check
  setTimeout(() => {
    if (searchBtn) {
      searchBtn.disabled = false;
      searchBtn.innerHTML = '<span>🔍 Check Parcel Status</span>';
    }

    const parcel = db.findByCredentials(query);

    if (!parcel) {
      // Flowchart decision: Parcel not ready/found
      updateFlowStep('decision_ready');
      setTimeout(() => {
        showParcelNotAvailable({
          trackingNo: query.toUpperCase(),
          notes: "No record found matching the credentials provided."
        });
      }, 300);
      return;
    }

    AppState.currentParcel = parcel;

    // Decision: Is parcel ready for pickup?
    updateFlowStep('decision_ready');

    setTimeout(() => {
      if (parcel.status === 'not_available') {
        // Right branch: Display details "Parcel not available" -> End
        showParcelNotAvailable(parcel);
      } else if (parcel.status === 'completed') {
        // Already picked up
        showParcelCompleted(parcel);
      } else if (parcel.status === 'paid_ready') {
        // Already paid, display Dynamic QR Ticket
        showDynamicTicket(parcel);
      } else {
        // YES branch: Ready for pickup, requires RM 1.00 fee
        showParcelDetails(parcel);
      }
    }, 400);
  }, 450);
}

function showParcelDetails(parcel) {
  updateFlowStep('display_details');
  SoundFX.playSuccess();

  const container = document.getElementById('studentResultArea');
  if (!container) return;

  container.innerHTML = `
    <div class="parcel-result-card">
      <div class="parcel-banner banner-ready">
        <div>
          <span style="font-size: 0.75rem; text-transform: uppercase; font-weight: 800; letter-spacing: 0.05em; background: rgba(255,255,255,0.2); padding: 0.2rem 0.5rem; border-radius: 4px;">
            Parcel Ready for Pickup
          </span>
          <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.25rem;">${parcel.trackingNo}</h3>
        </div>
        <div style="text-align: right;">
          <span style="font-size: 0.75rem; opacity: 0.9;">Courier</span>
          <div style="font-weight: 800; font-size: 1rem;">${parcel.courier}</div>
        </div>
      </div>

      <div class="card-body">
        <!-- Flowchart Shelf Location Code requirement -->
        <div class="shelf-location-highlight">
          <div class="shelf-code-label">📍 Assigned Shelf Location Code</div>
          <div class="shelf-code-display">${parcel.shelfLocation}</div>
          <div class="shelf-instruction">Parcel is secured in Pusat Mel Storage Rack ${parcel.shelfLocation.split(' ')[1] || 'A3'}.</div>
        </div>

        <!-- Flowchart Holding Fee RM 1.00 requirement -->
        <div class="fee-highlight-card">
          <div class="fee-info">
            <h4>Holding & Handling Fee</h4>
            <p>FPX Online Banking or Touch 'n Go / eWallet</p>
          </div>
          <div class="fee-amount">RM ${parcel.holdingFee.toFixed(2)}</div>
        </div>

        <table class="detail-table">
          <tr>
            <td>Student Name</td>
            <td>${parcel.studentName}</td>
          </tr>
          <tr>
            <td>Student Matric ID</td>
            <td>${parcel.studentId}</td>
          </tr>
          <tr>
            <td>Phone Number</td>
            <td>${parcel.phone}</td>
          </tr>
          <tr>
            <td>Arrived At Pusat Mel</td>
            <td>${parcel.arrivedAt}</td>
          </tr>
          <tr>
            <td>Storage Location</td>
            <td>Pusat Mel Universiti, Counter 1</td>
          </tr>
        </table>

        <div style="display: flex; gap: 0.75rem;">
          <button class="btn btn-primary btn-block" onclick="openPaymentModal()">
            <span>💳 Proceed to Payment (RM 1.00)</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function showParcelNotAvailable(parcel) {
  updateFlowStep('end');
  SoundFX.playError();

  const container = document.getElementById('studentResultArea');
  if (!container) return;

  container.innerHTML = `
    <div class="parcel-result-card">
      <div class="parcel-banner banner-not-ready">
        <div>
          <span style="font-size: 0.75rem; text-transform: uppercase; font-weight: 800; background: rgba(0,0,0,0.2); padding: 0.2rem 0.5rem; border-radius: 4px;">
            Flowchart Decision: Not Ready
          </span>
          <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.25rem;">Parcel Not Available</h3>
        </div>
        <div style="font-size: 1.8rem;">📦⏳</div>
      </div>

      <div class="card-body" style="text-align: center; padding: 2rem 1.5rem;">
        <div style="font-size: 3rem; margin-bottom: 0.5rem;">⚠️</div>
        <h3 style="font-size: 1.25rem; font-weight: 800; color: #9a3412; margin-bottom: 0.5rem;">
          Parcel Not Ready for Pickup
        </h3>
        <p style="font-size: 0.9rem; color: var(--gray-600); max-width: 440px; margin: 0 auto 1.5rem auto;">
          ${parcel.notes || "This parcel has not arrived at Pusat Mel campus facility yet or is currently undergoing sorting."}
        </p>

        <div style="background: var(--gray-50); border: 1px dashed var(--gray-300); border-radius: 12px; padding: 1rem; max-width: 420px; margin: 0 auto 1.5rem auto; text-align: left;">
          <div style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 0.35rem;">
            <span style="color: var(--gray-500);">Tracking Number:</span>
            <span style="font-weight: 700;">${parcel.trackingNo || 'N/A'}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.8rem;">
            <span style="color: var(--gray-500);">Current Status:</span>
            <span style="font-weight: 700; color: #ea580c;">In Transit to Pusat Mel</span>
          </div>
        </div>

        <div style="display: flex; gap: 0.75rem; justify-content: center;">
          <button class="btn btn-secondary" onclick="simulateDeliveryArrival('${parcel.id}')">
            <span>🚚 Simulate Arrival at Pusat Mel</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function showParcelCompleted(parcel) {
  updateFlowStep('status_completed');
  const container = document.getElementById('studentResultArea');
  if (!container) return;

  container.innerHTML = `
    <div class="parcel-result-card">
      <div class="parcel-banner banner-completed">
        <div>
          <span style="font-size: 0.75rem; text-transform: uppercase; font-weight: 800; background: rgba(255,255,255,0.2); padding: 0.2rem 0.5rem; border-radius: 4px;">
            Order Finished
          </span>
          <h3 style="font-size: 1.25rem; font-weight: 800; margin-top: 0.25rem;">${parcel.trackingNo}</h3>
        </div>
        <div style="font-weight: 800; color: #4ade80;">✓ COMPLETED</div>
      </div>

      <div class="card-body" style="text-align: center; padding: 2rem 1.5rem;">
        <div style="font-size: 3.5rem; margin-bottom: 0.5rem;">🎉</div>
        <h3 style="font-size: 1.3rem; font-weight: 800; color: var(--gray-900);">Parcel Collected Successfully</h3>
        <p style="font-size: 0.85rem; color: var(--gray-500); margin-bottom: 1.5rem;">
          This parcel was verified and handed over by Pusat Mel counter staff.
        </p>

        <table class="detail-table" style="max-width: 440px; margin: 0 auto 1.5rem auto;">
          <tr><td>Recipient</td><td>${parcel.studentName}</td></tr>
          <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
          <tr><td>Shelf Assigned</td><td>${parcel.shelfLocation}</td></tr>
          <tr><td>Payment Reference</td><td>RM 1.00 (${parcel.paymentMethod || 'FPX/eWallet'})</td></tr>
          <tr><td>Collection Time</td><td>${parcel.completedAt || 'Recently'}</td></tr>
        </table>

        <button class="btn btn-secondary" onclick="resetDemo()">
          <span>🔄 Lookup Another Parcel</span>
        </button>
      </div>
    </div>
  `;
}

// ============================================================================
// 8. Payment Gateway Screen & Verification Logic
// ============================================================================

function openPaymentModal() {
  updateFlowStep('payment_screen');
  const modal = document.getElementById('paymentModal');
  if (modal) modal.classList.add('open');
}

function closePaymentModal() {
  const modal = document.getElementById('paymentModal');
  if (modal) modal.classList.remove('open');
}

function selectPaymentMethod(type) {
  AppState.selectedPaymentType = type;
  document.getElementById('fpxTab').classList.toggle('active', type === 'fpx');
  document.getElementById('ewalletTab').classList.toggle('active', type === 'ewallet');

  const fpxGrid = document.getElementById('fpxGateways');
  const ewalletGrid = document.getElementById('ewalletGateways');

  if (fpxGrid) fpxGrid.style.display = type === 'fpx' ? 'grid' : 'none';
  if (ewalletGrid) ewalletGrid.style.display = type === 'ewallet' ? 'grid' : 'none';
}

function selectGateway(name, elem) {
  AppState.selectedGateway = name;
  document.querySelectorAll('.gateway-option').forEach(el => el.classList.remove('selected'));
  if (elem) elem.classList.add('selected');
}

/**
 * Flowchart Decision: Is payment successful?
 * YES -> Update database: "Paid - ready for pickup" -> Dynamic QR Ticket
 * NO -> Green loopback arrow back to Display details / payment retry!
 */
function processPaymentSimulation(isSuccess = true) {
  updateFlowStep('decision_payment');
  const modal = document.getElementById('paymentModal');
  const processBtn = document.getElementById('paySuccessBtn');
  if (processBtn) {
    processBtn.disabled = true;
    processBtn.innerText = 'Connecting to Gateway...';
  }

  setTimeout(() => {
    if (processBtn) {
      processBtn.disabled = false;
      processBtn.innerText = '✅ Simulate Success';
    }

    if (isSuccess) {
      // Flowchart YES branch
      closePaymentModal();
      SoundFX.playSuccess();
      
      const updated = db.updateParcel(AppState.currentParcel.id, {
        status: 'paid_ready',
        paidAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        paymentMethod: `${AppState.selectedGateway} (${AppState.selectedPaymentType.toUpperCase()})`
      });

      AppState.currentParcel = updated;

      showToast(`Payment of RM 1.00 via ${AppState.selectedGateway} Successful! Database updated.`, 'success');

      // Update flowchart step: Dynamic QR Ticket
      updateFlowStep('generate_qr');
      showDynamicTicket(updated);
    } else {
      // Flowchart NO branch with green loopback arrow!
      closePaymentModal();
      SoundFX.playError();
      showToast('Payment Failed or Timed Out. Returning to payment details to retry.', 'error');

      // Flowchart green loop back
      updateFlowStep('payment_failed_loop');

      setTimeout(() => {
        // Return back to Display details as specified by the green arrow
        showParcelDetails(AppState.currentParcel);
        showPaymentRetryAlert();
      }, 700);
    }
  }, 600);
}

function showPaymentRetryAlert() {
  const container = document.getElementById('studentResultArea');
  if (!container) return;

  const retryNotice = document.createElement('div');
  retryNotice.style.background = '#fef2f2';
  retryNotice.style.border = '2px dashed #f87171';
  retryNotice.style.padding = '1rem';
  retryNotice.style.borderRadius = '12px';
  retryNotice.style.marginBottom = '1.25rem';
  retryNotice.style.display = 'flex';
  retryNotice.style.alignItems = 'center';
  retryNotice.style.justifyContent = 'space-between';

  retryNotice.innerHTML = `
    <div style="display: flex; align-items: center; gap: 0.6rem;">
      <span style="font-size: 1.5rem;">⚠️</span>
      <div>
        <h4 style="font-size: 0.9rem; font-weight: 800; color: #991b1b;">Payment Attempt Failed (Flowchart Loopback)</h4>
        <p style="font-size: 0.775rem; color: #b91c1c;">Green arrow followed: Re-opened parcel details. Please try another payment channel.</p>
      </div>
    </div>
    <button class="btn btn-primary" style="padding: 0.4rem 0.8rem; font-size: 0.8rem;" onclick="openPaymentModal()">
      Retry Payment
    </button>
  `;

  const cardBody = container.querySelector('.card-body');
  if (cardBody) {
    cardBody.insertBefore(retryNotice, cardBody.firstChild);
  }
}

// ============================================================================
// 9. Dynamic Pick-Up QR Code Ticket Screen
// ============================================================================

function showDynamicTicket(parcel) {
  const container = document.getElementById('studentResultArea');
  if (!container) return;

  // Generate dynamic QR payload
  const qrPayload = JSON.stringify({
    pkgId: parcel.id,
    tracking: parcel.trackingNo,
    studentId: parcel.studentId,
    shelf: parcel.shelfLocation,
    fee: parcel.holdingFee,
    status: 'PAID'
  });

  const qrSvg = generateQRCodeSVG(qrPayload, 180);

  container.innerHTML = `
    <div class="ticket-container">
      <div class="ticket-header-strip">
        <h3>UniParcel Campus Pick-Up Ticket</h3>
        <p>Pusat Mel Universiti • Digital Pass</p>
      </div>

      <div class="ticket-body">
        <div class="qr-code-box">
          <div class="qr-canvas-container" id="qrContainer">
            ${qrSvg}
          </div>
          <div class="qr-live-badge">
            <span class="pulse-dot"></span> Dynamic QR • Live Verification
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
            <div class="item-label">Payment Status</div>
            <div class="item-val" style="color: var(--success);">PAID (RM 1.00)</div>
          </div>
          <div class="ticket-info-item">
            <div class="item-label">Recipient</div>
            <div class="item-val">${parcel.studentName}</div>
          </div>
          <div class="ticket-info-item">
            <div class="item-label">Matric ID</div>
            <div class="item-val">${parcel.studentId}</div>
          </div>
        </div>

        <div style="background: #f8fafc; border: 1px solid var(--gray-200); border-radius: 8px; padding: 0.75rem 1rem; width: 100%; margin-bottom: 1.25rem; font-size: 0.775rem; color: var(--gray-600); text-align: center;">
          📢 <strong>Next Flowchart Step:</strong> Arrive at Pusat Mel counter and present this screen to the staff counter scanner.
        </div>

        <div style="display: flex; gap: 0.75rem; width: 100%;">
          <button class="btn btn-secondary" style="flex: 1;" onclick="window.print()">
            <span>🖨️ Print Ticket</span>
          </button>
          <button class="btn btn-primary" style="flex: 1.5;" onclick="proceedToCounterFlow('${parcel.id}')">
            <span>🏢 Present at Pusat Mel Counter →</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function proceedToCounterFlow(parcelId) {
  const parcel = db.getById(parcelId);
  if (!parcel) return;
  AppState.currentParcel = parcel;

  // Switch to Pusat Mel Counter Staff view
  switchRole('counter');
  updateFlowStep('counter_arrive');

  // Pre-load the scanned ticket in staff counter terminal for seamless testing
  const scanInput = document.getElementById('counterScanInput');
  if (scanInput) {
    scanInput.value = parcel.trackingNo;
  }

  showToast('Switched to Pusat Mel Counter Terminal. Ready to scan student QR ticket!', 'info');
}

// ============================================================================
// 10. Pusat Mel Staff Counter Scanner Flow
// ============================================================================

function handleCounterScan() {
  const input = document.getElementById('counterScanInput');
  const query = (input ? input.value : '').trim();

  if (!query) {
    showToast('Please scan or enter a QR ticket code / tracking number.', 'error');
    SoundFX.playError();
    return;
  }

  // Flowchart: Counter scanner scans QR code
  updateFlowStep('counter_scan');
  SoundFX.playScanSuccess();

  const scanBtn = document.getElementById('scanTriggerBtn');
  if (scanBtn) {
    scanBtn.disabled = true;
    scanBtn.innerHTML = '<span>⚡ Scanning & Verifying...</span>';
  }

  setTimeout(() => {
    if (scanBtn) {
      scanBtn.disabled = false;
      scanBtn.innerHTML = '<span>📷 Scan Ticket</span>';
    }

    const parcel = db.findByCredentials(query);

    if (!parcel) {
      SoundFX.playError();
      showToast('Scanned code not found in UniParcel database.', 'error');
      return;
    }

    AppState.currentParcel = parcel;

    // Flowchart: Screen shows Shelf location & auto verifies payment
    updateFlowStep('auto_verify');
    SoundFX.playSuccess();
    renderStaffVerificationScreen(parcel);
  }, 500);
}

function renderStaffVerificationScreen(parcel) {
  const displayArea = document.getElementById('counterVerificationArea');
  if (!displayArea) return;

  const isPaid = parcel.status === 'paid_ready' || parcel.status === 'completed';

  displayArea.innerHTML = `
    <div class="verification-result-box" style="animation: fadeIn 0.3s ease;">
      <!-- Auto verify payment stamp -->
      <div class="verified-stamp" style="${isPaid ? '' : 'background: #fef2f2; border-color: #fecaca; color: #dc2626;'}">
        <span style="font-size: 1.25rem;">${isPaid ? '✅' : '❌'}</span>
        <div>
          <div style="font-size: 0.95rem; font-weight: 800;">
            ${isPaid ? 'PAYMENT AUTO-VERIFIED: PAID (RM 1.00)' : 'PAYMENT NOT VERIFIED: UNPAID'}
          </div>
          <div style="font-size: 0.75rem; font-weight: 500; opacity: 0.9;">
            ${isPaid ? `Gateway: ${parcel.paymentMethod || 'FPX/eWallet'} • Authorized` : 'Student must pay holding fee before release.'}
          </div>
        </div>
      </div>

      <!-- Flowchart: Screen shows Shelf location -->
      <div class="shelf-location-highlight" style="background: #eff6ff; border: 2px solid #3b82f6;">
        <div class="shelf-code-label" style="color: #1e40af;">🎯 TARGET SHELF LOCATION</div>
        <div class="shelf-code-display" style="color: #1e3a8a; font-size: 2.75rem;">${parcel.shelfLocation}</div>
        <div class="shelf-instruction">Staff: Retrieve parcel from rack ${parcel.shelfLocation} and verify student identity.</div>
      </div>

      <!-- Student & Parcel summary table -->
      <table class="detail-table">
        <tr><td>Recipient Name</td><td>${parcel.studentName}</td></tr>
        <tr><td>Matric ID</td><td>${parcel.studentId}</td></tr>
        <tr><td>Tracking Number</td><td>${parcel.trackingNo}</td></tr>
        <tr><td>Courier Service</td><td>${parcel.courier}</td></tr>
        <tr><td>Current Status</td><td><span class="status-pill ${isPaid ? 'paid' : 'unpaid'}">${parcel.status.toUpperCase()}</span></td></tr>
      </table>

      <!-- Flowchart: Staff hands over parcel & Update status: "Completed" -->
      ${parcel.status === 'completed' ? `
        <div style="background: #f1f5f9; padding: 1rem; border-radius: 12px; text-align: center; font-weight: 700; color: #475569;">
          ✓ This parcel has already been handed over and completed.
        </div>
      ` : `
        <div class="staff-handover-banner">
          <div style="font-size: 0.85rem; font-weight: 700; color: #1e40af; margin-bottom: 0.5rem;">
            Pusat Mel Staff Action:
          </div>
          <button class="btn btn-success btn-block" style="font-size: 1.05rem;" onclick="completeParcelHandover('${parcel.id}')">
            <span>🤝 Staff Hands Over Parcel → Mark "Completed"</span>
          </button>
        </div>
      `}
    </div>
  `;
}

function completeParcelHandover(parcelId) {
  // Flowchart: Staff hands over parcel -> Update status: "Completed" -> End
  updateFlowStep('handover_parcel');
  SoundFX.playSuccess();

  setTimeout(() => {
    const updated = db.updateParcel(parcelId, {
      status: 'completed',
      completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });

    AppState.currentParcel = updated;
    updateFlowStep('status_completed');

    showToast(`Parcel ${updated.trackingNo} marked as COMPLETED! Flowchart sequence finished.`, 'success');

    setTimeout(() => {
      updateFlowStep('end');
      renderStaffVerificationScreen(updated);
    }, 400);
  }, 400);
}

// ============================================================================
// 11. Automated Phone Alert Simulator
// ============================================================================

function triggerPhoneAlert(parcelId = 'PKG-101') {
  const parcel = db.getById(parcelId);
  if (!parcel) return;

  AppState.simulatedAlertParcel = parcel;
  updateFlowStep('alert_sent');
  SoundFX.playSuccess();

  const widget = document.getElementById('phoneAlertWidget');
  if (!widget) return;

  document.getElementById('alertTracking').innerText = parcel.trackingNo;
  document.getElementById('alertStudent').innerText = parcel.studentName;
  document.getElementById('alertCourier').innerText = parcel.courier;

  widget.classList.add('visible');

  showToast('Simulated SMS / WhatsApp alert pushed to student phone!', 'info');
}

function dismissPhoneAlert() {
  const widget = document.getElementById('phoneAlertWidget');
  if (widget) widget.classList.remove('visible');
}

function openWebsiteFromAlert() {
  dismissPhoneAlert();
  switchRole('student');
  updateFlowStep('open_website');

  if (AppState.simulatedAlertParcel) {
    const input = document.getElementById('searchInput');
    if (input) {
      input.value = AppState.simulatedAlertParcel.trackingNo;
    }
    // Auto-advance to credentials search
    setTimeout(() => {
      handleCredentialSearch(AppState.simulatedAlertParcel.trackingNo);
    }, 300);
  }
}

// Quick fill helper for testing demo presets
function quickFillPreset(type) {
  const input = document.getElementById('searchInput');
  if (!input) return;

  const all = db.getAll();
  let target = null;

  if (type === 'ready') target = all.find(p => p.status === 'ready_for_pickup');
  else if (type === 'transit') target = all.find(p => p.status === 'not_available');
  else if (type === 'paid') target = all.find(p => p.status === 'paid_ready');
  else if (type === 'completed') target = all.find(p => p.status === 'completed');

  if (target) {
    input.value = target.trackingNo;
    updateFlowStep('student_login');
    handleCredentialSearch(target.trackingNo);
  }
}

function simulateDeliveryArrival(parcelId) {
  const updated = db.updateParcel(parcelId, {
    status: 'ready_for_pickup',
    shelfLocation: 'SHELF B3-19',
    arrivedAt: 'Just now'
  });

  AppState.currentParcel = updated;
  showToast(`Parcel ${updated.trackingNo} has arrived at Pusat Mel! Shelf assigned: ${updated.shelfLocation}`, 'success');
  showParcelDetails(updated);
}

// ============================================================================
// 12. Database Inspector Renderer
// ============================================================================

function renderDatabaseTable() {
  const tableBody = document.getElementById('dbTableBody');
  if (!tableBody) return;

  const parcels = db.getAll();
  tableBody.innerHTML = parcels.map(p => `
    <tr>
      <td><strong>${p.trackingNo}</strong></td>
      <td>${p.studentName}<br><small style="color:var(--gray-500);">${p.studentId}</small></td>
      <td>${p.courier}</td>
      <td><span style="font-family: monospace; font-weight:700;">${p.shelfLocation}</span></td>
      <td>RM ${p.holdingFee.toFixed(2)}</td>
      <td>
        <span class="status-pill ${p.status === 'ready_for_pickup' ? 'ready' : p.status === 'paid_ready' ? 'paid' : p.status === 'completed' ? 'completed' : 'transit'}">
          ${p.status.replace(/_/g, ' ').toUpperCase()}
        </span>
      </td>
      <td>
        <button class="btn btn-secondary" style="padding: 0.25rem 0.6rem; font-size: 0.75rem;" onclick="loadParcelInStudentView('${p.id}')">
          View Flow
        </button>
      </td>
    </tr>
  `).join('');
}

function loadParcelInStudentView(id) {
  const parcel = db.getById(id);
  if (!parcel) return;
  switchRole('student');
  const input = document.getElementById('searchInput');
  if (input) input.value = parcel.trackingNo;
  handleCredentialSearch(parcel.trackingNo);
}

function resetDemo() {
  db.reset();
  AppState.currentParcel = null;
  AppState.currentFlowStep = 'start';
  updateFlowStep('start');

  const input = document.getElementById('searchInput');
  if (input) input.value = '';

  const resArea = document.getElementById('studentResultArea');
  if (resArea) {
    resArea.innerHTML = `
      <div style="background: white; border-radius: 18px; border: 1.5px dashed var(--gray-300); padding: 3rem 1.5rem; text-align: center; color: var(--gray-500);">
        <div style="font-size: 2.5rem; margin-bottom: 0.5rem;">📦</div>
        <h3 style="font-size: 1.1rem; font-weight: 700; color: var(--gray-800); margin-bottom: 0.35rem;">Awaiting Student Credentials</h3>
        <p style="font-size: 0.85rem; max-width: 360px; margin: 0 auto;">
          Enter your Student ID, Tracking Number, or Phone Number to check parcel readiness and pick-up instructions.
        </p>
      </div>
    `;
  }

  showToast('Demo database and states reset to initial default.', 'info');
}

// ============================================================================
// 13. Initialization on DOM Load
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  // Render step tracker nodes
  const trackerSteps = document.getElementById('flowchartTrackerSteps');
  if (trackerSteps) {
    trackerSteps.innerHTML = FLOWCHART_STEPS.map((s, idx) => `
      <div class="step-node ${idx === 0 ? 'active' : ''}" data-step="${s.id}" onclick="jumpToFlowStep('${s.id}')">
        <span>${s.label}</span>
      </div>
      ${idx < FLOWCHART_STEPS.length - 1 ? '<span class="step-arrow">›</span>' : ''}
    `).join('');
  }

  // Pre-load default state
  updateFlowStep('open_website');

  // Trigger sound engine warm-up on first user interaction
  document.body.addEventListener('click', () => SoundFX.initContext(), { once: true });
});

function jumpToFlowStep(stepId) {
  updateFlowStep(stepId);
  showToast(`Inspecting Flowchart step: ${stepId}`, 'info');
}

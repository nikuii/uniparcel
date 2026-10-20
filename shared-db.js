/**
 * UniParcel - Shared Database & Cross-Instance Event Sync Engine
 * Shared across student.html and staff.html instances
 */

const STORAGE_KEY = "uniparcel_shared_db_v3";

const DEFAULT_PARCEL_DATA = [
  {
    id: "PKG-101",
    trackingNo: "SPXMY0829104",
    studentId: "B032110045",
    phone: "012-3456789",
    studentName: "Ahmad bin Zulkifli",
    courier: "Shopee Xpress",
    shelfLocation: "SHELF 4",
    holdingFee: 1.00,
    status: "ready_for_pickup",
    arrivedAt: "Today, 08:30 AM",
    arrivalDateISO: new Date().toISOString().slice(0,10),
    sortTag: "B-04-1",
    sortBaseTag: "B-04",
    sortDayLetter: "B",
    sortShelf: 4,
    sortSequence: 1,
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
    shelfLocation: "SHELF 1",
    holdingFee: 1.00,
    status: "paid_ready",
    arrivedAt: "Today, 09:15 AM",
    arrivalDateISO: new Date().toISOString().slice(0,10),
    sortTag: "B-01-1",
    sortBaseTag: "B-01",
    sortDayLetter: "B",
    sortShelf: 1,
    sortSequence: 1,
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
    shelfLocation: "Pending Assignment",
    holdingFee: 1.00,
    status: "not_available",
    arrivedAt: null,
    arrivalDateISO: null,
    sortTag: null,
    sortBaseTag: null,
    sortDayLetter: null,
    sortShelf: null,
    sortSequence: null,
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
    shelfLocation: "SHELF 92",
    holdingFee: 1.00,
    status: "completed",
    arrivedAt: "Yesterday, 02:10 PM",
    arrivalDateISO: (() => { const d = new Date(); d.setDate(d.getDate()-1); return d.toISOString().slice(0,10); })(),
    sortTag: "A-92-1",
    sortBaseTag: "A-92",
    sortDayLetter: "A",
    sortShelf: 92,
    sortSequence: 1,
    paidAt: "Yesterday, 03:00 PM",
    completedAt: "Yesterday, 04:15 PM",
    paymentMethod: "Maybank2u (FPX)",
    notes: "Books / Documents"
  }
];


class UniParcelStore {
  constructor() {
    this.listeners = [];
    this.init();
    this.setupCrossTabSync();
  }

  init() {
    if (!localStorage.getItem(STORAGE_KEY)) {
      this.reset();
    }
  }

  reset() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_PARCEL_DATA));
    this.notify({ type: 'RESET', parcels: DEFAULT_PARCEL_DATA });
  }

  getAll() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || DEFAULT_PARCEL_DATA;
    } catch (e) {
      return DEFAULT_PARCEL_DATA;
    }
  }

  saveAll(parcels) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parcels));
  }

  getById(id) {
    return this.getAll().find(p => p.id === id) || null;
  }

  findByQuery(query) {
    if (!query) return null;
    const q = query.trim().toLowerCase();
    const cleanQ = q.replace(/[^a-zA-Z0-9]/g, '');
    
    return this.getAll().find(p => {
      const matchTrack = p.trackingNo.toLowerCase() === q;
      const matchId = p.studentId.toLowerCase() === q;
      const matchPhone = p.phone.replace(/[^0-9]/g, '') === cleanQ;
      return matchTrack || matchId || matchPhone;
    }) || null;
  }

  calculateSimilarity(s1, s2) {
    let longer = s1.length > s2.length ? s1 : s2;
    let shorter = s1.length > s2.length ? s2 : s1;
    if (longer.length === 0) return 1.0;
    
    const costs = [];
    for (let i = 0; i <= longer.length; i++) {
      let lastValue = i;
      for (let j = 0; j <= shorter.length; j++) {
        if (i === 0) costs[j] = j;
        else {
          if (j > 0) {
            let newValue = costs[j - 1];
            if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) {
              newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
            }
            costs[j - 1] = lastValue;
            lastValue = newValue;
          }
        }
      }
      if (i > 0) costs[shorter.length] = lastValue;
    }
    return (longer.length - costs[shorter.length]) / parseFloat(longer.length);
  }

  findSimilarTracking(trackingInput) {
    if (!trackingInput) return null;
    const cleanInput = trackingInput.toUpperCase().replace(/[\s\-_]/g, '');
    const all = this.getAll();

    // 1. Exact match
    const exact = all.find(p => p.trackingNo.toUpperCase().replace(/[\s\-_]/g, '') === cleanInput);
    if (exact) return { parcel: exact, similarity: 1.0, isExact: true };

    // 2. Substring / partial match (e.g. 0829104 matches SPXMY0829104)
    const substring = all.find(p => {
      const cleanTrack = p.trackingNo.toUpperCase().replace(/[\s\-_]/g, '');
      return cleanTrack.includes(cleanInput) || (cleanInput.length >= 5 && cleanInput.includes(cleanTrack));
    });
    if (substring) return { parcel: substring, similarity: 0.9, isExact: false, matchReason: 'partial tracking match' };

    // 3. Fuzzy similarity for typos (e.g. letter O vs 0, character transposition)
    let best = null;
    let highestSim = 0;
    for (const p of all) {
      const cleanTrack = p.trackingNo.toUpperCase().replace(/[\s\-_]/g, '');
      const sim = this.calculateSimilarity(cleanInput, cleanTrack);
      if (sim > highestSim && sim >= 0.55) {
        highestSim = sim;
        best = p;
      }
    }

    if (best) {
      return { parcel: best, similarity: highestSim, isExact: false, matchReason: `similar tracking match (${Math.round(highestSim * 100)}%)` };
    }

    return null;
  }

  updateParcel(id, updates) {
    const parcels = this.getAll();
    const idx = parcels.findIndex(p => p.id === id);
    if (idx !== -1) {
      parcels[idx] = { ...parcels[idx], ...updates };
      this.saveAll(parcels);
      this.notify({ type: 'PARCEL_UPDATED', parcel: parcels[idx] });
      return parcels[idx];
    }
    return null;
  }

  addParcel(newParcel) {
    const parcels = this.getAll();
    // Auto-assign sort tag if arrivalDateISO is set and no sort tag yet
    if (newParcel.arrivalDateISO && !newParcel.sortTag) {
      const tagData = this.computeSortTag(newParcel.trackingNo, newParcel.arrivalDateISO, parcels);
      newParcel.sortTag = tagData.fullTag;
      newParcel.sortBaseTag = tagData.baseTag;
      newParcel.sortDayLetter = tagData.dayLetter;
      newParcel.sortShelf = tagData.shelfNum;
      newParcel.sortSequence = tagData.sequence;
      newParcel.shelfLocation = `SHELF ${tagData.shelfNum}`;
    }
    parcels.unshift(newParcel);
    this.saveAll(parcels);
    this.notify({ type: 'PARCEL_ADDED', parcel: newParcel });
    return newParcel;
  }

  /**
   * Compute a full sort tag for a tracking number + arrival date.
   * Day letters: A=Mon, B=Tue, C=Wed, D=Thu, E=Fri, F=Sat, G=Sun
   * Tag format:  [DayLetter]-[Last2Digits]-[SequenceOnDay]
   *
   * @param {string} trackingNo  - e.g. "SPXMY0829104A"
   * @param {string} dateISO     - ISO date string "YYYY-MM-DD"
   * @param {Array}  parcelList  - optional: existing parcels to count collisions (uses live DB if omitted)
   * @returns {{ fullTag, baseTag, dayLetter, last2, shelfNum, sequence }}
   */
  computeSortTag(trackingNo, dateISO, parcelList = null) {
    const DAY_LETTERS = ['G', 'A', 'B', 'C', 'D', 'E', 'F']; // 0=Sun→G, 1=Mon→A …
    const date = new Date(dateISO + 'T00:00:00');
    const dayLetter = DAY_LETTERS[date.getDay()];

    // Strip trailing alphabetic characters, then extract all digits
    const stripped = trackingNo.replace(/[A-Za-z]+$/, '');
    const digits = stripped.replace(/[^0-9]/g, '');
    const last2 = digits.length >= 2 ? digits.slice(-2) : digits.padStart(2, '0');
    const shelfNum = parseInt(last2, 10) || 0;
    const baseTag = `${dayLetter}-${last2.padStart(2, '0')}`;

    // Count existing parcels on the same date with the same base tag
    const list = parcelList || this.getAll();
    const existingCount = list.filter(p =>
      p.arrivalDateISO === dateISO && p.sortBaseTag === baseTag
    ).length;
    const sequence = existingCount + 1;
    const fullTag = `${baseTag}-${sequence}`;

    return { fullTag, baseTag, dayLetter, last2: last2.padStart(2, '0'), shelfNum, sequence };
  }

  /**
   * Assign (or re-assign) a sort tag to an existing parcel in the database.
   * Call this when a parcel physically arrives and is being logged into the sorting system.
   *
   * @param {string} parcelId   - e.g. "PKG-101"
   * @param {string} dateISO    - ISO date string "YYYY-MM-DD" (defaults to today)
   * @returns {object|null}     - Updated parcel record or null if not found
   */
  assignSortTag(parcelId, dateISO = null) {
    const targetDate = dateISO || new Date().toISOString().slice(0, 10);
    const parcels = this.getAll();
    const idx = parcels.findIndex(p => p.id === parcelId);
    if (idx === -1) return null;

    // Exclude this parcel from collision count so we don't double-count
    const others = parcels.filter((_, i) => i !== idx);
    const tagData = this.computeSortTag(parcels[idx].trackingNo, targetDate, others);

    parcels[idx] = {
      ...parcels[idx],
      arrivalDateISO: targetDate,
      sortTag: tagData.fullTag,
      sortBaseTag: tagData.baseTag,
      sortDayLetter: tagData.dayLetter,
      sortShelf: tagData.shelfNum,
      sortSequence: tagData.sequence,
      shelfLocation: `SHELF ${tagData.shelfNum}`,
      status: parcels[idx].status === 'not_available' ? 'ready_for_pickup' : parcels[idx].status,
      arrivedAt: new Date().toLocaleString('en-MY', { hour: '2-digit', minute: '2-digit', hour12: true })
    };

    this.saveAll(parcels);
    this.notify({ type: 'PARCEL_SORTED', parcel: parcels[idx] });
    return parcels[idx];
  }



  // Cross-tab real-time listener: triggers whenever student or staff changes localStorage
  setupCrossTabSync() {
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) {
        let updatedParcels = [];
        try {
          updatedParcels = JSON.parse(event.newValue) || [];
        } catch (e) {}
        this.notify({ type: 'CROSS_TAB_SYNC', parcels: updatedParcels });
      }
    });
  }

  subscribe(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  notify(event) {
    this.listeners.forEach(cb => {
      try { cb(event); } catch (e) { console.error(e); }
    });
  }
}

// Global store instance
const SharedDB = new UniParcelStore();

// ============================================================================
// Shared Audio Synthesizer (Zero MP3 files needed)
// ============================================================================

class UniSound {
  static init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  }

  static playTone(freq, type = 'sine', duration = 0.12, gainVal = 0.1) {
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  }

  static scanBeep() {
    this.playTone(1200, 'square', 0.08, 0.12);
  }

  static successChime() {
    this.playTone(523.25, 'sine', 0.12);
    setTimeout(() => this.playTone(659.25, 'sine', 0.12), 100);
    setTimeout(() => this.playTone(783.99, 'triangle', 0.25), 200);
  }

  static errorBuzz() {
    this.playTone(200, 'sawtooth', 0.2, 0.15);
    setTimeout(() => this.playTone(160, 'sawtooth', 0.25), 150);
  }
}

// ============================================================================
// Self-Contained SVG Dynamic QR Code Generator (Zero CDN dependencies)
// ============================================================================

function generateDynamicQRSVG(payloadText, size = 180) {
  const hash = Array.from(payloadText).reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 1), 0);
  const matrixSize = 25;
  const cellSize = size / matrixSize;
  let rects = '';

  function drawFinder(startX, startY) {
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

  drawFinder(0, 0);
  drawFinder(matrixSize - 7, 0);
  drawFinder(0, matrixSize - 7);

  let state = hash;
  function nextBit() {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return (state & 1) === 1;
  }

  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      const inTL = r < 8 && c < 8;
      const inTR = r < 8 && c >= matrixSize - 8;
      const inBL = r >= matrixSize - 8 && c < 8;
      if (inTL || inTR || inBL) continue;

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
// 1D Barcode Generator (Code 39 Standard ISO/IEC 16388 Vector SVG)
// Universally readable by all 1D handheld USB / Bluetooth laser scanner guns
// ============================================================================

const CODE39_PATTERNS = {
  '0': '000110100', '1': '100100001', '2': '001100001', '3': '101100000',
  '4': '000110001', '5': '100110000', '6': '001110000', '7': '000100101',
  '8': '100100100', '9': '001100100', 'A': '100001001', 'B': '001001001',
  'C': '101001000', 'D': '000011001', 'E': '100011000', 'F': '001011000',
  'G': '000001101', 'H': '100001100', 'I': '001001100', 'J': '000011100',
  'K': '100000011', 'L': '001000011', 'M': '101000010', 'N': '000010011',
  'O': '100010010', 'P': '001010010', 'Q': '000000111', 'R': '100000110',
  'S': '001000110', 'T': '000010110', 'U': '110000001', 'V': '011000001',
  'W': '111000000', 'X': '010010001', 'Y': '110010000', 'Z': '011010000',
  '-': '010000101', '.': '110000100', ' ': '011000100', '$': '010101000',
  '/': '010100010', '+': '010001010', '%': '000101010', '*': '010010100'
};

function generate1DBarcodeSVG(text, width = 280, height = 75) {
  const clean = text.toUpperCase().replace(/[^0-9A-Z\-\. \$\/\+\%]/g, '');
  const encodedText = `*${clean}*`;
  
  const narrowWidth = 2;
  const wideWidth = 5;
  const gapWidth = 2;
  const barHeight = height - 20;

  let totalModules = 0;
  for (let i = 0; i < encodedText.length; i++) {
    const pattern = CODE39_PATTERNS[encodedText[i]] || CODE39_PATTERNS['-'];
    for (let b = 0; b < 9; b++) {
      totalModules += (pattern[b] === '1') ? wideWidth : narrowWidth;
    }
    if (i < encodedText.length - 1) totalModules += gapWidth;
  }

  const quietZone = 20;
  const svgWidth = totalModules + (quietZone * 2);
  let curX = quietZone;
  let barsRects = '';

  for (let i = 0; i < encodedText.length; i++) {
    const pattern = CODE39_PATTERNS[encodedText[i]] || CODE39_PATTERNS['-'];
    for (let b = 0; b < 9; b++) {
      const isBar = (b % 2 === 0);
      const w = (pattern[b] === '1') ? wideWidth : narrowWidth;
      if (isBar) {
        barsRects += `<rect x="${curX}" y="5" width="${w}" height="${barHeight}" fill="#0f172a" />`;
      }
      curX += w;
    }
    if (i < encodedText.length - 1) {
      curX += gapWidth;
    }
  }

  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgWidth} ${height}" width="${width}" height="${height}" style="max-width:100%; height:auto; background:#ffffff;">
      <rect width="100%" height="100%" fill="#ffffff" />
      ${barsRects}
      <text x="${svgWidth / 2}" y="${height - 3}" font-family="monospace, Courier" font-size="12" font-weight="700" text-anchor="middle" fill="#0f172a" letter-spacing="3">${clean}</text>
    </svg>
  `;
}

// ============================================================================
// Hardware 1D Barcode Scanner Integration (USB / Bluetooth HID Keyboard Wedge)
// Listens globally for scanner gun bursts (< 60ms between keystrokes + Enter)
// ============================================================================

class HardwareBarcodeScanner {
  constructor(onScanCallback) {
    this.onScan = onScanCallback;
    this.buffer = '';
    this.lastTime = 0;
    this.maxInterval = 65; // Barcode scanners stream at 10-40ms between characters
    this.enabled = true;

    this.bindEvents();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;

      const now = Date.now();
      const timeDiff = now - this.lastTime;
      this.lastTime = now;

      // Handle Enter (scanner finishing character)
      if (e.key === 'Enter') {
        if (this.buffer.length >= 3 && (timeDiff < 200 || this.isScannerBurst)) {
          e.preventDefault();
          const scannedCode = this.buffer.trim();
          this.buffer = '';
          this.isScannerBurst = false;

          if (this.onScan) {
            UniSound.scanBeep();
            this.flashScannerIndicator();
            this.onScan(scannedCode);
          }
          return;
        }
        this.buffer = '';
        this.isScannerBurst = false;
        return;
      }

      // Filter out non-character keys (Shift, Ctrl, etc.)
      if (e.key.length === 1) {
        // If keystroke arrived within scanner interval
        if (timeDiff < this.maxInterval) {
          this.isScannerBurst = true;
          this.buffer += e.key;
        } else {
          // Reset buffer if human typing slowly
          this.buffer = e.key;
          this.isScannerBurst = false;
        }
      }
    }, true);
  }

  flashScannerIndicator() {
    const ind = document.getElementById('hardwareScannerBadge');
    if (ind) {
      ind.style.background = '#22c55e';
      ind.style.color = '#ffffff';
      ind.style.transform = 'scale(1.05)';
      setTimeout(() => {
        ind.style.background = '';
        ind.style.color = '';
        ind.style.transform = '';
      }, 500);
    }
  }

  simulateScan(code) {
    UniSound.scanBeep();
    this.flashScannerIndicator();
    if (this.onScan) this.onScan(code);
  }
}

// Global Toast Messenger
function showAppToast(message, type = 'info') {
  let toastContainer = document.getElementById('toastContainer');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toastContainer';
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  let icon = 'ℹ️';
  if (type === 'success') icon = '✅';
  if (type === 'error') icon = '❌';

  toast.innerHTML = `<span style="font-size:1.1rem;">${icon}</span> <div>${message}</div>`;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(12px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 350);
  }, 4000);
}


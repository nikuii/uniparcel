// ============================================================================
// phpMyAdmin / MySQL Hosting Migration Pathway (First Row Configuration)
// 1. Import `database.sql` into phpMyAdmin
// 2. Update MySQL host/dbname/user/pass inside `db.php`
// 3. Change `mode` below from 'localStorage' to 'phpmyadmin'
// ============================================================================
const DB_CONFIG = {
  mode: 'localStorage',           // 'localStorage' (local) | 'phpmyadmin' (live hosting via db.php)
  dbConnectorPath: 'db.php',      // PHP MySQL/phpMyAdmin connection file
  apiEndpoint: 'api/parcels.php'  // REST API endpoint powered by db.php
};

/**
 * UniParcel — Shared Database & Cross-Instance Event Sync Engine
 * Shared across student.html and staff.html instances
 */

const STORAGE_KEY = "uniparcel_shared_db_v3";

const DEFAULT_PARCEL_DATA = [
  {
    id: "101",
    trackingNo: "SPXMY0829104",
    studentId: "2026110045",
    phone: "012-3456789",
    studentName: "Ahmad bin Zulkifli",
    courier: "Shopee Xpress",
    shelfLocation: "SHELF 4",
    holdingFee: 1.00,
    status: "ready_for_pickup",
    arrivedAt: "Today, 08:30 AM",
    arrivalDateISO: new Date().toISOString().slice(0,10),
    sortTag: "B-04-1", sortBaseTag: "B-04", sortDayLetter: "B", sortShelf: 4, sortSequence: 1,
    paidAt: null, completedAt: null, paymentMethod: null,
    notes: "Fragile - Electronics"
  },
  {
    id: "102",
    trackingNo: "JNT982341201",
    studentId: "2026110088",
    phone: "017-8899123",
    studentName: "Nurul Izzah binti Rosli",
    courier: "J&T Express",
    shelfLocation: "SHELF 1",
    holdingFee: 1.00,
    status: "paid_ready",
    arrivedAt: "Today, 09:15 AM",
    arrivalDateISO: new Date().toISOString().slice(0,10),
    sortTag: "B-01-1", sortBaseTag: "B-01", sortDayLetter: "B", sortShelf: 1, sortSequence: 1,
    paidAt: "Today, 09:45 AM", completedAt: null,
    paymentMethod: "Touch 'n Go eWallet",
    notes: "Clothing parcel"
  },
  {
    id: "103",
    trackingNo: "POS883719022",
    studentId: "2026110112",
    phone: "019-2233445",
    studentName: "Chong Wei Lun",
    courier: "Pos Laju",
    shelfLocation: "Pending Assignment",
    holdingFee: 1.00,
    status: "not_available",
    arrivedAt: null, arrivalDateISO: null,
    sortTag: null, sortBaseTag: null, sortDayLetter: null, sortShelf: null, sortSequence: null,
    paidAt: null, completedAt: null, paymentMethod: null,
    notes: "In transit from Main Distribution Hub (Expected tomorrow)"
  },
  {
    id: "104",
    trackingNo: "NINJA5540192",
    studentId: "2026110199",
    phone: "013-9988776",
    studentName: "Priya a/p Mohan",
    courier: "Ninja Van",
    shelfLocation: "SHELF 92",
    holdingFee: 1.00,
    status: "completed",
    arrivedAt: "Yesterday, 02:10 PM",
    arrivalDateISO: (() => { const d = new Date(); d.setDate(d.getDate()-1); return d.toISOString().slice(0,10); })(),
    sortTag: "A-92-1", sortBaseTag: "A-92", sortDayLetter: "A", sortShelf: 92, sortSequence: 1,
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
    if (DB_CONFIG.mode === 'phpmyadmin') {
      this.syncFromServer();
    }
  }

  async syncFromServer() {
    try {
      const res = await fetch(DB_CONFIG.apiEndpoint);
      const data = await res.json();
      if (data.success && Array.isArray(data.parcels)) {
        this.saveAll(data.parcels);
        this.notify({ type: 'CROSS_TAB_SYNC', parcels: data.parcels });
      }
    } catch (e) {
      console.warn('phpMyAdmin API sync fallback to local cache:', e);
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

  // ── Fuzzy / similar tracking search ────────────────────────────────────
  calculateSimilarity(s1, s2) {
    let longer = s1.length > s2.length ? s1 : s2;
    let shorter = s1.length > s2.length ? s2 : s1;
    if (longer.length === 0) return 1.0;
    const costs = [];
    for (let i = 0; i <= longer.length; i++) {
      let lastValue = i;
      for (let j = 0; j <= shorter.length; j++) {
        if (i === 0) costs[j] = j;
        else if (j > 0) {
          let newValue = costs[j - 1];
          if (longer.charAt(i-1) !== shorter.charAt(j-1))
            newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
          costs[j-1] = lastValue;
          lastValue = newValue;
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
    const exact = all.find(p => p.trackingNo.toUpperCase().replace(/[\s\-_]/g,'') === cleanInput);
    if (exact) return { parcel: exact, similarity: 1.0, isExact: true };

    // 2. Substring / partial match
    const substring = all.find(p => {
      const t = p.trackingNo.toUpperCase().replace(/[\s\-_]/g,'');
      return t.includes(cleanInput) || (cleanInput.length >= 5 && cleanInput.includes(t));
    });
    if (substring) return { parcel: substring, similarity: 0.9, isExact: false, matchReason: 'partial tracking match' };

    // 3. Fuzzy similarity (typos, O vs 0, etc.)
    let best = null, highestSim = 0;
    for (const p of all) {
      const t = p.trackingNo.toUpperCase().replace(/[\s\-_]/g,'');
      const sim = this.calculateSimilarity(cleanInput, t);
      if (sim > highestSim && sim >= 0.55) { highestSim = sim; best = p; }
    }
    if (best) return { parcel: best, similarity: highestSim, isExact: false, matchReason: `similar match (${Math.round(highestSim*100)}%)` };

    return null;
  }

  updateParcel(id, updates) {
    const parcels = this.getAll();
    const idx = parcels.findIndex(p => p.id === id);
    if (idx !== -1) {
      parcels[idx] = { ...parcels[idx], ...updates };
      this.saveAll(parcels);
      this.notify({ type: 'PARCEL_UPDATED', parcel: parcels[idx] });
      if (DB_CONFIG.mode === 'phpmyadmin') {
        fetch(DB_CONFIG.apiEndpoint, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, ...updates })
        }).catch(err => console.warn('phpMyAdmin update error:', err));
      }
      return parcels[idx];
    }
    return null;
  }

  addParcel(newParcel) {
    const parcels = this.getAll();
    if (newParcel.arrivalDateISO && !newParcel.sortTag) {
      const tagData = this.computeSortTag(newParcel.trackingNo, newParcel.arrivalDateISO, parcels);
      Object.assign(newParcel, {
        sortTag: tagData.fullTag, sortBaseTag: tagData.baseTag,
        sortDayLetter: tagData.dayLetter, sortShelf: tagData.shelfNum,
        sortSequence: tagData.sequence,
        shelfLocation: `SHELF ${tagData.shelfNum}`
      });
    }
    parcels.unshift(newParcel);
    this.saveAll(parcels);
    this.notify({ type: 'PARCEL_ADDED', parcel: newParcel });
    if (DB_CONFIG.mode === 'phpmyadmin') {
      fetch(DB_CONFIG.apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newParcel)
      }).catch(err => console.warn('phpMyAdmin insert error:', err));
    }
    return newParcel;
  }

  // ── Sort tag computation ────────────────────────────────────────────────
  // Day letters: A=Mon B=Tue C=Wed D=Thu E=Fri F=Sat G=Sun
  // Full tag format: [DayLetter]-[Last2NumericDigits]-[DailySequence]
  computeSortTag(trackingNo, dateISO, parcelList = null) {
    const DAY_LETTERS = ['G','A','B','C','D','E','F'];
    const date = new Date(dateISO + 'T00:00:00');
    const dayLetter = DAY_LETTERS[date.getDay()];
    const stripped = trackingNo.replace(/[A-Za-z]+$/, '');
    const digits   = stripped.replace(/[^0-9]/g, '');
    const last2    = digits.length >= 2 ? digits.slice(-2) : digits.padStart(2,'0');
    const shelfNum = parseInt(last2, 10) || 0;
    const baseTag  = `${dayLetter}-${last2.padStart(2,'0')}`;
    const list     = parcelList || this.getAll();
    const existingCount = list.filter(p => p.arrivalDateISO === dateISO && p.sortBaseTag === baseTag).length;
    const sequence = existingCount + 1;
    return { fullTag: `${baseTag}-${sequence}`, baseTag, dayLetter, last2: last2.padStart(2,'0'), shelfNum, sequence };
  }

  assignSortTag(parcelId, dateISO = null) {
    const targetDate = dateISO || new Date().toISOString().slice(0,10);
    const parcels = this.getAll();
    const idx = parcels.findIndex(p => p.id === parcelId);
    if (idx === -1) return null;
    const others  = parcels.filter((_,i) => i !== idx);
    const tagData = this.computeSortTag(parcels[idx].trackingNo, targetDate, others);
    const timeStr = new Date().toLocaleTimeString('en-MY',{hour:'2-digit',minute:'2-digit',hour12:true});
    parcels[idx] = {
      ...parcels[idx],
      arrivalDateISO: targetDate,
      sortTag: tagData.fullTag, sortBaseTag: tagData.baseTag,
      sortDayLetter: tagData.dayLetter, sortShelf: tagData.shelfNum, sortSequence: tagData.sequence,
      shelfLocation: `SHELF ${tagData.shelfNum}`,
      status: parcels[idx].status === 'not_available' ? 'ready_for_pickup' : parcels[idx].status,
      arrivedAt: timeStr
    };
    this.saveAll(parcels);
    this.notify({ type: 'PARCEL_SORTED', parcel: parcels[idx] });
    return parcels[idx];
  }

  setupCrossTabSync() {
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) {
        let updatedParcels = [];
        try { updatedParcels = JSON.parse(event.newValue) || []; } catch(e) {}
        this.notify({ type: 'CROSS_TAB_SYNC', parcels: updatedParcels });
      }
    });
  }

  subscribe(callback) {
    this.listeners.push(callback);
    return () => { this.listeners = this.listeners.filter(cb => cb !== callback); };
  }

  notify(event) {
    this.listeners.forEach(cb => { try { cb(event); } catch(e) { console.error(e); } });
  }
}

const SharedDB = new UniParcelStore();

// ============================================================================
// Shared Audio Synthesizer
// ============================================================================
class UniSound {
  static init() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
  }
  static playTone(freq, type='sine', duration=0.12, gainVal=0.1) {
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain); gain.connect(this.ctx.destination);
      osc.start(); osc.stop(this.ctx.currentTime + duration);
    } catch(e) {}
  }
  static scanBeep()      { this.playTone(1200,'square',0.08,0.12); }
  static successChime()  {
    this.playTone(523.25,'sine',0.12);
    setTimeout(()=>this.playTone(659.25,'sine',0.12),100);
    setTimeout(()=>this.playTone(783.99,'triangle',0.25),200);
  }
  static errorBuzz()     {
    this.playTone(200,'sawtooth',0.2,0.15);
    setTimeout(()=>this.playTone(160,'sawtooth',0.25),150);
  }
}

// ============================================================================
// QR Code Generator (visual simulation)
// ============================================================================
function generateDynamicQRSVG(payloadText, size=180) {
  const hash = Array.from(payloadText).reduce((acc,ch,i) => acc + ch.charCodeAt(0)*(i+1), 0);
  const matrixSize=25; const cellSize=size/matrixSize;
  let rects='';
  function drawFinder(sx,sy) {
    for(let r=0;r<7;r++) for(let c=0;c<7;c++) {
      if((r===0||r===6||c===0||c===6)||(r>=2&&r<=4&&c>=2&&c<=4))
        rects+=`<rect x="${(sx+c)*cellSize}" y="${(sy+r)*cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a"/>`;
    }
  }
  drawFinder(0,0); drawFinder(matrixSize-7,0); drawFinder(0,matrixSize-7);
  let state=hash;
  function nextBit(){state=(state*1664525+1013904223)%4294967296;return(state&1)===1;}
  for(let r=0;r<matrixSize;r++) for(let c=0;c<matrixSize;c++) {
    if((r<8&&c<8)||(r<8&&c>=matrixSize-8)||(r>=matrixSize-8&&c<8)) continue;
    if(r===6||c===6){if((r+c)%2===0) rects+=`<rect x="${c*cellSize}" y="${r*cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a"/>`;continue;}
    if(nextBit()) rects+=`<rect x="${c*cellSize}" y="${r*cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/>${rects}</svg>`;
}

// ============================================================================
// 1D Barcode Generator — Code 39 SVG
// ============================================================================
const CODE39_PATTERNS = {
  '0':'000110100','1':'100100001','2':'001100001','3':'101100000','4':'000110001',
  '5':'100110000','6':'001110000','7':'000100101','8':'100100100','9':'001100100',
  'A':'100001001','B':'001001001','C':'101001000','D':'000011001','E':'100011000',
  'F':'001011000','G':'000001101','H':'100001100','I':'001001100','J':'000011100',
  'K':'100000011','L':'001000011','M':'101000010','N':'000010011','O':'100010010',
  'P':'001010010','Q':'000000111','R':'100000110','S':'001000110','T':'000010110',
  'U':'110000001','V':'011000001','W':'111000000','X':'010010001','Y':'110010000',
  'Z':'011010000','-':'010000101','.':'110000100',' ':'011000100','$':'010101000',
  '/':'010100010','+':'010001010','%':'000101010','*':'010010100'
};

function generate1DBarcodeSVG(text, width=280, height=75) {
  const clean = text.toUpperCase().replace(/[^0-9A-Z\-\. \$\/\+\%]/g,'');
  const enc   = `*${clean}*`;
  const nW=2, wW=5, gW=2, barH=height-20;
  let totalMods=0;
  for(let i=0;i<enc.length;i++){
    const pat=CODE39_PATTERNS[enc[i]]||CODE39_PATTERNS['-'];
    for(let b=0;b<9;b++) totalMods+=(pat[b]==='1')?wW:nW;
    if(i<enc.length-1) totalMods+=gW;
  }
  const qz=20, svgW=totalMods+(qz*2);
  let curX=qz, barsRects='';
  for(let i=0;i<enc.length;i++){
    const pat=CODE39_PATTERNS[enc[i]]||CODE39_PATTERNS['-'];
    for(let b=0;b<9;b++){
      const w=(pat[b]==='1')?wW:nW;
      if(b%2===0) barsRects+=`<rect x="${curX}" y="5" width="${w}" height="${barH}" fill="#0f172a"/>`;
      curX+=w;
    }
    if(i<enc.length-1) curX+=gW;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${height}" width="${width}" height="${height}" style="max-width:100%;height:auto;background:#fff;"><rect width="100%" height="100%" fill="#fff"/>${barsRects}<text x="${svgW/2}" y="${height-3}" font-family="monospace" font-size="12" font-weight="700" text-anchor="middle" fill="#0f172a" letter-spacing="3">${clean}</text></svg>`;
}

// ============================================================================
// Hardware 1D Barcode Scanner (USB/Bluetooth HID keyboard wedge)
// ============================================================================
class HardwareBarcodeScanner {
  constructor(onScanCallback) {
    this.onScan=onScanCallback; this.buffer=''; this.lastTime=0;
    this.maxInterval=65; this.enabled=true; this.bindEvents();
  }
  bindEvents() {
    window.addEventListener('keydown',(e)=>{
      if(!this.enabled) return;
      const now=Date.now(), diff=now-this.lastTime; this.lastTime=now;
      if(e.key==='Enter'){
        if(this.buffer.length>=3&&(diff<200||this.isScannerBurst)){
          e.preventDefault();
          const code=this.buffer.trim(); this.buffer=''; this.isScannerBurst=false;
          if(this.onScan){UniSound.scanBeep();this.flashScannerIndicator();this.onScan(code);}
          return;
        }
        this.buffer=''; this.isScannerBurst=false; return;
      }
      if(e.key.length===1){
        if(diff<this.maxInterval){this.isScannerBurst=true;this.buffer+=e.key;}
        else{this.buffer=e.key;this.isScannerBurst=false;}
      }
    },true);
  }
  flashScannerIndicator(){
    const ind=document.getElementById('hardwareScannerBadge');
    if(ind){ind.style.background='#22c55e';ind.style.color='#fff';ind.style.transform='scale(1.05)';
      setTimeout(()=>{ind.style.background='';ind.style.color='';ind.style.transform='';},500);}
  }
  simulateScan(code){UniSound.scanBeep();this.flashScannerIndicator();if(this.onScan)this.onScan(code);}
}

// ============================================================================
// Global Toast Messenger
// ============================================================================
function showAppToast(message, type='info') {
  let container=document.getElementById('toastContainer');
  if(!container){
    container=document.createElement('div'); container.id='toastContainer';
    container.className='toast-container'; document.body.appendChild(container);
  }
  const toast=document.createElement('div'); toast.className=`toast ${type}`;
  const icons={info:'ℹ️',success:'✅',error:'❌'};
  toast.innerHTML=`<span style="font-size:1.1rem;">${icons[type]||'ℹ️'}</span><div>${message}</div>`;
  container.appendChild(toast);
  setTimeout(()=>{toast.style.opacity='0';toast.style.transform='translateY(12px)';toast.style.transition='all 0.3s ease';setTimeout(()=>toast.remove(),350);},4000);
}

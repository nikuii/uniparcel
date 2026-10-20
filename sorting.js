/**
 * UniParcel — Parcel Sorting System Controller
 * Staff intake terminal: scan → compute sort tag → assign shelf → log to database
 *
 * Tag Format:  [DayLetter]-[Last2NumericDigits]-[DailySequence]
 * Day Letters: A=Mon  B=Tue  C=Wed  D=Thu  E=Fri  F=Sat  G=Sun
 *
 * Example: SPXMY0829104A received on Tuesday → B-04-1
 *          Second parcel ending 04 on same Tuesday → B-04-2
 */

const DAY_LETTERS = ['G', 'A', 'B', 'C', 'D', 'E', 'F']; // 0=Sun→G, 1=Mon→A …
const DAY_NAMES   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DAY_COLORS  = {
  'A': '#60a5fa', // Mon — blue
  'B': '#a78bfa', // Tue — purple
  'C': '#34d399', // Wed — green
  'D': '#fbbf24', // Thu — amber
  'E': '#fb923c', // Fri — orange
  'F': '#f472b6', // Sat — pink
  'G': '#e879f9'  // Sun — fuchsia
};

const SortingApp = {
  activeFilter: 'all',
  hardwareScanner: null,
  selectedDayIndex: null, // 0=Sun … 6=Sat

  // ── Boot ────────────────────────────────────────────────────────────────
  init() {
    // Set today as default date
    const today = new Date();
    this.selectedDayIndex = today.getDay();
    const todayISO = today.toISOString().slice(0, 10);
    document.getElementById('sortDateInput').value = todayISO;

    // Render day selector
    this.renderDaySelector();

    // Update live day badge
    this.updateLiveDayBadge();

    // Live preview on tracking input
    const trackInput = document.getElementById('sortTrackingInput');
    trackInput.addEventListener('input', () => this.updatePreview());

    // Date picker sync
    document.getElementById('sortDateInput').addEventListener('change', (e) => {
      const d = new Date(e.target.value + 'T00:00:00');
      this.selectedDayIndex = d.getDay();
      this.renderDaySelector();
      this.updatePreview();
    });

    // Hardware barcode scanner (USB / Bluetooth HID keyboard wedge)
    this.hardwareScanner = new HardwareBarcodeScanner((scanned) => {
      const trackInput = document.getElementById('sortTrackingInput');
      trackInput.value = scanned;
      trackInput.classList.add('flash-green');
      setTimeout(() => trackInput.classList.remove('flash-green'), 600);
      document.getElementById('scannerRing').classList.add('scanned');
      setTimeout(() => document.getElementById('scannerRing').classList.remove('scanned'), 800);
      this.updatePreview();
      showAppToast(`Scanner: ${scanned}`, 'info');
    });

    // Cross-tab real-time sync
    SharedDB.subscribe(event => {
      if (['PARCEL_ADDED','PARCEL_UPDATED','PARCEL_SORTED','RESET','CROSS_TAB_SYNC'].includes(event.type)) {
        this.refreshList();
        this.updateStats();
      }
    });

    this.refreshList();
    this.updateStats();
    UniSound.init();
  },

  // ── Day selector ────────────────────────────────────────────────────────
  renderDaySelector() {
    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const grid = document.getElementById('daySelectorGrid');
    grid.innerHTML = days.map((name, i) => {
      const letter = DAY_LETTERS[i];
      const isActive = i === this.selectedDayIndex;
      return `
        <button class="day-btn ${isActive ? 'active' : ''}" onclick="SortingApp.selectDay(${i})">
          <span class="day-letter" style="${isActive ? '' : `color:${DAY_COLORS[letter]}`}">${letter}</span>
          <span class="day-name">${name}</span>
        </button>`;
    }).join('');
  },

  selectDay(dayIndex) {
    this.selectedDayIndex = dayIndex;
    // Compute date for that day in the current week
    const today = new Date();
    const diff = dayIndex - today.getDay();
    const target = new Date(today);
    target.setDate(today.getDate() + diff);
    document.getElementById('sortDateInput').value = target.toISOString().slice(0, 10);
    this.renderDaySelector();
    this.updatePreview();
  },

  // ── Live preview ─────────────────────────────────────────────────────────
  updatePreview() {
    const trackingNo = document.getElementById('sortTrackingInput').value.trim();
    const dateISO    = document.getElementById('sortDateInput').value;
    const box  = document.getElementById('sortPreviewBox');
    const tag  = document.getElementById('sortPreviewTag');
    const desc = document.getElementById('sortPreviewDesc');

    if (!trackingNo || !dateISO) { box.style.display = 'none'; return; }

    try {
      const result = SharedDB.computeSortTag(trackingNo, dateISO);
      box.style.display = 'block';
      tag.textContent = result.fullTag;
      tag.style.color = DAY_COLORS[result.dayLetter] || '#60a5fa';
      const dayName = DAY_NAMES[new Date(dateISO + 'T00:00:00').getDay()];
      desc.textContent = `${dayName} · Shelf ${result.shelfNum} · Sequence #${result.sequence}`;
    } catch (e) {
      box.style.display = 'none';
    }
  },

  // ── Live day badge ───────────────────────────────────────────────────────
  updateLiveDayBadge() {
    const now = new Date();
    const letter = DAY_LETTERS[now.getDay()];
    const name   = DAY_NAMES[now.getDay()];
    const badge  = document.getElementById('liveDayBadge');
    if (badge) {
      badge.textContent = `Today: ${letter} · ${name}`;
      badge.style.color = DAY_COLORS[letter] || '#93c5fd';
    }
  },

  // ── Intake existing parcel (scan + sort) ─────────────────────────────────
  intakeParcel() {
    const trackingNo = document.getElementById('sortTrackingInput').value.trim().toUpperCase();
    const dateISO    = document.getElementById('sortDateInput').value;

    if (!trackingNo) {
      showAppToast('Please scan or enter a tracking number.', 'error');
      UniSound.errorBuzz();
      return;
    }
    if (!dateISO) {
      showAppToast('Please select an arrival date.', 'error');
      return;
    }

    const btn = document.getElementById('sortIntakeBtn');
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ Processing...</span>';

    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = '<span>📥 Assign Sort Tag & Log Parcel</span>';

      // Try to find existing parcel in DB
      const all = SharedDB.getAll();
      const existing = all.find(p =>
        p.trackingNo.toUpperCase().replace(/[\s\-_]/g,'') === trackingNo.replace(/[\s\-_]/g,'')
      );

      if (existing) {
        // Parcel already in DB — just assign sort tag
        const updated = SharedDB.assignSortTag(existing.id, dateISO);
        if (updated) {
          UniSound.successChime();
          this.renderSortResult(updated, 'assigned');
          this.refreshList();
          this.updateStats();
          showAppToast(`Sort tag ${updated.sortTag} assigned to ${updated.trackingNo}`, 'success');
          document.getElementById('sortTrackingInput').value = '';
          document.getElementById('sortPreviewBox').style.display = 'none';
        }
      } else {
        showAppToast(`Tracking "${trackingNo}" not found in database. Use "Register New Parcel" below to add it.`, 'error');
        UniSound.errorBuzz();
      }
    }, 320);
  },

  // ── Register brand-new parcel + compute sort tag ─────────────────────────
  registerAndSort() {
    const trackingNo  = document.getElementById('sortTrackingInput').value.trim().toUpperCase();
    const dateISO     = document.getElementById('sortDateInput').value;
    const studentId   = document.getElementById('newStudentId').value.trim().toUpperCase();
    const courier     = document.getElementById('newCourier').value.trim();
    const studentName = document.getElementById('newStudentName').value.trim() || 'Pending';
    const phone       = document.getElementById('newPhone').value.trim() || 'N/A';

    if (!trackingNo) { showAppToast('Please enter a tracking number.', 'error'); return; }
    if (!studentId)  { showAppToast('Please enter the student ID.', 'error');    return; }
    if (!courier)    { showAppToast('Please enter the courier name.', 'error');  return; }
    if (!dateISO)    { showAppToast('Please select an arrival date.', 'error');  return; }

    // Check duplicate tracking
    const dupe = SharedDB.getAll().find(p =>
      p.trackingNo.toUpperCase().replace(/[\s\-_]/g,'') === trackingNo.replace(/[\s\-_]/g,'')
    );
    if (dupe) {
      showAppToast(`Tracking "${trackingNo}" already exists in database. Use "Assign Sort Tag" instead.`, 'error');
      return;
    }

    // Compute sort tag
    const tagData = SharedDB.computeSortTag(trackingNo, dateISO);
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-MY', { hour:'2-digit', minute:'2-digit', hour12:true });

    const newParcel = {
      id: `PKG-${Date.now()}`,
      trackingNo,
      studentId,
      phone,
      studentName,
      courier,
      shelfLocation: `SHELF ${tagData.shelfNum}`,
      holdingFee: 1.00,
      status: 'ready_for_pickup',
      arrivedAt: `Today, ${timeStr}`,
      arrivalDateISO: dateISO,
      sortTag: tagData.fullTag,
      sortBaseTag: tagData.baseTag,
      sortDayLetter: tagData.dayLetter,
      sortShelf: tagData.shelfNum,
      sortSequence: tagData.sequence,
      paidAt: null,
      completedAt: null,
      paymentMethod: null,
      notes: ''
    };

    const saved = SharedDB.addParcel(newParcel);
    UniSound.successChime();
    this.renderSortResult(saved, 'registered');
    this.refreshList();
    this.updateStats();
    showAppToast(`✅ Parcel ${trackingNo} registered with tag ${tagData.fullTag} → Shelf ${tagData.shelfNum}`, 'success');

    // Clear form
    document.getElementById('sortTrackingInput').value = '';
    document.getElementById('newStudentId').value = '';
    document.getElementById('newCourier').value = '';
    document.getElementById('newStudentName').value = '';
    document.getElementById('newPhone').value = '';
    document.getElementById('sortPreviewBox').style.display = 'none';
  },

  // ── Render sort result tag card ─────────────────────────────────────────
  renderSortResult(parcel, mode = 'assigned') {
    const area = document.getElementById('sortResultArea');
    const letter = parcel.sortDayLetter || '?';
    const color  = DAY_COLORS[letter] || '#60a5fa';
    const dayName = parcel.arrivalDateISO
      ? DAY_NAMES[new Date(parcel.arrivalDateISO + 'T00:00:00').getDay()]
      : '—';
    const actionLabel = mode === 'registered' ? '✅ New Parcel Registered' : '✅ Sort Tag Assigned';

    area.innerHTML = `
      <div style="margin-bottom:0.75rem; font-size:0.75rem; font-weight:700; color:#22c55e;">
        ${actionLabel}
      </div>
      <div class="tag-result-card">
        <div class="tag-big">
          <div class="tag-label-row">Assigned Sort Tag</div>
          <div class="tag-code" style="color:${color};">${parcel.sortTag}</div>
          <div class="tag-sub">
            ${dayName} · Shelf ${parcel.sortShelf} · Sequence #${parcel.sortSequence}
          </div>
        </div>

        <div class="tag-shelf-arrow" style="background:${color}22; border-top:2px solid ${color}; color:${color};">
          <span style="font-size:1.2rem;">📍</span>
          <strong>Place this parcel on: SHELF ${parcel.sortShelf}</strong>
          <span style="font-size:1.2rem;">→</span>
          <span style="font-family:'JetBrains Mono',monospace; font-size:1.1rem; font-weight:900;">${parcel.sortTag}</span>
        </div>

        <div class="tag-detail-grid">
          <div class="tag-detail-item">
            <div class="tdi-label">Tracking No.</div>
            <div class="tdi-val">${parcel.trackingNo}</div>
          </div>
          <div class="tag-detail-item">
            <div class="tdi-label">Courier</div>
            <div class="tdi-val">${parcel.courier}</div>
          </div>
          <div class="tag-detail-item">
            <div class="tdi-label">Student ID</div>
            <div class="tdi-val">${parcel.studentId}</div>
          </div>
          <div class="tag-detail-item">
            <div class="tdi-label">Student Name</div>
            <div class="tdi-val" style="font-family:inherit; font-size:0.8rem;">${parcel.studentName}</div>
          </div>
          <div class="tag-detail-item">
            <div class="tdi-label">Arrival Date</div>
            <div class="tdi-val">${parcel.arrivalDateISO || '—'}</div>
          </div>
          <div class="tag-detail-item">
            <div class="tdi-label">Shelf Slot</div>
            <div class="tdi-val" style="color:${color};">SHELF ${parcel.sortShelf}</div>
          </div>
          <div class="tag-detail-item" style="grid-column:1/-1;">
            <div class="tdi-label">Day Letter Meaning</div>
            <div class="tdi-val">
              <span style="font-family:'JetBrains Mono',monospace; color:${color}; font-size:1.1rem;">${letter}</span>
              = ${dayName} · Base tag: <span style="color:${color};">${parcel.sortBaseTag}</span>
              · This is the <strong>#${parcel.sortSequence}</strong> parcel with tag <strong>${parcel.sortBaseTag}</strong> today
            </div>
          </div>
        </div>
      </div>
    `;
  },

  // ── Stats strip ─────────────────────────────────────────────────────────
  updateStats() {
    const all    = SharedDB.getAll();
    const todayISO = new Date().toISOString().slice(0, 10);
    const todayParcels = all.filter(p => p.arrivalDateISO === todayISO);
    const pending = all.filter(p => ['ready_for_pickup','paid_ready'].includes(p.status));
    const shelvesUsed = new Set(todayParcels.filter(p => p.sortShelf != null).map(p => p.sortShelf)).size;

    const el = id => document.getElementById(id);
    if (el('statToday'))     el('statToday').textContent     = todayParcels.length;
    if (el('statPending'))   el('statPending').textContent   = pending.length;
    if (el('statShelvesUsed')) el('statShelvesUsed').textContent = shelvesUsed;
    if (el('statTotal'))     el('statTotal').textContent     = all.length;
  },

  // ── Filter + render parcel list ─────────────────────────────────────────
  setFilter(filter, btn) {
    this.activeFilter = filter;
    document.querySelectorAll('.f-pill').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    this.refreshList();
  },

  refreshList() {
    let parcels = SharedDB.getAll();
    const todayISO = new Date().toISOString().slice(0, 10);

    if (this.activeFilter === 'today') {
      parcels = parcels.filter(p => p.arrivalDateISO === todayISO);
    } else if (this.activeFilter !== 'all') {
      parcels = parcels.filter(p => p.status === this.activeFilter);
    }

    // Sort: parcels with sort tags first, then by sortShelf, then by sortSequence
    parcels.sort((a, b) => {
      if (a.sortTag && !b.sortTag) return -1;
      if (!a.sortTag && b.sortTag)  return 1;
      if (a.sortShelf !== b.sortShelf) return (a.sortShelf || 0) - (b.sortShelf || 0);
      return (a.sortSequence || 0) - (b.sortSequence || 0);
    });

    const subtitle = document.getElementById('listSubtitle');
    if (subtitle) subtitle.textContent = `${parcels.length} parcel${parcels.length !== 1 ? 's' : ''} · filter: ${this.activeFilter}`;

    const tbody = document.getElementById('parcelListRows');
    if (!tbody) return;

    if (parcels.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-list">No parcels match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = parcels.map(p => {
      const tag = p.sortTag || '—';
      const letter = p.sortDayLetter || '';
      const color  = DAY_COLORS[letter] || '#64748b';

      let statusClass = 'bs-transit';
      let statusLabel = 'In Transit';
      if (p.status === 'ready_for_pickup') { statusClass = 'bs-ready'; statusLabel = '✅ Ready'; }
      if (p.status === 'paid_ready')       { statusClass = 'bs-paid';  statusLabel = '💳 Paid'; }
      if (p.status === 'completed')        { statusClass = 'bs-done';  statusLabel = '📦 Collected'; }

      const tagHtml = p.sortTag
        ? `<span class="sort-tag-badge" style="border-color:${color}; color:${color};">${p.sortTag}</span>`
        : `<span style="color:#475569; font-family:'JetBrains Mono',monospace; font-size:0.8rem;">—</span>`;

      const shelfHtml = p.sortShelf != null
        ? `<span style="font-family:'JetBrains Mono',monospace; color:${color}; font-weight:800;">SHELF ${p.sortShelf}</span>`
        : `<span style="color:#475569; font-size:0.78rem;">Pending</span>`;

      return `
        <tr>
          <td>${tagHtml}</td>
          <td style="font-family:'JetBrains Mono',monospace; font-size:0.78rem; color:#e2e8f0;">${p.trackingNo}</td>
          <td>${shelfHtml}</td>
          <td style="font-size:0.78rem; color:#94a3b8;">${p.courier}</td>
          <td style="font-size:0.78rem;">
            <div style="color:#e2e8f0; font-weight:600;">${p.studentName}</div>
            <div style="color:#64748b; font-size:0.7rem; font-family:'JetBrains Mono',monospace;">${p.studentId}</div>
          </td>
          <td><span class="badge-status-sort ${statusClass}">${statusLabel}</span></td>
          <td style="font-size:0.72rem; color:#64748b; white-space:nowrap;">${p.arrivedAt || '—'}</td>
        </tr>`;
    }).join('');
  }
};

document.addEventListener('DOMContentLoaded', () => SortingApp.init());

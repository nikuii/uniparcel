/**
 * UniParcel — Staff Counter Terminal & Login Controller
 */

const STAFF_SESSION_KEY = 'uniparcel_staff_session';

const LOCAL_STAFF_ACCOUNTS = [
  { staff_id: 'staff01', full_name: 'Pusat Mel Staff 1', password: 'uniparcel123', role: 'Counter Supervisor' },
  { staff_id: 'admin',   full_name: 'Mailroom Admin',    password: 'admin123',     role: 'Administrator' }
];

const StaffApp = {
  N8N_LOOKUP_URL: 'https://uniparcel.ovsweb.com/webhook/student-lookup',
  PARCELS_URL: 'https://uniparcel.ovsweb.com/webhook/staff-api/parcels',
  MARK_TAKEN_URL: 'https://uniparcel.ovsweb.com/webhook/staff-api/mark-taken',
  IMPORT_EXCEL_URL: 'https://uniparcel.ovsweb.com/webhook/staff-api/import-excel',
  DASHBOARD_URL: 'https://uniparcel.ovsweb.com/webhook/staff-dashboard',
  activeFilter: 'in_store',
  hardwareScanner: null,
  liveSyncTimer: null,
  pendingExcelRows: null,
  pendingExcelFile: null,

  init() {
    const saved = sessionStorage.getItem(STAFF_SESSION_KEY);
    if (saved) {
      try {
        this.showTerminal(JSON.parse(saved));
      } catch (e) {
        this.showLogin();
      }
    } else {
      this.showLogin();
    }
  },

  showLogin() {
    document.getElementById('staffLoginScreen').style.display = 'flex';
    document.getElementById('staffTerminalScreen').style.display = 'none';
  },

  showTerminal(staffUser) {
    document.getElementById('staffLoginScreen').style.display = 'none';
    document.getElementById('staffTerminalScreen').style.display = 'block';

    const badge = document.getElementById('loggedInStaffBadge');
    if (badge) badge.textContent = `👤 ${staffUser.full_name} (${staffUser.role})`;

    if (!this.hardwareScanner) {
      this.hardwareScanner = new HardwareBarcodeScanner((code) => {
        const input = document.getElementById('counterScanInput');
        if (input) input.value = code;
        this.lookupCounter(code);
      });

      SharedDB.subscribe(() => {
        this.renderStats();
        this.renderTable();
        this.renderOutHistory();
      });
    }

    this.renderStats();
    this.renderTable();
    this.renderOutHistory();
    this.syncLiveDatabase(true);
  },

  async handleLogin() {
    const staffId  = document.getElementById('staffLoginId').value.trim();
    const password = document.getElementById('staffLoginPassword').value;
    const errBox   = document.getElementById('staffLoginError');
    const btn      = document.getElementById('staffLoginBtn');

    errBox.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Verifying...';

    try {
      if (typeof DB_CONFIG !== 'undefined' && DB_CONFIG.mode === 'phpmyadmin') {
        const res = await fetch(`${DB_CONFIG.apiEndpoint}?action=login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ staffId, password })
        });
        const data = await res.json();
        if (data.success && data.staff) {
          sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(data.staff));
          UniSound.successChime();
          this.showTerminal(data.staff);
          return;
        }
        throw new Error(data.error || 'Invalid Staff ID or password.');
      } else {
        const match = LOCAL_STAFF_ACCOUNTS.find(
          u => u.staff_id.toLowerCase() === staffId.toLowerCase() && u.password === password
        );
        if (match) {
          const user = { staff_id: match.staff_id, full_name: match.full_name, role: match.role };
          sessionStorage.setItem(STAFF_SESSION_KEY, JSON.stringify(user));
          UniSound.successChime();
          this.showTerminal(user);
          return;
        }
        throw new Error('Invalid Staff ID or password.');
      }
    } catch (err) {
      UniSound.errorBuzz();
      errBox.textContent = err.message;
      errBox.style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span>🔐 Sign In to Counter Terminal</span>';
    }
  },

  logout() {
    if (this.liveSyncTimer) {
      clearInterval(this.liveSyncTimer);
      this.liveSyncTimer = null;
    }
    sessionStorage.removeItem(STAFF_SESSION_KEY);
    document.getElementById('staffLoginForm').reset();
    this.showLogin();
  },

  normalizeServerParcel(raw, idx = 0) {
    const rawNo = String(
      raw.parcelNo ?? raw.parcel_no ?? raw.id ?? (101 + idx)
    ).replace(/^PKG-/i, '');
    const colStatus = String(raw.collectionStatus || raw.collection_status || raw.status || '').toLowerCase();
    let status = 'ready_for_pickup';
    if (colStatus === 'completed' || colStatus === 'collected' || colStatus === 'out' || colStatus === 'taken') {
      status = 'completed';
    } else if (colStatus === 'paid_ready' || colStatus === 'paid') {
      status = 'paid_ready';
    } else if (colStatus === 'not_available' || colStatus === 'in_transit' || colStatus === 'transit') {
      status = 'not_available';
    }
    return {
      id: rawNo,
      parcelNo: rawNo,
      trackingNo: String(raw.trackingNumber || raw.trackingNo || raw.tracking_number || raw.tracking || '').toUpperCase(),
      studentName: raw.receiverName || raw.studentName || raw.receiver_name || raw.name || 'Receiver',
      courier: raw.courier || 'Pusat Mel',
      shelfLocation: String(raw.shelfNo || raw.shelfLocation || raw.shelf_no || raw.shelf || 'COUNTER 1'),
      holdingFee: typeof raw.holdingFee === 'number' ? raw.holdingFee : 1.00,
      status,
      arrivedAt: raw.arrivedAt || raw.arrived_at || 'Today',
      paidAt: raw.paidAt || raw.paid_at || null,
      completedAt: raw.completedAt || raw.completed_at || (status === 'completed' ? 'Collected' : null),
      completedTimestamp: raw.completedTimestamp || (status === 'completed' ? Date.now() - idx : null),
      paymentMethod: raw.paymentMethod || null,
      notes: raw.notes || ''
    };
  },

  async syncLiveDatabase(silent = false) {
    const badge = document.getElementById('liveSyncBadge');
    const syncBtn = document.getElementById('syncNowBtn');
    if (syncBtn && !silent) {
      syncBtn.disabled = true;
      syncBtn.textContent = '⏳ Syncing...';
    }
    try {
      let rows = null;
      const res = await fetch(this.PARCELS_URL, { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        rows = Array.isArray(data) ? data : (data.parcels || data.data || data.rows || null);
      }

      // Fallback / supplement from staff-dashboard endpoint if parcels endpoint returned nothing
      if (!Array.isArray(rows)) {
        const dashRes = await fetch(this.DASHBOARD_URL, { method: 'GET' });
        if (dashRes.ok) {
          const dashData = await dashRes.json();
          rows = Array.isArray(dashData) ? dashData : (dashData.parcels || dashData.data || dashData.rows || null);
        }
      }

      if (Array.isArray(rows)) {
        const normalized = rows
          .map((r, i) => this.normalizeServerParcel(r, i))
          .filter(p => p.trackingNo);

        if (normalized.length > 0) {
          SharedDB.saveAll(normalized);
          this.renderStats();
          this.renderTable();
          this.renderOutHistory();
        }
        const t = new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
        if (badge) {
          badge.textContent = `🟢 Live DB Synced (${normalized.length}) • ${t}`;
          badge.style.background = '#ecfdf5';
          badge.style.color = '#047857';
          badge.style.borderColor = '#a7f3d0';
        }
        if (!silent) showAppToast(`Synced ${normalized.length} parcels from live database.`, 'success');
      }
    } catch (err) {
      console.warn('Live DB sync error:', err);
      if (badge) {
        badge.textContent = '⚠️ Offline Cache Mode';
        badge.style.background = '#fef3c7';
        badge.style.color = '#92400e';
        badge.style.borderColor = '#fde68a';
      }
      if (!silent) showAppToast('Could not reach live database. Showing cached data.', 'error');
    } finally {
      if (syncBtn && !silent) {
        syncBtn.disabled = false;
        syncBtn.textContent = '🔄 Sync Now';
      }
    }
  },

  async pushParcelToServer(parcel, action = 'update') {
    const targetUrl = (action === 'confirm_out' || action === 'undo')
      ? this.MARK_TAKEN_URL
      : this.PARCELS_URL;

    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id: parcel.id,
          parcelNo: this.formatParcelNo(parcel),
          trackingNumber: parcel.trackingNo,
          receiverName: parcel.studentName,
          tracking_number: parcel.trackingNo,
          courier: parcel.courier,
          shelfNo: parcel.shelfLocation,
          status: parcel.status,
          collectionStatus: parcel.status === 'completed' ? 'Collected' : 'Pending',
          completedAt: parcel.completedAt || null
        })
      });
      if (!res.ok) {
        console.warn(`Server update (${targetUrl}) returned HTTP ${res.status}`);
      }
    } catch (e) {
      console.warn('Server parcel sync skipped:', e);
    }
  },

  renderStats() {
    const all = SharedDB.getAll();
    const inStoreCount = all.filter(p => p.status === 'ready_for_pickup' || p.status === 'paid_ready').length;
    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl('statInStore', inStoreCount);
    setEl('statTotal', all.length);
    setEl('statReady', all.filter(p => p.status === 'ready_for_pickup').length);
    setEl('statPaid',  all.filter(p => p.status === 'paid_ready').length);
    setEl('statDone',  all.filter(p => p.status === 'completed').length);
  },

  focusInStore() {
    const btn = document.querySelector('.filter-pill-btn[data-filter="in_store"]');
    this.setFilter('in_store', btn);
    const sec = document.getElementById('inStoreSection');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },

  focusOutHistory() {
    const sec = document.getElementById('outHistorySection');
    if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },

  setFilter(filter, btn) {
    this.activeFilter = filter;
    document.querySelectorAll('.filter-pill-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    this.renderTable();
  },

  formatParcelNo(p) {
    const raw = String((p && (p.parcelNo || p.id)) || '');
    return raw.replace(/^PKG-/i, '');
  },

  renderTable() {
    let parcels = SharedDB.getAll();
    if (this.activeFilter === 'in_store') {
      parcels = parcels.filter(p => p.status === 'ready_for_pickup' || p.status === 'paid_ready');
    } else if (this.activeFilter !== 'all') {
      parcels = parcels.filter(p => p.status === this.activeFilter);
    }

    const searchEl = document.getElementById('inventorySearchInput');
    const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    if (q) {
      parcels = parcels.filter(p =>
        (this.formatParcelNo(p)).toLowerCase().includes(q) ||
        (p.trackingNo || '').toLowerCase().includes(q) ||
        (p.studentName || '').toLowerCase().includes(q) ||
        (p.courier || '').toLowerCase().includes(q) ||
        (p.shelfLocation || '').toLowerCase().includes(q)
      );
    }

    const tbody = document.getElementById('staffParcelRows');
    if (!tbody) return;

    if (parcels.length === 0) {
      const msg = this.activeFilter === 'in_store'
        ? 'No parcels currently in store.'
        : 'No parcels found.';
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:2rem;">${msg}</td></tr>`;
      return;
    }

    tbody.innerHTML = parcels.map(p => {
      let pill = '<span class="status-pill sp-transit">In Transit</span>';
      let action = `<button class="btn btn-secondary" style="padding:0.35rem 0.7rem;font-size:0.75rem;" onclick="StaffApp.markArrived('${p.id}')">📥 Mark Arrived</button>`;

      if (p.status === 'ready_for_pickup') {
        pill = '<span class="status-pill sp-ready">In Store (Unpaid)</span>';
        action = `<button class="btn btn-success" style="padding:0.35rem 0.75rem;font-size:0.75rem;" onclick="StaffApp.releaseParcel('${p.id}')">✅ Confirm Out / Taken</button>`;
      } else if (p.status === 'paid_ready') {
        pill = '<span class="status-pill sp-paid">In Store (Paid)</span>';
        action = `<button class="btn btn-success" style="padding:0.35rem 0.75rem;font-size:0.75rem;" onclick="StaffApp.releaseParcel('${p.id}')">✅ Confirm Out / Taken</button>`;
      } else if (p.status === 'completed') {
        pill = '<span class="status-pill sp-done">Out / Taken</span>';
        action = `
          <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <span style="font-size:0.75rem;color:#64748b;">${p.completedAt || 'Done'}</span>
            <button class="btn btn-secondary" style="padding:0.3rem 0.65rem;font-size:0.75rem;" onclick="StaffApp.undoRelease('${p.id}')">↩️ Undo</button>
          </div>`;
      }

      return `
        <tr>
          <td style="font-family:'JetBrains Mono',monospace;font-weight:700;color:#475569;">${this.formatParcelNo(p)}</td>
          <td style="font-family:'JetBrains Mono',monospace;font-weight:700;">${p.trackingNo}</td>
          <td style="font-weight:600;">${p.studentName}</td>
          <td>${p.courier}</td>
          <td style="font-family:'JetBrains Mono',monospace;font-weight:800;color:#5b189a;">${p.shelfLocation}</td>
          <td>${pill}</td>
          <td>${action}</td>
        </tr>`;
    }).join('');
  },

  async lookupCounter(overrideCode = null) {
    const inputEl = document.getElementById('counterScanInput');
    const raw = (overrideCode || (inputEl ? inputEl.value : '')).trim();
    const box = document.getElementById('counterScanResult');
    if (!raw || !box) return;

    let match = SharedDB.findSimilarTracking(raw);

    // Also allow exact lookup by Parcel No. / ID
    if (!match) {
      const cleanRaw = raw.toUpperCase().replace(/^PKG-/i, '');
      const byParcelNo = SharedDB.getAll().find(
        p => this.formatParcelNo(p).toUpperCase() === cleanRaw || (p.id || '').toUpperCase() === raw.toUpperCase()
      );
      if (byParcelNo) match = { parcel: byParcelNo, similarity: 1.0, isExact: true };
    }

    // Fallback: check OVS hosting n8n database if not in local cache yet
    if (!match && this.N8N_LOOKUP_URL) {
      try {
        const res = await fetch(this.N8N_LOOKUP_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ trackingNumber: raw.toUpperCase() })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.found) {
            const parcelNo = String(data.parcelNo || data.id || String(Date.now()).slice(-5)).replace(/^PKG-/i, '');
            const isCollected = (data.collectionStatus || '').toLowerCase() === 'collected';
            const added = SharedDB.addParcel({
              id: parcelNo,
              parcelNo,
              trackingNo: (data.trackingNumber || data.trackingNo || raw).toUpperCase(),
              studentName: data.receiverName || data.studentName || 'Receiver',
              courier: data.courier || 'Pusat Mel',
              shelfLocation: data.shelfNo || data.shelfLocation || 'COUNTER 1',
              holdingFee: typeof data.holdingFee === 'number' ? data.holdingFee : 1.00,
              status: isCollected ? 'completed' : (data.status || 'ready_for_pickup'),
              arrivedAt: data.arrivedAt || 'Today',
              paidAt: null,
              completedAt: null,
              paymentMethod: data.paymentMethod || null,
              notes: data.notes || ''
            });
            match = { parcel: added, similarity: 1.0, isExact: true };
          }
        }
      } catch (e) {
        console.warn('n8n lookup fallback unavailable:', e);
      }
    }

    if (!match) {
      UniSound.errorBuzz();
      box.innerHTML = `<div style="background:#fee2e2;color:#991b1b;padding:0.95rem 1.1rem;border-radius:12px;font-size:0.88rem;font-weight:700;border:1.5px solid #fca5a5;">❌ No parcel found matching "${raw}".</div>`;
      return;
    }

    const p = match.parcel;

    // Immediately confirm parcel as Out / Taken when scanned if it is currently in store
    if (p.status === 'ready_for_pickup' || p.status === 'paid_ready') {
      const now = new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', hour12: true });
      const updated = SharedDB.updateParcel(p.id, {
        previousStatus: p.status,
        status: 'completed',
        completedAt: `Today, ${now}`,
        completedTimestamp: Date.now()
      });
      if (updated) {
        UniSound.successChime();
        showAppToast(`Parcel ${updated.trackingNo} confirmed Out / Taken!`, 'success');
        this.pushParcelToServer(updated, 'confirm_out');
        this.renderStats();
        this.renderTable();
        this.renderOutHistory();
        box.innerHTML = `
          <div style="background:#f0fdf4;border:2px solid #16a34a;border-radius:14px;padding:1.15rem 1.25rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
            <div>
              <div style="display:inline-flex;align-items:center;gap:0.4rem;background:#16a34a;color:#fff;font-size:0.72rem;font-weight:800;padding:0.2rem 0.65rem;border-radius:999px;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:0.45rem;">
                ✅ Parcel Out / Taken — Confirmed
              </div>
              <div style="font-family:'JetBrains Mono',monospace;font-weight:900;font-size:1.15rem;color:#0f172a;">
                <span style="color:#475569;font-size:0.9rem;">#${this.formatParcelNo(updated)}</span> ${updated.trackingNo} &bull; <span style="color:#5b189a;">${updated.shelfLocation}</span>
              </div>
              <div style="font-size:0.84rem;color:#334155;margin-top:0.25rem;">
                Receiver: <strong>${updated.studentName}</strong> &bull; Courier: ${updated.courier} &bull; Taken: <strong>${updated.completedAt}</strong>
              </div>
            </div>
            <div>
              <button class="btn btn-secondary" style="font-size:0.78rem;" onclick="StaffApp.undoRelease('${updated.id}')">↩️ Undo</button>
            </div>
          </div>`;
        if (inputEl) inputEl.select();
        return;
      }
    }

    if (p.status === 'completed') {
      UniSound.scanBeep();
      box.innerHTML = `
        <div style="background:#f8fafc;border:2px solid #64748b;border-radius:14px;padding:1.1rem 1.25rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
          <div>
            <div style="display:inline-flex;align-items:center;gap:0.4rem;background:#475569;color:#fff;font-size:0.72rem;font-weight:800;padding:0.2rem 0.65rem;border-radius:999px;text-transform:uppercase;margin-bottom:0.4rem;">
              ✓ Already Out / Taken
            </div>
            <div style="font-family:'JetBrains Mono',monospace;font-weight:900;font-size:1.05rem;">${p.trackingNo} &bull; <span style="color:#5b189a;">${p.shelfLocation}</span></div>
            <div style="font-size:0.82rem;color:#475569;margin-top:0.2rem;">Receiver: <strong>${p.studentName}</strong> &bull; Collected: ${p.completedAt || 'Previously'}</div>
          </div>
          <div>
            <button class="btn btn-secondary" style="font-size:0.78rem;" onclick="StaffApp.undoRelease('${p.id}')">↩️ Return to Store</button>
          </div>
        </div>`;
      return;
    }

    // Parcel is in transit / not_available
    UniSound.errorBuzz();
    box.innerHTML = `
      <div style="background:#fffbeb;border:2px solid #f59e0b;border-radius:14px;padding:1.1rem 1.25rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
        <div>
          <div style="display:inline-flex;align-items:center;gap:0.4rem;background:#d97706;color:#fff;font-size:0.72rem;font-weight:800;padding:0.2rem 0.65rem;border-radius:999px;text-transform:uppercase;margin-bottom:0.4rem;">
            ⏳ Not In Store (In Transit)
          </div>
          <div style="font-family:'JetBrains Mono',monospace;font-weight:900;font-size:1.05rem;">${p.trackingNo}</div>
          <div style="font-size:0.82rem;color:#475569;margin-top:0.2rem;">Receiver: <strong>${p.studentName}</strong> &bull; Courier: ${p.courier}</div>
        </div>
        <div>
          <button class="btn btn-primary" style="font-size:0.8rem;" onclick="StaffApp.markArrived('${p.id}')">📥 Mark Arrived in Store</button>
        </div>
      </div>`;
  },

  releaseParcel(id) {
    const existing = SharedDB.getById(id);
    const now = new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', hour12: true });
    const updated = SharedDB.updateParcel(id, {
      previousStatus: existing ? existing.status : 'ready_for_pickup',
      status: 'completed',
      completedAt: `Today, ${now}`,
      completedTimestamp: Date.now()
    });
    if (updated) {
      UniSound.successChime();
      showAppToast(`Parcel ${updated.trackingNo} confirmed Out / Taken!`, 'success');
      this.pushParcelToServer(updated, 'confirm_out');
      this.renderStats();
      this.renderTable();
      this.renderOutHistory();
      const box = document.getElementById('counterScanResult');
      if (box) {
        box.innerHTML = `
          <div style="background:#f0fdf4;border:2px solid #16a34a;border-radius:14px;padding:1.15rem 1.25rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
            <div>
              <div style="display:inline-flex;align-items:center;gap:0.4rem;background:#16a34a;color:#fff;font-size:0.72rem;font-weight:800;padding:0.2rem 0.65rem;border-radius:999px;text-transform:uppercase;margin-bottom:0.45rem;">
                ✅ Parcel Out / Taken — Confirmed
              </div>
              <div style="font-family:'JetBrains Mono',monospace;font-weight:900;font-size:1.15rem;color:#0f172a;">
                <span style="color:#475569;font-size:0.9rem;">#${this.formatParcelNo(updated)}</span> ${updated.trackingNo} &bull; <span style="color:#5b189a;">${updated.shelfLocation}</span>
              </div>
              <div style="font-size:0.84rem;color:#334155;margin-top:0.25rem;">
                Receiver: <strong>${updated.studentName}</strong> &bull; Taken: <strong>${updated.completedAt}</strong>
              </div>
            </div>
            <div>
              <button class="btn btn-secondary" style="font-size:0.78rem;" onclick="StaffApp.undoRelease('${updated.id}')">↩️ Undo</button>
            </div>
          </div>`;
      }
    }
  },

  undoRelease(id) {
    const existing = SharedDB.getById(id);
    const restoreStatus = (existing && existing.previousStatus && existing.previousStatus !== 'completed')
      ? existing.previousStatus
      : (existing && existing.paidAt ? 'paid_ready' : 'ready_for_pickup');

    const updated = SharedDB.updateParcel(id, {
      status: restoreStatus,
      completedAt: null,
      completedTimestamp: null,
      previousStatus: null
    });
    if (updated) {
      UniSound.scanBeep();
      showAppToast(`Undo successful: ${updated.trackingNo} returned to In Store.`, 'info');
      this.pushParcelToServer(updated, 'undo');
      this.renderStats();
      this.renderTable();
      this.renderOutHistory();
      const box = document.getElementById('counterScanResult');
      if (box) {
        box.innerHTML = `
          <div style="background:#eff6ff;border:1.5px solid #93c5fd;border-radius:12px;padding:0.9rem 1.1rem;font-size:0.85rem;font-weight:700;color:#1e40af;">
            ↩️ Undo complete — <strong>${updated.trackingNo}</strong> (${updated.studentName}) has been returned to <strong>In Store (${updated.shelfLocation})</strong>.
          </div>`;
      }
    }
  },

  renderOutHistory() {
    const tbody = document.getElementById('outHistoryRows');
    const badge = document.getElementById('outHistoryCountBadge');
    if (!tbody) return;

    let outParcels = SharedDB.getAll().filter(p => p.status === 'completed');
    outParcels.sort((a, b) => (b.completedTimestamp || 0) - (a.completedTimestamp || 0));

    if (badge) badge.textContent = `${outParcels.length} Out`;

    const searchEl = document.getElementById('outHistorySearchInput');
    const q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    if (q) {
      outParcels = outParcels.filter(p =>
        (this.formatParcelNo(p)).toLowerCase().includes(q) ||
        (p.trackingNo || '').toLowerCase().includes(q) ||
        (p.studentName || '').toLowerCase().includes(q) ||
        (p.courier || '').toLowerCase().includes(q) ||
        (p.shelfLocation || '').toLowerCase().includes(q)
      );
    }

    if (outParcels.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:#64748b;padding:2rem;">No parcels in Out / Taken history yet.</td></tr>';
      return;
    }

    tbody.innerHTML = outParcels.map(p => `
      <tr>
        <td style="font-family:'JetBrains Mono',monospace;font-weight:700;color:#475569;">${p.parcelNo || p.id}</td>
        <td style="font-family:'JetBrains Mono',monospace;font-weight:700;">${p.trackingNo}</td>
        <td style="font-weight:600;">${p.studentName}</td>
        <td>${p.courier}</td>
        <td style="font-family:'JetBrains Mono',monospace;font-weight:800;color:#5b189a;">${p.shelfLocation}</td>
        <td style="font-size:0.82rem;color:#334155;font-weight:600;">${p.completedAt || 'Recently'}</td>
        <td>
          <button class="btn btn-secondary" style="padding:0.35rem 0.75rem;font-size:0.75rem;" onclick="StaffApp.undoRelease('${p.id}')">
            ↩️ Undo (Return to Store)
          </button>
        </td>
      </tr>
    `).join('');
  },

  markArrived(id) {
    const updated = SharedDB.assignSortTag(id);
    if (updated) {
      UniSound.successChime();
      showAppToast(`Parcel ${updated.trackingNo} marked ready at ${updated.shelfLocation}`, 'success');
      this.renderStats();
      this.renderTable();
    }
  },

  openAddModal()  { document.getElementById('addParcelModal').classList.add('open'); },
  closeAddModal() { document.getElementById('addParcelModal').classList.remove('open'); },

  addIncomingParcel() {
    const rawParcelNo = (document.getElementById('addParcelNoInput')?.value.trim() || '').replace(/^PKG-/i, '');
    const trackingNo  = document.getElementById('addTrackingInput').value.trim().toUpperCase();
    const studentName = document.getElementById('addNameInput').value.trim();
    const courier     = document.getElementById('addCourierInput').value.trim();
    const shelfLocation = document.getElementById('addShelfInput').value.trim().toUpperCase();

    const maxNum = SharedDB.getAll().reduce((max, p) => {
      const n = parseInt(this.formatParcelNo(p), 10);
      return (!isNaN(n) && n > max) ? n : max;
    }, 100);
    const parcelNo = rawParcelNo || String(maxNum + 1);
    const now = new Date().toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit', hour12: true });
    const created = SharedDB.addParcel({
      id: parcelNo,
      parcelNo,
      trackingNo,
      studentName,
      courier,
      shelfLocation,
      holdingFee: 1.00,
      status: 'ready_for_pickup',
      arrivedAt: `Today, ${now}`,
      paidAt: null,
      completedAt: null,
      paymentMethod: null,
      notes: ''
    });

    this.pushParcelToServer(created, 'create');
    this.closeAddModal();
    if (document.getElementById('addParcelNoInput')) document.getElementById('addParcelNoInput').value = '';
    document.getElementById('addTrackingInput').value = '';
    document.getElementById('addNameInput').value = '';
    document.getElementById('addCourierInput').value = '';
    document.getElementById('addShelfInput').value = '';
    UniSound.successChime();
    showAppToast(`Logged #${parcelNo} (${trackingNo}) at ${shelfLocation}`, 'success');
    this.renderStats();
    this.renderTable();
    this.renderOutHistory();
  },

  // ── Excel Import (Upload Old Excel -> Database) ─────────────────────────
  openImportModal() {
    const modal = document.getElementById('importExcelModal');
    if (modal) modal.classList.add('open');
  },

  closeImportModal() {
    const modal = document.getElementById('importExcelModal');
    if (modal) modal.classList.remove('open');
  },

  handleExcelFileSelect(input) {
    const file = input.files && input.files[0];
    const preview = document.getElementById('excelImportPreview');
    this.pendingExcelFile = file || null;
    this.pendingExcelRows = null;

    if (!file) {
      if (preview) preview.style.display = 'none';
      return;
    }

    if (typeof XLSX === 'undefined') {
      if (preview) {
        preview.style.display = 'block';
        preview.textContent = `Selected file: ${file.name} (ready to upload to server).`;
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
        this.pendingExcelRows = rows;
        if (preview) {
          preview.style.display = 'block';
          preview.innerHTML = `<strong>✅ File Ready:</strong> ${file.name} &bull; <strong>${rows.length}</strong> row(s) detected.`;
        }
      } catch (err) {
        if (preview) {
          preview.style.display = 'block';
          preview.textContent = `Selected ${file.name} (will upload directly to server).`;
        }
      }
    };
    reader.readAsArrayBuffer(file);
  },

  async submitExcelImport() {
    if (!this.pendingExcelFile) {
      showAppToast('Please select an Excel or CSV file first.', 'error');
      return;
    }

    const btn = document.getElementById('importExcelSubmitBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Importing...';
    }

    try {
      const formData = new FormData();
      formData.append('file', this.pendingExcelFile);
      if (this.pendingExcelRows) {
        formData.append('parcels', JSON.stringify(this.pendingExcelRows));
      }

      const res = await fetch(this.IMPORT_EXCEL_URL, {
        method: 'POST',
        body: formData
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      // Also merge into local view immediately & re-sync from live DB
      if (Array.isArray(this.pendingExcelRows) && this.pendingExcelRows.length > 0) {
        this.pendingExcelRows.forEach((r, i) => {
          const p = this.normalizeServerParcel(r, i);
          if (p.trackingNo) SharedDB.addParcel(p);
        });
      }

      UniSound.successChime();
      showAppToast('Excel imported into database successfully!', 'success');
      this.closeImportModal();
      document.getElementById('excelFileInput').value = '';
      const preview = document.getElementById('excelImportPreview');
      if (preview) preview.style.display = 'none';
      await this.syncLiveDatabase(true);
    } catch (err) {
      UniSound.errorBuzz();
      showAppToast(`Import failed: ${err.message}`, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '📤 Upload &amp; Import';
      }
    }
  },

  // ── Excel Export (Take Out Excel) ───────────────────────────────────────
  exportExcel(mode = 'current') {
    let parcels = SharedDB.getAll();
    let label = 'All';

    if (mode === 'out_history') {
      parcels = parcels.filter(p => p.status === 'completed');
      label = 'OutHistory';
    } else if (mode === 'current') {
      if (this.activeFilter === 'in_store') {
        parcels = parcels.filter(p => p.status === 'ready_for_pickup' || p.status === 'paid_ready');
        label = 'InStore';
      } else if (this.activeFilter !== 'all') {
        parcels = parcels.filter(p => p.status === this.activeFilter);
        label = this.activeFilter;
      }
    }

    if (parcels.length === 0) {
      showAppToast('No parcels to export in this view.', 'error');
      return;
    }

    const exportRows = parcels.map(p => ({
      'Parcel No': this.formatParcelNo(p),
      'Tracking Number': p.trackingNo,
      'Receiver Name': p.studentName,
      'Courier': p.courier,
      'Shelf No': p.shelfLocation,
      'Status': p.status === 'completed' ? 'Out / Taken' : (p.status === 'not_available' ? 'In Transit' : 'In Store'),
      'Arrived At': p.arrivedAt || '',
      'Time Out / Taken': p.completedAt || ''
    }));

    const dateStr = new Date().toISOString().slice(0, 10);
    if (typeof XLSX !== 'undefined') {
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Parcels');
      XLSX.writeFile(wb, `UniParcel_${label}_${dateStr}.xlsx`);
    } else {
      const headers = Object.keys(exportRows[0]);
      const csv = [
        headers.join(','),
        ...exportRows.map(r => headers.map(h => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(','))
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `UniParcel_${label}_${dateStr}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }

    UniSound.successChime();
    showAppToast(`Exported ${exportRows.length} parcel(s) to Excel!`, 'success');
  }
};

document.addEventListener('DOMContentLoaded', () => StaffApp.init());

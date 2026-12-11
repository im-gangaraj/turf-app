/* MCE Turf Booking - Application UI Controller */
(function () {
  'use strict';

  const state = {
    sessionType: null, // 'student' | 'admin' | null
    currentUser: null,
    loginTab: 'student',
    studentScreen: 'home', // 'home' | 'slots' | 'booking_details' | 'payment' | 'bookings' | 'profile'
    bookingsFilter: 'upcoming',
    selectedDate: MCEStore.formatDateISO(new Date()),
    selectedSlotId: null,
    participantCount: 1,
    memberRegInputs: [],
    rulesAccepted: false,
    activeBookingId: null,
    paymentQrBookingId: null,
    selectedUpiApp: 'UPI (GPay)',
    adminTab: 'overview', // 'overview' | 'slots' | 'payments' | 'students' | 'settings'
    modalPassBookingId: null,
    deferredInstallPrompt: null
  };

  let holdTicker = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info') {
    const stack = $('toast-stack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3800);
  }

  function getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function formatReadableDate(iso) {
    const d = new Date(`${iso}T00:00:00`);
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function renderApp() {
    const db = MCEStore.releaseExpiredHolds();
    updateTopbar(db);

    const authEl = $('auth-view');
    const studentEl = $('student-view');
    const adminEl = $('admin-view');
    const bottomNav = $('bottom-nav');

    if (!state.sessionType || !state.currentUser) {
      authEl.classList.remove('hidden');
      studentEl.classList.add('hidden');
      adminEl.classList.add('hidden');
      bottomNav.classList.add('hidden');
      renderAuthView(db);
      return;
    }

    authEl.classList.add('hidden');
    if (state.sessionType === 'student') {
      // Refresh current student record from DB in case admin suspended/deactivated
      const freshStudent = db.students.find((s) => s.student_id === state.currentUser.student_id);
      if (!freshStudent || freshStudent.status !== 'active') {
        state.sessionType = null;
        state.currentUser = null;
        toast('Your student account was deactivated or suspended.', 'error');
        renderApp();
        return;
      }
      state.currentUser = freshStudent;
      studentEl.classList.remove('hidden');
      adminEl.classList.add('hidden');
      bottomNav.classList.remove('hidden');
      renderStudentView(db);
    } else {
      studentEl.classList.add('hidden');
      adminEl.classList.remove('hidden');
      bottomNav.classList.add('hidden');
      renderAdminView(db);
    }
  }

  function updateTopbar(db) {
    const modePill = $('mode-pill');
    const logoutBtn = $('logout-btn');
    const userBadge = $('user-badge');
    const isLive = MCEFirebaseAdapter.isLiveConfigured();
    modePill.textContent = isLive ? 'LIVE: Firebase + UPI' : 'LOCAL SANDBOX';
    modePill.className = `pill-badge ${isLive ? 'live' : ''}`;

    if (state.currentUser) {
      logoutBtn.classList.remove('hidden');
      userBadge.classList.remove('hidden');
      userBadge.textContent =
        state.sessionType === 'student'
          ? `${state.currentUser.register_no}`
          : `${state.currentUser.role.toUpperCase()}`;
    } else {
      logoutBtn.classList.add('hidden');
      userBadge.classList.add('hidden');
    }
  }

  /* ---------------- AUTH VIEW ---------------- */
  function renderAuthView(db) {
    const container = $('auth-view');
    const isStu = state.loginTab === 'student';

    container.innerHTML = `
      <div class="student-container">
        <div class="card hero-card" style="margin-bottom:14px;">
          <div class="hero-eyebrow">Mahendra College of Engineering</div>
          <div class="hero-title">MCE Turf Booking Portal</div>
          <div class="hero-sub">Private student access · Verified UPI payments · Digital QR gate pass</div>
        </div>

        <div class="card">
          <div class="tabs-inline">
            <button class="tab-pill ${isStu ? 'active' : ''}" data-auth-tab="student">Student Login</button>
            <button class="tab-pill ${!isStu ? 'active' : ''}" data-auth-tab="admin">MCE Admin Console</button>
          </div>

          ${
            isStu
              ? `
            <div class="alert alert-info">
              <strong>Verified Student Access Only:</strong> Public self-registration is disabled. Only students listed in the MCE ERP registry with an active account may log in.
            </div>
            <form id="student-login-form">
              <div class="form-group">
                <label class="form-label" for="stu-ident">College Email, Registered Mobile, or Register Number</label>
                <input id="stu-ident" class="form-control" type="text" placeholder="e.g. arun.611423104001@mce.edu.in or 611423104001" required />
              </div>
              <button type="submit" class="btn btn-primary btn-block">Verify &amp; Enter Student App</button>
            </form>
            <div style="margin-top:14px;">
              <div class="form-label">Quick Demo Accounts (for testing blueprint rules):</div>
              <div class="demo-chip-row">
                <button type="button" class="btn btn-secondary btn-sm" data-demo-stu="611423104001">Arun (Active CSE)</button>
                <button type="button" class="btn btn-secondary btn-sm" data-demo-stu="611423104002">Priya (Active CSE)</button>
                <button type="button" class="btn btn-secondary btn-sm" data-demo-stu="611421105044">Santhosh (Suspended)</button>
              </div>
            </div>
          `
              : `
            <div class="alert alert-warn">
              <strong>Role-Separated Admin Access:</strong> Privileges are isolated across Principal, Turf Coordinator, and Accounts Officer roles.
            </div>
            <form id="admin-login-form">
              <div class="form-group">
                <label class="form-label" for="adm-email">Authorised MCE Admin Email</label>
                <input id="adm-email" class="form-control" type="email" placeholder="principal@mce.edu.in" required />
              </div>
              <button type="submit" class="btn btn-primary btn-block">Sign In to Admin Dashboard</button>
            </form>
            <div style="margin-top:14px;">
              <div class="form-label">Role Presets:</div>
              <div class="demo-chip-row">
                <button type="button" class="btn btn-secondary btn-sm" data-demo-adm="principal@mce.edu.in">Principal (Full)</button>
                <button type="button" class="btn btn-secondary btn-sm" data-demo-adm="turf@mce.edu.in">Turf Coordinator</button>
                <button type="button" class="btn btn-secondary btn-sm" data-demo-adm="accounts@mce.edu.in">Accounts</button>
              </div>
            </div>
          `
          }
        </div>
      </div>
    `;

    container.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.loginTab = btn.dataset.authTab;
        renderAuthView(db);
      });
    });

    if (isStu) {
      const form = $('student-login-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const stu = MCEStore.authenticateStudent($('stu-ident').value);
          state.sessionType = 'student';
          state.currentUser = stu;
          state.studentScreen = 'home';
          toast(`Welcome back, ${stu.name}`, 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      container.querySelectorAll('[data-demo-stu]').forEach((b) => {
        b.addEventListener('click', () => {
          $('stu-ident').value = b.dataset.demoStu;
          form.dispatchEvent(new Event('submit'));
        });
      });
    } else {
      const form = $('admin-login-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const adm = MCEStore.authenticateAdmin($('adm-email').value);
          state.sessionType = 'admin';
          state.currentUser = adm;
          state.adminTab = adm.role === 'accounts' ? 'payments' : 'overview';
          toast(`Signed in as ${adm.name}`, 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      container.querySelectorAll('[data-demo-adm]').forEach((b) => {
        b.addEventListener('click', () => {
          $('adm-email').value = b.dataset.demoAdm;
          form.dispatchEvent(new Event('submit'));
        });
      });
    }
  }

  /* ---------------- STUDENT VIEW ---------------- */
  function renderStudentView(db) {
    updateBottomNavHighlight();
    const container = $('student-view');
    const stu = state.currentUser;

    if (state.studentScreen === 'home') {
      renderStudentHome(container, db, stu);
    } else if (state.studentScreen === 'slots') {
      renderStudentSlots(container, db, stu);
    } else if (state.studentScreen === 'booking_details') {
      renderBookingDetails(container, db, stu);
    } else if (state.studentScreen === 'payment') {
      renderUPIPayment(container, db, stu);
    } else if (state.studentScreen === 'bookings') {
      renderMyBookings(container, db, stu);
    } else if (state.studentScreen === 'profile') {
      renderStudentProfile(container, db, stu);
    }
  }

  function updateBottomNavHighlight() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const target = btn.dataset.nav;
      const active =
        target === state.studentScreen ||
        (target === 'slots' && (state.studentScreen === 'booking_details' || state.studentScreen === 'payment'));
      btn.classList.toggle('active', active);
    });
  }

  function renderStudentHome(container, db, stu) {
    const todayISO = MCEStore.formatDateISO(new Date());
    const todaySlots = db.slots.filter((s) => s.date === todayISO);
    const nextAvail = todaySlots.find((s) => MCEStore.getSlotVisualStatus(s) === 'available') ||
      db.slots.find((s) => s.date >= todayISO && MCEStore.getSlotVisualStatus(s) === 'available');

    const myUpcoming = db.bookings.filter(
      (b) => b.student_id === stu.student_id && (b.booking_status === 'confirmed' || b.booking_status === 'pending_payment')
    );

    container.innerHTML = `
      <div class="student-container">
        <div class="card hero-card">
          <div class="hero-eyebrow">Mahendra College of Engineering</div>
          <div class="hero-title">${getGreeting()}, ${escapeHtml(stu.name)}</div>
          <div class="hero-sub">Reg No: ${escapeHtml(stu.register_no)} · ${escapeHtml(stu.department)} (${escapeHtml(stu.year)} Yr - Sec ${escapeHtml(stu.section)})</div>
          <div class="hero-next-slot">
            <div>
              <div style="font-size:0.72rem;color:#a7f3d0;font-weight:700;">NEXT AVAILABLE SLOT</div>
              <div style="font-weight:700;font-size:0.95rem;">
                ${nextAvail ? `${formatReadableDate(nextAvail.date)} · ${MCEStore.slotLabel(nextAvail)}` : 'No open slots right now'}
              </div>
            </div>
            <button class="btn btn-secondary btn-sm" id="home-quick-book">Book Turf</button>
          </div>
        </div>

        <div class="card" style="margin-top:14px;">
          <div class="card-header">
            <div class="card-title">Today's Slots (${formatReadableDate(todayISO)})</div>
            <button class="btn btn-secondary btn-sm" id="home-see-all-slots">All Dates</button>
          </div>
          <div class="slot-list">
            ${todaySlots
              .map((s) => {
                const vis = MCEStore.getSlotVisualStatus(s);
                const rem = MCEStore.getSlotRemaining(s);
                return `
                  <div class="slot-item ${vis}">
                    <div>
                      <div class="slot-time">${MCEStore.slotLabel(s)}</div>
                      <div class="slot-meta">${rem} / ${s.capacity} seats left · ₹${s.fee_per_student}/student</div>
                    </div>
                    ${
                      vis === 'available'
                        ? `<button class="btn btn-primary btn-sm" data-pick-slot="${s.slot_id}">Select</button>`
                        : `<span class="status-badge status-${vis}">${vis.toUpperCase()}</span>`
                    }
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>

        <div class="card" style="margin-top:14px;">
          <div class="card-header">
            <div class="card-title">Your Active &amp; Upcoming Bookings</div>
            <button class="btn btn-secondary btn-sm" id="home-go-bookings">View All</button>
          </div>
          ${
            myUpcoming.length === 0
              ? `<p style="font-size:0.88rem;color:var(--text-muted);">No upcoming bookings yet. Tap "Book Turf" to reserve a 90-minute slot.</p>`
              : myUpcoming
                  .slice(0, 3)
                  .map((b) => {
                    const sl = db.slots.find((s) => s.slot_id === b.slot_id);
                    return `
                      <div class="slot-item" style="margin-bottom:8px;">
                        <div>
                          <div class="slot-time">${sl ? `${formatReadableDate(sl.date)} · ${MCEStore.slotLabel(sl)}` : b.slot_id}</div>
                          <div class="slot-meta">${b.booking_id} · ${b.participants} student(s) · ₹${b.total_amount}</div>
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;">
                          <span class="status-badge status-${b.booking_status}">${b.booking_status.replace('_', ' ').toUpperCase()}</span>
                          ${
                            b.booking_status === 'confirmed'
                              ? `<button class="btn btn-primary btn-sm" data-view-pass="${b.booking_id}">QR Pass</button>`
                              : `<button class="btn btn-secondary btn-sm" data-resume-pay="${b.booking_id}">Pay</button>`
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    $('home-quick-book').addEventListener('click', () => {
      state.studentScreen = 'slots';
      renderApp();
    });
    $('home-see-all-slots').addEventListener('click', () => {
      state.studentScreen = 'slots';
      renderApp();
    });
    $('home-go-bookings').addEventListener('click', () => {
      state.studentScreen = 'bookings';
      renderApp();
    });

    container.querySelectorAll('[data-pick-slot]').forEach((btn) => {
      btn.addEventListener('click', () => openBookingDetailsForSlot(btn.dataset.pickSlot));
    });
    container.querySelectorAll('[data-view-pass]').forEach((btn) => {
      btn.addEventListener('click', () => openPassModal(btn.dataset.viewPass));
    });
    container.querySelectorAll('[data-resume-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeBookingId = btn.dataset.resumePay;
        state.paymentQrBookingId = null;
        state.studentScreen = 'payment';
        renderApp();
      });
    });
  }

  function renderStudentSlots(container, db) {
    const today = new Date();
    const dates = [];
    for (let i = 0; i < db.settings.booking_window_days; i++) {
      dates.push(MCEStore.addDaysISO(today, i));
    }
    if (!dates.includes(state.selectedDate)) {
      state.selectedDate = dates[0];
    }

    const daySlots = db.slots.filter((s) => s.date === state.selectedDate);

    container.innerHTML = `
      <div class="student-container">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Select Date &amp; 90-Minute Slot</div>
              <div style="font-size:0.78rem;color:var(--text-muted);">Permitted advance booking window: ${db.settings.booking_window_days} days</div>
            </div>
          </div>

          <div class="date-strip" style="margin-bottom:14px;">
            ${dates
              .map((d) => {
                const dt = new Date(`${d}T00:00:00`);
                const dayName = dt.toLocaleDateString('en-IN', { weekday: 'short' });
                const dayNum = dt.getDate();
                return `
                  <button class="date-chip ${d === state.selectedDate ? 'active' : ''}" data-date="${d}">
                    <div class="date-chip-day">${dayName}</div>
                    <div class="date-chip-num">${dayNum}</div>
                  </button>
                `;
              })
              .join('')}
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <span class="status-badge status-available">Green: Available</span>
            <span class="status-badge status-booked">Red: Booked</span>
            <span class="status-badge status-blocked">Grey: Blocked</span>
            <span class="status-badge status-held">Amber: Payment Hold</span>
          </div>

          <div class="slot-list">
            ${
              daySlots.length === 0
                ? `<p style="font-size:0.88rem;color:var(--text-muted);">No slots configured for ${formatReadableDate(state.selectedDate)}.</p>`
                : daySlots
                    .map((s) => {
                      const vis = MCEStore.getSlotVisualStatus(s);
                      const rem = MCEStore.getSlotRemaining(s);
                      return `
                        <div class="slot-item ${vis}">
                          <div>
                            <div class="slot-time">${MCEStore.slotLabel(s)}</div>
                            <div class="slot-meta">
                              Capacity: ${rem} / ${s.capacity} seats left · ₹${s.fee_per_student}/student
                              ${s.status === 'blocked' && s.block_reason ? ` · <strong>${escapeHtml(s.block_reason)}</strong>` : ''}
                            </div>
                          </div>
                          ${
                            vis === 'available'
                              ? `<button class="btn btn-primary btn-sm" data-pick-slot="${s.slot_id}">Book</button>`
                              : `<span class="status-badge status-${vis}">${vis.toUpperCase()}</span>`
                          }
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDate = btn.dataset.date;
        renderApp();
      });
    });

    container.querySelectorAll('[data-pick-slot]').forEach((btn) => {
      btn.addEventListener('click', () => openBookingDetailsForSlot(btn.dataset.pickSlot));
    });
  }

  function openBookingDetailsForSlot(slotId) {
    state.selectedSlotId = slotId;
    state.participantCount = 1;
    state.memberRegInputs = [state.currentUser.register_no];
    state.rulesAccepted = false;
    state.studentScreen = 'booking_details';
    renderApp();
  }

  function renderMemberStatusHtml(db, reg) {
    const clean = (reg || '').trim();
    if (!clean) {
      return '<span style="color:var(--text-soft);font-size:0.78rem;">Enter MCE Reg No</span>';
    }
    const found = db.students.find((s) => s.register_no === clean);
    if (found && found.status === 'active') {
      return `<span style="color:var(--green);font-size:0.8rem;font-weight:600;">✓ ${escapeHtml(found.name)} (${escapeHtml(found.department)})</span>`;
    }
    return '<span style="color:var(--red);font-size:0.8rem;font-weight:600;">✕ Invalid / Inactive Reg No</span>';
  }

  function renderBookingDetails(container, db, stu) {
    const slot = db.slots.find((s) => s.slot_id === state.selectedSlotId);
    if (!slot) {
      state.studentScreen = 'slots';
      renderApp();
      return;
    }

    const rem = MCEStore.getSlotRemaining(slot);
    const maxAllowed = Math.min(rem, db.settings.max_participants);
    if (maxAllowed < 1) {
      toast('Selected slot has no remaining capacity.', 'error');
      state.studentScreen = 'slots';
      renderApp();
      return;
    }
    if (state.participantCount > maxAllowed) state.participantCount = maxAllowed;
    while (state.memberRegInputs.length < state.participantCount) {
      state.memberRegInputs.push('');
    }
    state.memberRegInputs.length = state.participantCount;

    const total = state.participantCount * slot.fee_per_student;

    container.innerHTML = `
      <div class="student-container">
        <div class="card">
          <div class="card-header">
            <div class="card-title">Screen 4 · Booking Details</div>
            <button class="btn btn-secondary btn-sm" id="back-to-slots">Change Slot</button>
          </div>

          <div class="alert alert-info">
            <strong>Representative:</strong> ${escapeHtml(stu.name)} (${escapeHtml(stu.register_no)}) · ${escapeHtml(stu.department)}<br/>
            <strong>Slot:</strong> ${formatReadableDate(slot.date)} · ${MCEStore.slotLabel(slot)} (${rem} seats available)
          </div>

          <div class="form-group">
            <label class="form-label" for="part-count">Number of Participants (1 to ${maxAllowed})</label>
            <input id="part-count" class="form-control" type="number" min="1" max="${maxAllowed}" value="${state.participantCount}" />
          </div>

          <div class="form-group">
            <label class="form-label">Participant Register Numbers (must be active MCE students)</label>
            <div id="members-list">
              ${state.memberRegInputs
                .map((reg, idx) => {
                  return `
                    <div class="member-row">
                      <input class="form-control member-reg-input" data-idx="${idx}" value="${escapeHtml(reg)}" placeholder="e.g. 611423104002" ${idx === 0 ? 'readonly' : ''} />
                      <div id="member-status-${idx}">${renderMemberStatusHtml(db, reg)}</div>
                      <button type="button" class="btn btn-secondary btn-sm fill-sample-btn" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>Sample</button>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <div class="card" style="background:var(--surface-alt);margin:12px 0;">
            <div class="summary-grid">
              <div class="summary-row"><span>Duration</span><strong>${db.settings.slot_duration_mins} minutes</strong></div>
              <div class="summary-row"><span>Fee per student</span><strong>₹${slot.fee_per_student}</strong></div>
              <div class="summary-row"><span>Participants</span><strong id="summary-participants">${state.participantCount}</strong></div>
              <div class="summary-row total"><span>Total payable (Group UPI)</span><span id="summary-total">₹${total}</span></div>
            </div>
          </div>

          <label class="checkbox-row" style="margin-bottom:14px;">
            <input type="checkbox" id="rules-check" ${state.rulesAccepted ? 'checked' : ''} />
            <span><strong>Confirm MCE Turf Rules:</strong> ${escapeHtml(db.settings.turf_rules)}</span>
          </label>

          <button id="proceed-upi-btn" class="btn btn-primary btn-block">Lock Slot (5-Min Hold) &amp; Proceed to UPI Payment</button>
        </div>
      </div>
    `;

    $('back-to-slots').addEventListener('click', () => {
      state.studentScreen = 'slots';
      renderApp();
    });

    function syncMembersDOM() {
      const latestDb = MCEStore.loadDB();
      while (state.memberRegInputs.length < state.participantCount) {
        state.memberRegInputs.push('');
      }
      state.memberRegInputs.length = state.participantCount;

      const listEl = $('members-list');
      if (listEl) {
        listEl.innerHTML = state.memberRegInputs
          .map((reg, idx) => `
            <div class="member-row">
              <input class="form-control member-reg-input" data-idx="${idx}" value="${escapeHtml(reg)}" placeholder="e.g. 611423104002" ${idx === 0 ? 'readonly' : ''} />
              <div id="member-status-${idx}">${renderMemberStatusHtml(latestDb, reg)}</div>
              <button type="button" class="btn btn-secondary btn-sm fill-sample-btn" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>Sample</button>
            </div>
          `)
          .join('');
        bindMemberRowEvents(latestDb);
      }

      if ($('summary-participants')) $('summary-participants').textContent = String(state.participantCount);
      if ($('summary-total')) $('summary-total').textContent = `₹${state.participantCount * slot.fee_per_student}`;
    }

    function bindMemberRowEvents(currentDb) {
      container.querySelectorAll('.member-reg-input').forEach((inp) => {
        inp.addEventListener('input', () => {
          const idx = parseInt(inp.dataset.idx, 10);
          state.memberRegInputs[idx] = inp.value;
          const badge = $(`member-status-${idx}`);
          if (badge) {
            badge.innerHTML = renderMemberStatusHtml(MCEStore.loadDB(), inp.value);
          }
        });
      });

      container.querySelectorAll('.fill-sample-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.idx, 10);
          const activeList = currentDb.students.filter((s) => s.status === 'active' && !state.memberRegInputs.includes(s.register_no));
          if (activeList.length > 0) {
            state.memberRegInputs[idx] = activeList[0].register_no;
            syncMembersDOM();
          } else {
            toast('No more unused sample students available.', 'info');
          }
        });
      });
    }

    $('part-count').addEventListener('input', (e) => {
      const parsed = parseInt(e.target.value, 10);
      if (Number.isNaN(parsed)) return;
      state.participantCount = Math.max(1, Math.min(maxAllowed, parsed));
      syncMembersDOM();
    });

    $('part-count').addEventListener('change', (e) => {
      const v = Math.max(1, Math.min(maxAllowed, parseInt(e.target.value || '1', 10)));
      state.participantCount = v;
      e.target.value = String(v);
      syncMembersDOM();
    });

    bindMemberRowEvents(db);

    $('rules-check').addEventListener('change', (e) => {
      state.rulesAccepted = e.target.checked;
    });

    $('proceed-upi-btn').addEventListener('click', () => {
      try {
        const members = state.memberRegInputs.map((reg) => ({ register_no: reg }));
        const res = MCEStore.createBookingHold({
          studentId: stu.student_id,
          slotId: slot.slot_id,
          members,
          rulesAccepted: state.rulesAccepted,
          upiMethod: state.selectedUpiApp
        });
        state.activeBookingId = res.booking.booking_id;
        state.paymentQrBookingId = null;
        state.studentScreen = 'payment';
        toast('Slot reserved atomically for 5 minutes. Complete UPI verification.', 'success');
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function renderUPIPayment(container, db) {
    const booking = db.bookings.find((b) => b.booking_id === state.activeBookingId);
    if (!booking) {
      state.studentScreen = 'bookings';
      renderApp();
      return;
    }
    const slot = db.slots.find((s) => s.slot_id === booking.slot_id);
    const payment = db.payments.find((p) => p.booking_id === booking.booking_id);

    const remainingMs = booking.hold_expires_at ? Math.max(0, new Date(booking.hold_expires_at).getTime() - Date.now()) : 0;
    const mins = Math.floor(remainingMs / 60000);
    const secs = Math.floor((remainingMs % 60000) / 1000);
    const timerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const isPending = booking.booking_status === 'pending_payment';
    const isConfirmed = booking.booking_status === 'confirmed';
    const showPaymentQr = isPending && state.paymentQrBookingId === booking.booking_id;
    const upiVpa = (db.settings && db.settings.upi_vpa) || 'mceturf@icici';
    const orderRef = payment ? payment.gateway_order_id : booking.booking_id;
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=MCE%20Turf&tr=${encodeURIComponent(orderRef)}&am=${Number(booking.total_amount).toFixed(2)}&cu=INR`;

    let paymentQrSvg = '';
    if (showPaymentQr) {
      try {
        paymentQrSvg = MCEQR.renderSVG(upiUri, 200);
      } catch (_) {
        paymentQrSvg = `<div style="padding:20px;font-family:monospace;">${escapeHtml(orderRef)}</div>`;
      }
    }

    container.innerHTML = `
      <div class="student-container">
        <div class="card">
          <div class="card-header">
            <div class="card-title">Screen 5 · UPI Payment Gateway</div>
            <span class="status-badge status-${payment ? payment.status : 'pending'}">${(payment ? payment.status : 'pending').toUpperCase()}</span>
          </div>

          ${
            isPending
              ? `
            <div class="hold-banner">
              <div>
                <strong>Temporary Slot Hold Active</strong><br/>
                <span style="font-size:0.78rem;">Slot is NOT confirmed until payment verification succeeds.</span>
              </div>
              <div class="timer-pill" id="hold-countdown">${timerText}</div>
            </div>
          `
              : ''
          }

          <div class="card" style="background:var(--surface-alt);margin-bottom:12px;">
            <div class="summary-grid">
              <div class="summary-row"><span>Booking ID</span><strong>${escapeHtml(booking.booking_id)}</strong></div>
              <div class="summary-row"><span>Booking Status</span><strong id="payment-booking-status">${escapeHtml(booking.booking_status.replace('_', ' ').toUpperCase())}</strong></div>
              <div class="summary-row"><span>Gateway Order ID</span><strong>${escapeHtml(orderRef)}</strong></div>
              <div class="summary-row"><span>Slot</span><strong>${slot ? `${formatReadableDate(slot.date)} · ${MCEStore.slotLabel(slot)}` : '-'}</strong></div>
              <div class="summary-row total"><span>Payable Amount</span><span>₹${booking.total_amount}</span></div>
            </div>
          </div>

          ${
            isConfirmed
              ? `
            <div class="alert alert-success">
              <strong>Payment Verified!</strong> Gateway ID: ${escapeHtml(payment.gateway_payment_id)}. Slot is now confirmed in the database and your QR pass is ready.
            </div>
            <button id="open-pass-now" class="btn btn-primary btn-block" style="margin-bottom:8px;">Open Digital QR Confirmation Pass</button>
            <button id="go-my-bookings" class="btn btn-secondary btn-block">Go to My Bookings</button>
          `
              : showPaymentQr
              ? `
            <div class="alert alert-warn">
              <strong>Step 2 · Scan UPI QR to Pay ₹${booking.total_amount}:</strong> Your slot is only temporarily held. Booking will confirm in the database only after payment verification.
            </div>

            <div class="card" style="background:var(--surface-alt);text-align:center;margin-bottom:12px;">
              <div style="font-size:0.78rem;font-weight:700;color:var(--primary);text-transform:uppercase;">
                ${escapeHtml(state.selectedUpiApp)} · Scan &amp; Pay
              </div>
              <div class="qr-box" id="upi-payment-qr-box">${paymentQrSvg}</div>
              <div style="font-size:0.82rem;color:var(--text-muted);">
                UPI ID: <strong>${escapeHtml(upiVpa)}</strong> · Amount: <strong>₹${booking.total_amount}</strong>
              </div>
              <div style="font-size:0.74rem;color:var(--text-soft);margin-top:4px;word-break:break-all;">
                Order Ref: ${escapeHtml(orderRef)}
              </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
              <button id="pay-verify-success" class="btn btn-primary btn-block">Confirm Payment &amp; Verify Booking</button>
              <button id="pay-simulate-delayed" class="btn btn-secondary btn-block">Check Delayed Gateway Status</button>
              <button id="pay-change-app" class="btn btn-secondary btn-block">Change UPI App</button>
              <button id="pay-simulate-fail" class="btn btn-danger btn-block">Cancel / Payment Failed</button>
            </div>
          `
              : isPending
              ? `
            <div class="alert alert-info">
              <strong>Security Principle:</strong> Clicking pay opens the UPI QR code first. Booking confirms in the database only after payment verification succeeds.
            </div>
            <div class="form-label">Select UPI Checkout App</div>
            <div class="upi-methods">
              ${['UPI (GPay)', 'UPI (PhonePe)', 'UPI (Paytm)', 'UPI ID / BHIM']
                .map(
                  (m) => `<button type="button" class="upi-option ${state.selectedUpiApp === m ? 'active' : ''}" data-upi-app="${m}">${m}</button>`
                )
                .join('')}
            </div>

            <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
              <button id="pay-show-qr" class="btn btn-primary btn-block">Pay ₹${booking.total_amount} &amp; Verify UPI Payment</button>
              <button id="pay-simulate-fail" class="btn btn-danger btn-block">Simulate Payment Failed / Cancelled</button>
            </div>
          `
              : `
            <div class="alert alert-error">
              This payment session is <strong>${booking.booking_status.toUpperCase()}</strong>. Held seats have been released back to the turf pool.
            </div>
            <button id="pay-retry-delayed" class="btn btn-secondary btn-block" style="margin-bottom:8px;">Check Delayed Gateway Status</button>
            <button id="back-slots-after-fail" class="btn btn-primary btn-block">Select Another Slot</button>
          `
          }
        </div>
      </div>
    `;

    container.querySelectorAll('[data-upi-app]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedUpiApp = btn.dataset.upiApp;
        renderUPIPayment(container, MCEStore.loadDB());
      });
    });

    if ($('pay-show-qr')) {
      $('pay-show-qr').addEventListener('click', () => {
        state.paymentQrBookingId = booking.booking_id;
        toast('UPI Payment QR generated. Scan & complete payment, then verify.', 'info');
        renderUPIPayment(container, MCEStore.loadDB());
      });
    }

    if ($('pay-change-app')) {
      $('pay-change-app').addEventListener('click', () => {
        state.paymentQrBookingId = null;
        renderUPIPayment(container, MCEStore.loadDB());
      });
    }

    if ($('pay-verify-success')) {
      $('pay-verify-success').addEventListener('click', () => {
        try {
          MCEStore.resolvePaymentGateway({
            bookingId: booking.booking_id,
            outcome: 'success',
            upiApp: state.selectedUpiApp
          });
          state.paymentQrBookingId = null;
          toast('UPI payment verified! Slot booking confirmed in database.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
          renderApp();
        }
      });
    }

    if ($('pay-simulate-fail')) {
      $('pay-simulate-fail').addEventListener('click', () => {
        try {
          MCEStore.resolvePaymentGateway({
            bookingId: booking.booking_id,
            outcome: 'failed',
            upiApp: state.selectedUpiApp
          });
          state.paymentQrBookingId = null;
          toast('Payment failed. Slot hold released immediately.', 'error');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    if ($('pay-simulate-delayed')) {
      $('pay-simulate-delayed').addEventListener('click', () => {
        toast('Polling gateway order status...', 'info');
        setTimeout(() => {
          try {
            MCEStore.resolvePaymentGateway({
              bookingId: booking.booking_id,
              outcome: 'delayed_success',
              upiApp: state.selectedUpiApp
            });
            state.paymentQrBookingId = null;
            toast('Delayed gateway confirmation received & verified!', 'success');
            renderApp();
          } catch (err) {
            toast(err.message, 'error');
            renderApp();
          }
        }, 900);
      });
    }

    if ($('pay-retry-delayed')) {
      $('pay-retry-delayed').addEventListener('click', () => {
        try {
          MCEStore.resolvePaymentGateway({
            bookingId: booking.booking_id,
            outcome: 'delayed_success',
            upiApp: state.selectedUpiApp
          });
          toast('Delayed payment verified against available capacity!', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
          renderApp();
        }
      });
    }

    if ($('open-pass-now')) {
      $('open-pass-now').addEventListener('click', () => openPassModal(booking.booking_id));
    }
    if ($('go-my-bookings')) {
      $('go-my-bookings').addEventListener('click', () => {
        state.studentScreen = 'bookings';
        renderApp();
      });
    }
    if ($('back-slots-after-fail')) {
      $('back-slots-after-fail').addEventListener('click', () => {
        state.studentScreen = 'slots';
        renderApp();
      });
    }
  }

  function renderMyBookings(container, db, stu) {
    const todayISO = MCEStore.formatDateISO(new Date());
    const mine = db.bookings.filter((b) => b.student_id === stu.student_id);

    const filtered = mine.filter((b) => {
      const slot = db.slots.find((s) => s.slot_id === b.slot_id);
      const isFuture = !slot || slot.date >= todayISO;
      if (state.bookingsFilter === 'upcoming') {
        return isFuture && (b.booking_status === 'confirmed' || b.booking_status === 'pending_payment');
      }
      if (state.bookingsFilter === 'past') {
        return !isFuture && b.booking_status === 'confirmed';
      }
      return b.booking_status === 'cancelled' || b.booking_status === 'failed' || b.booking_status === 'expired';
    });

    container.innerHTML = `
      <div class="student-container">
        <div class="card">
          <div class="card-header">
            <div class="card-title">Screen 6 · My Bookings</div>
            <button class="btn btn-primary btn-sm" id="my-book-new">+ New Booking</button>
          </div>

          <div class="tabs-inline">
            <button class="tab-pill ${state.bookingsFilter === 'upcoming' ? 'active' : ''}" data-bf="upcoming">Upcoming</button>
            <button class="tab-pill ${state.bookingsFilter === 'past' ? 'active' : ''}" data-bf="past">Past</button>
            <button class="tab-pill ${state.bookingsFilter === 'cancelled' ? 'active' : ''}" data-bf="cancelled">Cancelled / Failed</button>
          </div>

          <div class="slot-list">
            ${
              filtered.length === 0
                ? `<p style="font-size:0.88rem;color:var(--text-muted);">No bookings in this category.</p>`
                : filtered
                    .map((b) => {
                      const sl = db.slots.find((s) => s.slot_id === b.slot_id);
                      const pay = db.payments.find((p) => p.booking_id === b.booking_id);
                      return `
                        <div class="card" style="padding:12px;margin:0;border-color:var(--border);">
                          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                            <div>
                              <div class="slot-time">${sl ? `${formatReadableDate(sl.date)} · ${MCEStore.slotLabel(sl)}` : b.slot_id}</div>
                              <div class="slot-meta">ID: ${escapeHtml(b.booking_id)} · ${b.participants} player(s) · ₹${b.total_amount}</div>
                              <div class="slot-meta">Payment: <strong>${pay ? pay.status.toUpperCase() : 'NONE'}</strong> · Refund: <strong>${b.refund_status.toUpperCase()}</strong></div>
                            </div>
                            <span class="status-badge status-${b.booking_status}">${b.booking_status.replace('_', ' ').toUpperCase()}</span>
                          </div>
                          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
                            ${
                              b.booking_status === 'confirmed'
                                ? `<button class="btn btn-primary btn-sm" data-view-pass="${b.booking_id}">View QR Pass</button>
                                   <button class="btn btn-secondary btn-sm" data-stu-cancel="${b.booking_id}">Cancel Booking</button>`
                                : b.booking_status === 'pending_payment'
                                ? `<button class="btn btn-primary btn-sm" data-resume-pay="${b.booking_id}">Complete UPI Payment</button>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    $('my-book-new').addEventListener('click', () => {
      state.studentScreen = 'slots';
      renderApp();
    });
    container.querySelectorAll('[data-bf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bookingsFilter = btn.dataset.bf;
        renderApp();
      });
    });
    container.querySelectorAll('[data-view-pass]').forEach((btn) => {
      btn.addEventListener('click', () => openPassModal(btn.dataset.viewPass));
    });
    container.querySelectorAll('[data-resume-pay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeBookingId = btn.dataset.resumePay;
        state.paymentQrBookingId = null;
        state.studentScreen = 'payment';
        renderApp();
      });
    });
    container.querySelectorAll('[data-stu-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          MCEStore.cancelBookingByStudent(btn.dataset.stuCancel, stu.student_id);
          toast('Booking cancelled. Refund initiated per MCE policy.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderStudentProfile(container, db, stu) {
    const liveCfg = MCEFirebaseAdapter.getConfig();
    container.innerHTML = `
      <div class="student-container">
        <div class="card">
          <div class="card-header">
            <div class="card-title">Verified Student Profile</div>
            <span class="status-badge status-${stu.status}">${stu.status.toUpperCase()}</span>
          </div>
          <div class="summary-grid">
            <div class="summary-row"><span>Name</span><strong>${escapeHtml(stu.name)}</strong></div>
            <div class="summary-row"><span>Register No</span><strong>${escapeHtml(stu.register_no)}</strong></div>
            <div class="summary-row"><span>Department / Year</span><strong>${escapeHtml(stu.department)} · Year ${escapeHtml(stu.year)} (${escapeHtml(stu.section)})</strong></div>
            <div class="summary-row"><span>College Email</span><strong>${escapeHtml(stu.email)}</strong></div>
            <div class="summary-row"><span>Mobile</span><strong>${escapeHtml(stu.mobile)}</strong></div>
          </div>
        </div>

        <div class="card" style="margin-top:14px;">
          <div class="card-title" style="margin-bottom:8px;">Turf Rules &amp; Cancellation Policy</div>
          <p style="font-size:0.84rem;color:var(--text-muted);margin-bottom:8px;">${escapeHtml(db.settings.turf_rules)}</p>
          <p style="font-size:0.84rem;color:var(--text-muted);">${escapeHtml(db.settings.cancellation_policy)}</p>
        </div>

        <div class="card" style="margin-top:14px;">
          <div class="card-title" style="margin-bottom:8px;">App Mode &amp; Install (${escapeHtml(db.settings.app_version)})</div>
          <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:10px;">
            Currently running in <strong>${liveCfg.enabled ? 'Live Firebase + Razorpay' : 'Local Sandbox Engine'}</strong> mode.
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${state.deferredInstallPrompt ? `<button id="install-pwa-btn" class="btn btn-primary btn-sm">Install App on Device</button>` : ''}
            <button id="open-live-cfg-btn" class="btn btn-secondary btn-sm">Configure Firebase / Razorpay</button>
          </div>
        </div>
      </div>
    `;

    if ($('install-pwa-btn')) {
      $('install-pwa-btn').addEventListener('click', async () => {
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        renderApp();
      });
    }
    $('open-live-cfg-btn').addEventListener('click', openLiveConfigModal);
  }

  /* ---------------- ADMIN VIEW ---------------- */
  function renderAdminView(db) {
    const adm = state.currentUser;
    const todayISO = MCEStore.formatDateISO(new Date());

    const todayConfirmed = db.bookings.filter((b) => {
      const s = db.slots.find((sl) => sl.slot_id === b.slot_id);
      return s && s.date === todayISO && b.booking_status === 'confirmed';
    });
    const studentsBookedToday = todayConfirmed.reduce((acc, b) => acc + b.participants, 0);
    const paymentsReceived = db.payments
      .filter((p) => p.status === 'successful')
      .reduce((acc, p) => acc + Number(p.amount), 0);
    const pendingPayments = db.payments.filter((p) => p.status === 'pending').length;

    const canSlots = adm.role === 'principal' || adm.role === 'coordinator';
    const canPayments = adm.role === 'principal' || adm.role === 'accounts';
    const canStudents = adm.role === 'principal';
    const canSettings = adm.role === 'principal';

    const container = $('admin-view');
    container.innerHTML = `
      <div class="card hero-card" style="margin-bottom:16px;">
        <div class="hero-eyebrow">MCE Turf – Admin Console · Role: ${escapeHtml(adm.role.toUpperCase())}</div>
        <div class="hero-title">${escapeHtml(adm.name)}</div>
        <div class="hero-sub">
          ${
            adm.role === 'principal'
              ? 'Full administrative access: slots, students, payments, refunds, settings & audit logs.'
              : adm.role === 'coordinator'
              ? 'Turf Coordinator access: manage slots, block maintenance dates, verify QR passes & mark attendance.'
              : 'Accounts access: verify payment transactions, process refunds & download financial reports.'
          }
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Today's Bookings</div>
          <div class="kpi-value">${todayConfirmed.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Students Booked Today</div>
          <div class="kpi-value">${studentsBookedToday}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Payments Received</div>
          <div class="kpi-value">₹${paymentsReceived}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Payments</div>
          <div class="kpi-value">${pendingPayments}</div>
        </div>
      </div>

      <div class="admin-layout">
        <aside class="admin-sidebar">
          <button class="admin-tab ${state.adminTab === 'overview' ? 'active' : ''}" data-adm-tab="overview">Bookings &amp; Attendance</button>
          ${canSlots ? `<button class="admin-tab ${state.adminTab === 'slots' ? 'active' : ''}" data-adm-tab="slots">Slot Management</button>` : ''}
          ${canPayments ? `<button class="admin-tab ${state.adminTab === 'payments' ? 'active' : ''}" data-adm-tab="payments">Payments, Refunds &amp; Reports</button>` : ''}
          ${canStudents ? `<button class="admin-tab ${state.adminTab === 'students' ? 'active' : ''}" data-adm-tab="students">Student Registry &amp; Access</button>` : ''}
          ${canSettings ? `<button class="admin-tab ${state.adminTab === 'settings' ? 'active' : ''}" data-adm-tab="settings">Settings &amp; Audit Logs</button>` : ''}
        </aside>

        <section id="admin-tab-body"></section>
      </div>
    `;

    container.querySelectorAll('[data-adm-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.admTab;
        renderAdminView(MCEStore.releaseExpiredHolds());
      });
    });

    const body = $('admin-tab-body');
    if (state.adminTab === 'overview') renderAdminOverview(body, db, adm);
    else if (state.adminTab === 'slots' && canSlots) renderAdminSlots(body, db, adm);
    else if (state.adminTab === 'payments' && canPayments) renderAdminPayments(body, db, adm);
    else if (state.adminTab === 'students' && canStudents) renderAdminStudents(body, db, adm);
    else if (state.adminTab === 'settings' && canSettings) renderAdminSettings(body, db, adm);
    else renderAdminOverview(body, db, adm);
  }

  function renderAdminOverview(body, db, adm) {
    const canAttendance = adm.role === 'principal' || adm.role === 'coordinator';
    const canRefund = adm.role === 'principal' || adm.role === 'accounts';

    body.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div class="card-title">All Booking Records &amp; Gate Verification</div>
          <div style="display:flex;gap:8px;align-items:center;">
            <input id="qr-lookup-input" class="form-control" style="max-width:220px;padding:6px 10px;" placeholder="Verify Booking ID..." />
            <button id="qr-lookup-btn" class="btn btn-primary btn-sm">Inspect Pass</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Booking ID</th>
                <th>Student</th>
                <th>Slot</th>
                <th>Seats / Fee</th>
                <th>Status</th>
                <th>Attendance</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${db.bookings
                .map((b) => {
                  const stu = db.students.find((s) => s.student_id === b.student_id);
                  const sl = db.slots.find((s) => s.slot_id === b.slot_id);
                  return `
                    <tr>
                      <td><strong>${escapeHtml(b.booking_id)}</strong></td>
                      <td>${stu ? `${escapeHtml(stu.name)}<br/><small>${escapeHtml(stu.register_no)}</small>` : b.student_id}</td>
                      <td>${sl ? `${formatReadableDate(sl.date)}<br/><small>${MCEStore.slotLabel(sl)}</small>` : b.slot_id}</td>
                      <td>${b.participants} · ₹${b.total_amount}</td>
                      <td>
                        <span class="status-badge status-${b.booking_status}">${b.booking_status.toUpperCase()}</span>
                        ${b.refund_status !== 'none' ? `<br/><span class="status-badge status-${b.refund_status}" style="margin-top:4px;">REFUND: ${b.refund_status.toUpperCase()}</span>` : ''}
                      </td>
                      <td><span class="status-badge status-${b.attendance_status}">${b.attendance_status.replace('_', ' ').toUpperCase()}</span></td>
                      <td>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;">
                          <button class="btn btn-secondary btn-sm" data-view-pass="${b.booking_id}">Pass</button>
                          ${
                            canAttendance && b.booking_status === 'confirmed'
                              ? `<button class="btn btn-primary btn-sm" data-att="${b.booking_id}:checked_in">Check-In</button>
                                 <button class="btn btn-secondary btn-sm" data-att="${b.booking_id}:no_show">No-Show</button>`
                              : ''
                          }
                          ${
                            canRefund && b.booking_status === 'confirmed'
                              ? `<button class="btn btn-danger btn-sm" data-adm-cancel="${b.booking_id}">Cancel</button>`
                              : ''
                          }
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $('qr-lookup-btn').addEventListener('click', () => {
      const id = $('qr-lookup-input').value.trim();
      if (!id) return toast('Enter a Booking ID to verify.', 'error');
      const found = db.bookings.find((b) => b.booking_id.toLowerCase() === id.toLowerCase());
      if (!found) return toast('No matching booking found.', 'error');
      openPassModal(found.booking_id);
    });

    body.querySelectorAll('[data-view-pass]').forEach((btn) => {
      btn.addEventListener('click', () => openPassModal(btn.dataset.viewPass));
    });

    body.querySelectorAll('[data-att]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [bid, status] = btn.dataset.att.split(':');
        try {
          MCEStore.adminMarkAttendance(adm, bid, status);
          toast(`Marked ${bid} as ${status}.`, 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    body.querySelectorAll('[data-adm-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          MCEStore.adminCancelAndRefund(adm, btn.dataset.admCancel, 'cancel_and_initiate');
          toast('Booking cancelled & refund initiated.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderAdminSlots(body, db, adm) {
    const todayISO = MCEStore.formatDateISO(new Date());
    const upcomingSlots = db.slots.filter((s) => s.date >= todayISO);

    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-title" style="margin-bottom:10px;">Create or Edit Slot</div>
        <form id="admin-slot-form" class="form-row">
          <div class="form-group">
            <label class="form-label">Date</label>
            <input name="date" type="date" class="form-control" value="${todayISO}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Max Capacity</label>
            <input name="capacity" type="number" min="1" max="30" class="form-control" value="${db.settings.max_participants}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Start Time</label>
            <input name="start_time" type="time" class="form-control" value="20:30" required />
          </div>
          <div class="form-group">
            <label class="form-label">End Time</label>
            <input name="end_time" type="time" class="form-control" value="22:00" required />
          </div>
          ${
            adm.role === 'principal'
              ? `<div class="form-group">
                   <label class="form-label">Fee per Student (₹)</label>
                   <input name="fee_per_student" type="number" min="1" class="form-control" value="${db.settings.fee_per_student}" required />
                 </div>`
              : ''
          }
          <div class="form-group" style="display:flex;align-items:flex-end;">
            <button type="submit" class="btn btn-primary btn-block">Save Slot</button>
          </div>
        </form>
      </div>

      <div class="card" style="margin-bottom:14px;">
        <div class="card-title" style="margin-bottom:10px;">Block / Unblock Entire Date (College Events &amp; Maintenance)</div>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Target Date</label>
            <input id="block-date-input" type="date" class="form-control" value="${todayISO}" />
          </div>
          <div class="form-group">
            <label class="form-label">Reason (when blocking)</label>
            <input id="block-date-reason" type="text" class="form-control" placeholder="e.g. Annual Sports Day / Turf Maintenance" value="College Event / Maintenance" />
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="block-date-btn" type="button" class="btn btn-danger btn-sm">Block All Slots on Date</button>
          <button id="unblock-date-btn" type="button" class="btn btn-primary btn-sm">Unblock All Slots on Date</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">Daily Slot Schedule &amp; Maintenance Blocks</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Timing</th>
                <th>Booked / Held / Cap</th>
                <th>Fee</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${upcomingSlots
                .map((s) => {
                  const vis = MCEStore.getSlotVisualStatus(s);
                  return `
                    <tr>
                      <td>${formatReadableDate(s.date)}</td>
                      <td>${MCEStore.slotLabel(s)}</td>
                      <td>${s.booked_count} booked / ${s.held_count || 0} held / ${s.capacity}</td>
                      <td>₹${s.fee_per_student}</td>
                      <td>
                        <span class="status-badge status-${vis}">${vis.toUpperCase()}</span>
                        ${s.block_reason ? `<br/><small>${escapeHtml(s.block_reason)}</small>` : ''}
                      </td>
                      <td>
                        <div style="display:flex;gap:4px;flex-wrap:wrap;">
                          <button class="btn btn-secondary btn-sm" data-edit-slot="${s.slot_id}">Edit</button>
                          ${
                            s.status === 'blocked'
                              ? `<button class="btn btn-primary btn-sm" data-unblock-slot="${s.slot_id}">Unblock</button>`
                              : `<button class="btn btn-danger btn-sm" data-block-slot="${s.slot_id}">Block Slot</button>`
                          }
                        </div>
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $('admin-slot-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        MCEStore.adminSaveSlot(adm, {
          date: fd.get('date'),
          start_time: fd.get('start_time'),
          end_time: fd.get('end_time'),
          capacity: Number(fd.get('capacity')),
          fee_per_student: Number(fd.get('fee_per_student') || db.settings.fee_per_student)
        });
        toast('Slot saved.', 'success');
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    $('block-date-btn').addEventListener('click', () => {
      const dateStr = $('block-date-input').value;
      const reason = $('block-date-reason').value.trim();
      try {
        const res = MCEStore.adminToggleDateBlock(adm, dateStr, true, reason);
        toast(
          res.impactedCount > 0
            ? `Blocked ${res.count} slots on ${dateStr}. Warning: ${res.impactedCount} confirmed booking(s) need refund/notification.`
            : `Blocked all ${res.count} slots on ${dateStr}.`,
          res.impactedCount > 0 ? 'error' : 'success'
        );
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    $('unblock-date-btn').addEventListener('click', () => {
      const dateStr = $('block-date-input').value;
      try {
        const res = MCEStore.adminToggleDateBlock(adm, dateStr, false, '');
        toast(`Unblocked ${res.count} slots on ${dateStr}.`, 'success');
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    body.querySelectorAll('[data-edit-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = db.slots.find((s) => s.slot_id === btn.dataset.editSlot);
        if (!slot) return;
        const form = $('admin-slot-form');
        form.elements.date.value = slot.date;
        form.elements.start_time.value = slot.start_time;
        form.elements.end_time.value = slot.end_time;
        form.elements.capacity.value = slot.capacity;
        if (form.elements.fee_per_student) {
          form.elements.fee_per_student.value = slot.fee_per_student;
        }
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast(`Loaded ${slot.date} ${MCEStore.slotLabel(slot)} into form for editing.`, 'info');
      });
    });

    body.querySelectorAll('[data-block-slot]').forEach((btn) => {
      btn.addEventListener('click', () => openBlockSlotModal(adm, btn.dataset.blockSlot));
    });

    body.querySelectorAll('[data-unblock-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          MCEStore.adminToggleSlotBlock(adm, btn.dataset.unblockSlot, false, '');
          toast('Slot unblocked.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderAdminPayments(body, db, adm) {
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-header">
          <div class="card-title">Download Financial &amp; Usage Reports (CSV)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" data-csv="daily">Daily CSV</button>
            <button class="btn btn-secondary btn-sm" data-csv="weekly">Weekly CSV</button>
            <button class="btn btn-secondary btn-sm" data-csv="monthly">Monthly CSV</button>
          </div>
        </div>
        <p style="font-size:0.82rem;color:var(--text-muted);">
          Only Accounts and Principal roles can view payment gateway records, initiate/complete refunds, and export financial reports.
        </p>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">UPI Payment Transactions &amp; Refunds</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Payment ID</th>
                <th>Booking ID</th>
                <th>Gateway Order / Payment</th>
                <th>Method</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${db.payments
                .map((p) => {
                  const bk = db.bookings.find((b) => b.booking_id === p.booking_id);
                  return `
                    <tr>
                      <td>${escapeHtml(p.payment_id)}</td>
                      <td>${escapeHtml(p.booking_id)}</td>
                      <td><small>${escapeHtml(p.gateway_order_id)}<br/>${escapeHtml(p.gateway_payment_id || 'Pending')}</small></td>
                      <td>${escapeHtml(p.method)}</td>
                      <td><strong>₹${p.amount}</strong></td>
                      <td>
                        <span class="status-badge status-${p.status}">${p.status.toUpperCase()}</span>
                        ${bk && bk.refund_status !== 'none' ? `<br/><small>Refund: ${bk.refund_status}</small>` : ''}
                      </td>
                      <td>
                        ${
                          bk && bk.booking_status === 'cancelled' && bk.refund_status === 'initiated'
                            ? `<button class="btn btn-primary btn-sm" data-complete-refund="${bk.booking_id}">Complete Refund</button>`
                            : bk && bk.booking_status === 'confirmed'
                            ? `<button class="btn btn-danger btn-sm" data-adm-cancel="${bk.booking_id}">Cancel &amp; Refund</button>`
                            : '—'
                        }
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    body.querySelectorAll('[data-csv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const range = btn.dataset.csv;
        const csv = MCEStore.buildCSVReport(range);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mce-turf-${range}-report.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast(`Downloaded ${range} CSV report.`, 'success');
      });
    });

    body.querySelectorAll('[data-complete-refund]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          MCEStore.adminCancelAndRefund(adm, btn.dataset.completeRefund, 'complete_refund');
          toast('Refund marked completed.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });

    body.querySelectorAll('[data-adm-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        try {
          MCEStore.adminCancelAndRefund(adm, btn.dataset.admCancel, 'cancel_and_initiate');
          toast('Booking cancelled & refund initiated.', 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderAdminStudents(body, db, adm) {
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-title" style="margin-bottom:8px;">Import Authorised Students from MCE ERP / CSV</div>
        <p style="font-size:0.8rem;color:var(--text-muted);margin-bottom:8px;">
          Paste CSV lines: <code>register_no,name,department,year,section,email,mobile</code>
        </p>
        <textarea id="erp-csv-input" class="form-control" rows="3" placeholder="611423104099,Meenakshi S,CSE,III,B,meenakshi.611423104099@mce.edu.in,9876500011"></textarea>
        <button id="erp-import-btn" class="btn btn-primary btn-sm" style="margin-top:8px;">Import Verified Students</button>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">MCE Student Directory (${db.students.length})</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Register No</th>
                <th>Name &amp; Dept</th>
                <th>Email / Mobile</th>
                <th>Status</th>
                <th>Access Control</th>
              </tr>
            </thead>
            <tbody>
              ${db.students
                .map(
                  (s) => `
                <tr>
                  <td><strong>${escapeHtml(s.register_no)}</strong></td>
                  <td>${escapeHtml(s.name)}<br/><small>${escapeHtml(s.department)} · Yr ${escapeHtml(s.year)}-${escapeHtml(s.section)}</small></td>
                  <td><small>${escapeHtml(s.email)}<br/>${escapeHtml(s.mobile)}</small></td>
                  <td><span class="status-badge status-${s.status}">${s.status.toUpperCase()}</span></td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button class="btn btn-primary btn-sm" data-stu-status="${s.student_id}:active">Activate</button>
                      <button class="btn btn-secondary btn-sm" data-stu-status="${s.student_id}:suspended">Suspend</button>
                      <button class="btn btn-danger btn-sm" data-stu-status="${s.student_id}:deactivated">Deactivate</button>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $('erp-import-btn').addEventListener('click', () => {
      const raw = $('erp-csv-input').value.trim();
      if (!raw) return toast('Paste student CSV lines first.', 'error');
      const rows = raw
        .split(/\r?\n/)
        .map((line) => line.split(','))
        .filter((cols) => cols.length >= 2 && cols[0].trim().toLowerCase() !== 'register_no')
        .map((cols) => ({
          register_no: cols[0],
          name: cols[1],
          department: cols[2] || 'CSE',
          year: cols[3] || 'I',
          section: cols[4] || 'A',
          email: cols[5] || '',
          mobile: cols[6] || ''
        }));
      try {
        const res = MCEStore.adminAddOrImportStudents(adm, rows);
        toast(`Imported ${res.added} student(s), skipped ${res.skipped}.`, 'success');
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    body.querySelectorAll('[data-stu-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [sid, st] = btn.dataset.stuStatus.split(':');
        try {
          MCEStore.adminUpdateStudentStatus(adm, sid, st);
          toast(`Student status updated to ${st}.`, 'success');
          renderApp();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }

  function renderAdminSettings(body, db, adm) {
    body.innerHTML = `
      <div class="card" style="margin-bottom:14px;">
        <div class="card-header">
          <div class="card-title">Operating Rules &amp; Configuration</div>
          <button id="reset-demo-db" class="btn btn-danger btn-sm">Reset Demo Data</button>
        </div>
        <form id="settings-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">Fee per Student (₹)</label>
              <input name="fee_per_student" type="number" min="1" class="form-control" value="${db.settings.fee_per_student}" />
            </div>
            <div class="form-group">
              <label class="form-label">Max Participants per Slot</label>
              <input name="max_participants" type="number" min="1" class="form-control" value="${db.settings.max_participants}" />
            </div>
            <div class="form-group">
              <label class="form-label">Advance Booking Window (Days)</label>
              <input name="booking_window_days" type="number" min="1" max="30" class="form-control" value="${db.settings.booking_window_days}" />
            </div>
            <div class="form-group">
              <label class="form-label">Temp Hold Timer (Minutes)</label>
              <input name="hold_duration_mins" type="number" min="1" max="15" class="form-control" value="${db.settings.hold_duration_mins}" />
            </div>
            <div class="form-group">
              <label class="form-label">Cancel Deadline (Hours before slot)</label>
              <input name="cancellation_deadline_hours" type="number" min="0" class="form-control" value="${db.settings.cancellation_deadline_hours}" />
            </div>
            <div class="form-group">
              <label class="form-label">Merchant UPI ID (for QR Checkout)</label>
              <input name="upi_vpa" type="text" class="form-control" value="${escapeHtml(db.settings.upi_vpa || 'mceturf@icici')}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Cancellation Policy</label>
            <textarea name="cancellation_policy" class="form-control" rows="2">${escapeHtml(db.settings.cancellation_policy)}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label">Turf Rules</label>
            <textarea name="turf_rules" class="form-control" rows="2">${escapeHtml(db.settings.turf_rules)}</textarea>
          </div>
          <button type="submit" class="btn btn-primary">Save Settings</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:10px;">Audit Logs (Latest 30)</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Actor</th>
                <th>Record</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              ${db.audit_logs
                .slice(0, 30)
                .map(
                  (l) => `
                <tr>
                  <td><small>${new Date(l.timestamp).toLocaleString('en-IN')}</small></td>
                  <td><strong>${escapeHtml(l.action)}</strong></td>
                  <td><small>${escapeHtml(l.user_id)} (${escapeHtml(l.user_role)})</small></td>
                  <td><small>${escapeHtml(l.record_id)}</small></td>
                  <td><small>${escapeHtml(l.details)}</small></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $('settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        MCEStore.adminUpdateSettings(adm, Object.fromEntries(fd.entries()));
        toast('App settings saved.', 'success');
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    $('reset-demo-db').addEventListener('click', () => {
      MCEStore.resetDemoDatabase();
      toast('Demo database reset to initial MCE blueprint state.', 'info');
      renderApp();
    });
  }

  /* ---------------- MODALS (QR PASS + LIVE CONFIG) ---------------- */
  function openPassModal(bookingId) {
    const db = MCEStore.loadDB();
    const b = db.bookings.find((bk) => bk.booking_id === bookingId);
    if (!b) return;
    const slot = db.slots.find((s) => s.slot_id === b.slot_id);
    const stu = db.students.find((s) => s.student_id === b.student_id);
    const pay = db.payments.find((p) => p.booking_id === b.booking_id);
    const members = db.booking_members.filter((m) => m.booking_id === b.booking_id);

    const qrPayload = `MCE|${b.booking_id}|${stu ? stu.register_no : ''}|${slot ? slot.date : ''}|${b.participants}`;
    let qrSvg = '';
    try {
      qrSvg = MCEQR.renderSVG(qrPayload, 188);
    } catch (_) {
      qrSvg = `<div style="padding:20px;font-family:monospace;">${escapeHtml(b.booking_id)}</div>`;
    }

    const modal = $('modal-root');
    modal.classList.remove('hidden');
    modal.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-card">
          <div class="card-header">
            <div>
              <div style="font-size:0.72rem;font-weight:700;color:var(--primary);text-transform:uppercase;">Mahendra College of Engineering</div>
              <div class="card-title">Digital Turf Confirmation Pass</div>
            </div>
            <span class="status-badge status-${b.booking_status}">${b.booking_status.toUpperCase()}</span>
          </div>

          <div class="qr-box">${qrSvg}</div>

          <div class="summary-grid" style="margin-top:8px;">
            <div class="summary-row"><span>Booking ID</span><strong>${escapeHtml(b.booking_id)}</strong></div>
            <div class="summary-row"><span>Lead Student</span><strong>${stu ? `${escapeHtml(stu.name)} (${escapeHtml(stu.register_no)})` : '-'}</strong></div>
            <div class="summary-row"><span>Date &amp; Slot</span><strong>${slot ? `${formatReadableDate(slot.date)} · ${MCEStore.slotLabel(slot)}` : '-'}</strong></div>
            <div class="summary-row"><span>Participants</span><strong>${b.participants} student(s)</strong></div>
            <div class="summary-row"><span>Verified Payment</span><strong>₹${b.total_amount} (${pay ? escapeHtml(pay.gateway_payment_id || pay.status) : '-'})</strong></div>
            <div class="summary-row"><span>Attendance</span><strong>${escapeHtml(b.attendance_status.replace('_', ' ').toUpperCase())}</strong></div>
          </div>

          ${
            members.length
              ? `<div style="margin-top:10px;padding:8px;background:var(--surface-alt);border-radius:8px;font-size:0.78rem;">
                   <strong>Registered Players:</strong><br/>
                   ${members.map((m) => `${escapeHtml(m.register_no)} – ${escapeHtml(m.student_name)}`).join('<br/>')}
                 </div>`
              : ''
          }

          <button id="close-modal-btn" class="btn btn-primary btn-block" style="margin-top:14px;">Close Pass</button>
        </div>
      </div>
    `;

    $('close-modal-btn').addEventListener('click', closeModal);
    $('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
  }

  function openLiveConfigModal() {
    const cfg = MCEFirebaseAdapter.getConfig();
    const modal = $('modal-root');
    modal.classList.remove('hidden');
    modal.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-card">
          <div class="card-header">
            <div class="card-title">Firebase &amp; Razorpay Live Config</div>
          </div>
          <p style="font-size:0.8rem;color:var(--text-muted);margin-bottom:10px;">
            Connect your deployed Firebase project and Cloud Functions URL from the <code>firebase/</code> folder when moving from Local Sandbox to production.
          </p>
          <form id="live-cfg-form">
            <label class="checkbox-row" style="margin-bottom:10px;">
              <input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''} />
              <span>Enable Live Firebase + Cloud Functions Mode</span>
            </label>
            <div class="form-group">
              <label class="form-label">Firebase Project ID</label>
              <input name="projectId" class="form-control" value="${escapeHtml(cfg.firebaseConfig.projectId)}" placeholder="mce-turf-prod" />
            </div>
            <div class="form-group">
              <label class="form-label">Firebase Web API Key</label>
              <input name="apiKey" class="form-control" value="${escapeHtml(cfg.firebaseConfig.apiKey)}" placeholder="AIza..." />
            </div>
            <div class="form-group">
              <label class="form-label">Cloud Functions Base URL</label>
              <input name="functionsBaseUrl" class="form-control" value="${escapeHtml(cfg.functionsBaseUrl)}" placeholder="https://asia-south1-mce-turf-prod.cloudfunctions.net" />
            </div>
            <div class="form-group">
              <label class="form-label">Razorpay Key ID (Public Key Only)</label>
              <input name="razorpayKeyId" class="form-control" value="${escapeHtml(cfg.razorpayKeyId)}" placeholder="rzp_live_..." />
            </div>
            <div style="display:flex;gap:8px;">
              <button type="submit" class="btn btn-primary" style="flex:1;">Save Config</button>
              <button type="button" id="close-modal-btn" class="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    `;

    $('close-modal-btn').addEventListener('click', closeModal);
    $('live-cfg-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      MCEFirebaseAdapter.saveConfig({
        enabled: fd.get('enabled') === 'on',
        firebaseConfig: {
          ...cfg.firebaseConfig,
          projectId: fd.get('projectId').trim(),
          apiKey: fd.get('apiKey').trim()
        },
        functionsBaseUrl: fd.get('functionsBaseUrl').trim(),
        razorpayKeyId: fd.get('razorpayKeyId').trim()
      });
      toast('Configuration saved.', 'success');
      closeModal();
      renderApp();
    });
  }

  function openBlockSlotModal(adm, slotId) {
    const db = MCEStore.loadDB();
    const slot = db.slots.find((s) => s.slot_id === slotId);
    if (!slot) return;
    const modal = $('modal-root');
    modal.classList.remove('hidden');
    modal.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-card">
          <div class="card-header">
            <div class="card-title">Block Turf Slot</div>
          </div>
          <p style="font-size:0.84rem;color:var(--text-muted);margin-bottom:12px;">
            ${formatReadableDate(slot.date)} · <strong>${MCEStore.slotLabel(slot)}</strong>
          </p>
          <form id="block-slot-form">
            <div class="form-group">
              <label class="form-label" for="block-reason-input">Reason for Blocking</label>
              <input id="block-reason-input" class="form-control" value="Turf Maintenance" required />
            </div>
            <div style="display:flex;gap:8px;">
              <button type="submit" class="btn btn-danger" style="flex:1;">Confirm Block</button>
              <button type="button" id="close-modal-btn" class="btn btn-secondary">Cancel</button>
            </div>
          </form>
        </div>
      </div>
    `;
    $('close-modal-btn').addEventListener('click', closeModal);
    $('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    $('block-slot-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = $('block-reason-input').value.trim();
      try {
        const res = MCEStore.adminToggleSlotBlock(adm, slotId, true, reason);
        closeModal();
        toast(
          res.impactedCount > 0
            ? `Slot blocked. Warning: ${res.impactedCount} existing confirmed booking(s) need refund/notification.`
            : 'Slot blocked for maintenance/event.',
          res.impactedCount > 0 ? 'error' : 'success'
        );
        renderApp();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  function closeModal() {
    const modal = $('modal-root');
    modal.classList.add('hidden');
    modal.innerHTML = '';
  }

  /* ---------------- BOOTSTRAP & TIMERS ---------------- */
  function startHoldTimerLoop() {
    if (holdTicker) clearInterval(holdTicker);
    holdTicker = setInterval(() => {
      if (state.sessionType === 'student' && state.studentScreen === 'payment' && state.activeBookingId) {
        const db = MCEStore.releaseExpiredHolds();
        const b = db.bookings.find((bk) => bk.booking_id === state.activeBookingId);
        const timerEl = $('hold-countdown');
        if (b && b.booking_status === 'pending_payment' && b.hold_expires_at && timerEl) {
          const rem = Math.max(0, new Date(b.hold_expires_at).getTime() - Date.now());
          const m = Math.floor(rem / 60000);
          const s = Math.floor((rem % 60000) / 1000);
          timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
          if (rem === 0) renderApp();
        } else if (b && b.booking_status === 'expired' && timerEl) {
          renderApp();
        }
      }
    }, 1000);
  }

  function bindGlobalEvents() {
    $('logout-btn').addEventListener('click', () => {
      state.sessionType = null;
      state.currentUser = null;
      state.paymentQrBookingId = null;
      toast('Signed out.', 'info');
      renderApp();
    });

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.sessionType !== 'student') return;
        state.studentScreen = btn.dataset.nav;
        renderApp();
      });
    });

    window.addEventListener('storage', (e) => {
      if (e.key === MCEStore.STORAGE_KEY) renderApp();
    });

    if (MCEStore.SYNC_CHANNEL) {
      MCEStore.SYNC_CHANNEL.addEventListener('message', () => renderApp());
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (state.sessionType === 'student' && state.studentScreen === 'profile') renderApp();
    });

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalEvents();
    startHoldTimerLoop();
    renderApp();
  });
})();

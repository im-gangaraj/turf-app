/* MCE Turf Booking - Core 8-Collection State & Business Logic Engine */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'mce_turf_db_v1';
  const SYNC_CHANNEL = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mce_turf_sync') : null;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateISO(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function addDaysISO(baseDate, offsetDays) {
    const d = new Date(baseDate.getTime());
    d.setDate(d.getDate() + offsetDays);
    return formatDateISO(d);
  }

  function nowISO() {
    return new Date().toISOString();
  }

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
  }

  const DEFAULT_SLOT_TEMPLATES = [
    { start_time: '06:00', end_time: '07:30', label: '6:00 AM - 7:30 AM' },
    { start_time: '07:30', end_time: '09:00', label: '7:30 AM - 9:00 AM' },
    { start_time: '16:00', end_time: '17:30', label: '4:00 PM - 5:30 PM' },
    { start_time: '17:30', end_time: '19:00', label: '5:30 PM - 7:00 PM' },
    { start_time: '19:00', end_time: '20:30', label: '7:00 PM - 8:30 PM' }
  ];

  function createSeedDB() {
    const today = new Date();
    const todayISO = formatDateISO(today);

    const settings = {
      college_name: 'Mahendra College of Engineering',
      app_version: 'MCE Turf v1.0',
      fee_per_student: 5,
      slot_duration_mins: 90,
      max_participants: 14,
      booking_window_days: 7,
      hold_duration_mins: 5,
      cancellation_deadline_hours: 2,
      upi_vpa: 'mceturf@icici',
      cancellation_policy: 'Cancellations allowed up to 2 hours before slot start. Verified UPI refunds are initiated by the MCE Accounts Office within 3-5 working days.',
      turf_rules: 'Wear non-marking sports shoes only. Carry your College ID and QR Booking Pass. Report 10 minutes before slot start. No food, glass bottles, or outside guests permitted.'
    };

    const students = [
      {
        student_id: 'STU-001',
        name: 'Arun Kumar S',
        register_no: '611423104001',
        department: 'CSE',
        year: 'III',
        section: 'A',
        email: 'arun.611423104001@mce.edu.in',
        mobile: '9876543210',
        status: 'active'
      },
      {
        student_id: 'STU-002',
        name: 'Priya Dharshini R',
        register_no: '611423104002',
        department: 'CSE',
        year: 'III',
        section: 'A',
        email: 'priya.611423104002@mce.edu.in',
        mobile: '9876543211',
        status: 'active'
      },
      {
        student_id: 'STU-003',
        name: 'Karthik Raja M',
        register_no: '611423106015',
        department: 'ECE',
        year: 'II',
        section: 'B',
        email: 'karthik.611423106015@mce.edu.in',
        mobile: '9876543212',
        status: 'active'
      },
      {
        student_id: 'STU-004',
        name: 'Vigneshwaran K',
        register_no: '611422114021',
        department: 'MECH',
        year: 'IV',
        section: 'A',
        email: 'vignesh.611422114021@mce.edu.in',
        mobile: '9876543213',
        status: 'active'
      },
      {
        student_id: 'STU-005',
        name: 'Deepakraj P',
        register_no: '611424205008',
        department: 'IT',
        year: 'I',
        section: 'A',
        email: 'deepak.611424205008@mce.edu.in',
        mobile: '9876543214',
        status: 'active'
      },
      {
        student_id: 'STU-006',
        name: 'Santhosh V',
        register_no: '611421105044',
        department: 'EEE',
        year: 'IV',
        section: 'B',
        email: 'santhosh.611421105044@mce.edu.in',
        mobile: '9876543215',
        status: 'suspended'
      }
    ];

    const admins = [
      {
        admin_id: 'ADM-PRINCIPAL',
        name: 'Dr. R. Subramanian (Principal)',
        email: 'principal@mce.edu.in',
        role: 'principal',
        status: 'active'
      },
      {
        admin_id: 'ADM-COORD',
        name: 'Mr. S. Murugan (Turf Coordinator)',
        email: 'turf@mce.edu.in',
        role: 'coordinator',
        status: 'active'
      },
      {
        admin_id: 'ADM-ACCOUNTS',
        name: 'Mrs. K. Lakshmi (Accounts)',
        email: 'accounts@mce.edu.in',
        role: 'accounts',
        status: 'active'
      }
    ];

    const slots = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = addDaysISO(today, d);
      DEFAULT_SLOT_TEMPLATES.forEach((tpl, idx) => {
        const slotId = `SLT-${dateStr}-${tpl.start_time.replace(':', '')}`;
        let booked = 0;
        let status = 'open';
        let blockReason = '';
        // Match illustrative blueprint example on Today: 4:00 PM available, 5:30 PM full/booked
        if (d === 0 && idx === 3) {
          booked = 14;
        } else if (d === 0 && idx === 2) {
          booked = 4;
        } else if (d === 1 && idx === 1) {
          status = 'blocked';
          blockReason = 'Weekly Turf Maintenance';
        }
        slots.push({
          slot_id: slotId,
          date: dateStr,
          start_time: tpl.start_time,
          end_time: tpl.end_time,
          capacity: settings.max_participants,
          booked_count: booked,
          held_count: 0,
          fee_per_student: settings.fee_per_student,
          status,
          block_reason: blockReason
        });
      });
    }

    // Seed two realistic confirmed bookings for Today
    const b1SlotId = `SLT-${todayISO}-1600`;
    const b2SlotId = `SLT-${todayISO}-1730`;
    const bookings = [
      {
        booking_id: `MCE-TRF-${todayISO.replace(/-/g, '')}-1001`,
        slot_id: b1SlotId,
        student_id: 'STU-001',
        participants: 4,
        total_amount: 20,
        booking_status: 'confirmed',
        refund_status: 'none',
        attendance_status: 'pending',
        hold_expires_at: null,
        created_at: nowISO()
      },
      {
        booking_id: `MCE-TRF-${todayISO.replace(/-/g, '')}-1002`,
        slot_id: b2SlotId,
        student_id: 'STU-003',
        participants: 14,
        total_amount: 70,
        booking_status: 'confirmed',
        refund_status: 'none',
        attendance_status: 'checked_in',
        hold_expires_at: null,
        created_at: nowISO()
      }
    ];

    const booking_members = [
      { booking_id: bookings[0].booking_id, register_no: '611423104001', student_name: 'Arun Kumar S' },
      { booking_id: bookings[0].booking_id, register_no: '611423104002', student_name: 'Priya Dharshini R' },
      { booking_id: bookings[0].booking_id, register_no: '611423106015', student_name: 'Karthik Raja M' },
      { booking_id: bookings[0].booking_id, register_no: '611422114021', student_name: 'Vigneshwaran K' },
      { booking_id: bookings[1].booking_id, register_no: '611423106015', student_name: 'Karthik Raja M' }
    ];

    const payments = [
      {
        payment_id: 'PAY-1001',
        booking_id: bookings[0].booking_id,
        gateway_order_id: 'order_MCE_9001',
        gateway_payment_id: 'pay_UPI_881001',
        method: 'UPI (GPay)',
        amount: 20,
        status: 'successful',
        verified_at: nowISO(),
        created_at: nowISO()
      },
      {
        payment_id: 'PAY-1002',
        booking_id: bookings[1].booking_id,
        gateway_order_id: 'order_MCE_9002',
        gateway_payment_id: 'pay_UPI_881002',
        method: 'UPI (PhonePe)',
        amount: 70,
        status: 'successful',
        verified_at: nowISO(),
        created_at: nowISO()
      }
    ];

    const audit_logs = [
      {
        log_id: 'LOG-001',
        action: 'SYSTEM_SEED_INITIALIZED',
        user_id: 'SYSTEM',
        user_role: 'system',
        record_id: 'DB-V1',
        details: 'Initialized 8 Firestore-equivalent collections with MCE rules and 7-day slot window.',
        timestamp: nowISO()
      }
    ];

    return {
      settings,
      students,
      admins,
      slots,
      bookings,
      booking_members,
      payments,
      audit_logs
    };
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.slots) && Array.isArray(parsed.students)) {
          return parsed;
        }
      }
    } catch (_) {
      // ignore parse errors and re-seed
    }
    const seeded = createSeedDB();
    saveDB(seeded, false);
    return seeded;
  }

  function saveDB(db, broadcast = true) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    if (broadcast && SYNC_CHANNEL) {
      try {
        SYNC_CHANNEL.postMessage({ type: 'DB_UPDATED', at: Date.now() });
      } catch (_) {}
    }
  }

  function addAuditLog(db, action, userId, userRole, recordId, details) {
    db.audit_logs.unshift({
      log_id: uid('LOG'),
      action,
      user_id: userId,
      user_role: userRole,
      record_id: recordId,
      details,
      timestamp: nowISO()
    });
    if (db.audit_logs.length > 250) db.audit_logs.length = 250;
  }

  function formatTime12(hhmm) {
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr, 10);
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${mStr} ${suffix}`;
  }

  function slotLabel(slot) {
    return `${formatTime12(slot.start_time)} – ${formatTime12(slot.end_time)}`;
  }

  function getSlotRemaining(slot) {
    return Math.max(0, Number(slot.capacity) - Number(slot.booked_count) - Number(slot.held_count || 0));
  }

  function getSlotVisualStatus(slot) {
    if (slot.status === 'blocked') return 'blocked';
    const remaining = getSlotRemaining(slot);
    if (remaining <= 0) {
      if ((slot.held_count || 0) > 0 && slot.booked_count < slot.capacity) return 'held';
      return 'booked';
    }
    if ((slot.held_count || 0) > 0) return 'available';
    return 'available';
  }

  function releaseExpiredHolds() {
    const db = loadDB();
    const now = Date.now();
    let changed = false;

    for (const b of db.bookings) {
      if (b.booking_status === 'pending_payment' && b.hold_expires_at) {
        if (new Date(b.hold_expires_at).getTime() <= now) {
          b.booking_status = 'expired';
          const slot = db.slots.find((s) => s.slot_id === b.slot_id);
          if (slot) {
            slot.held_count = Math.max(0, (slot.held_count || 0) - b.participants);
          }
          const pay = db.payments.find((p) => p.booking_id === b.booking_id);
          if (pay && pay.status === 'pending') {
            pay.status = 'expired';
          }
          addAuditLog(db, 'HOLD_EXPIRED_RELEASED', 'SYSTEM', 'system', b.booking_id, `Released ${b.participants} held seats for slot ${b.slot_id}.`);
          changed = true;
        }
      }
    }

    if (changed) saveDB(db);
    return db;
  }

  function authenticateStudent(identifier) {
    const clean = (identifier || '').trim().toLowerCase();
    if (!clean) throw new Error('Enter your registered MCE email, mobile number, or register number.');
    const db = releaseExpiredHolds();
    const student = db.students.find(
      (s) =>
        s.email.toLowerCase() === clean ||
        s.mobile.toLowerCase() === clean ||
        s.register_no.toLowerCase() === clean
    );
    if (!student) {
      throw new Error('Access denied: Account not found in the authorized MCE student registry. Public registration is disabled.');
    }
    if (student.status !== 'active') {
      throw new Error(`Account is currently ${student.status.toUpperCase()}. Please contact the MCE Turf Coordinator or Administration.`);
    }
    addAuditLog(db, 'STUDENT_LOGIN', student.student_id, 'student', student.register_no, `Verified login for ${student.name}.`);
    saveDB(db);
    return student;
  }

  function authenticateAdmin(email) {
    const clean = (email || '').trim().toLowerCase();
    const db = releaseExpiredHolds();
    const admin = db.admins.find((a) => a.email.toLowerCase() === clean);
    if (!admin) throw new Error('Unauthorized admin email.');
    if (admin.status !== 'active') throw new Error('Admin account is inactive.');
    addAuditLog(db, 'ADMIN_LOGIN', admin.admin_id, admin.role, admin.admin_id, `Admin session started (${admin.role}).`);
    saveDB(db);
    return admin;
  }

  // Atomic slot lock + booking hold + pending UPI payment order creation
  function createBookingHold({ studentId, slotId, members, rulesAccepted, upiMethod }) {
    if (!rulesAccepted) throw new Error('You must confirm the MCE Turf Rules before proceeding.');
    const db = releaseExpiredHolds();

    const student = db.students.find((s) => s.student_id === studentId);
    if (!student || student.status !== 'active') {
      throw new Error('Only active, verified MCE students can create bookings.');
    }

    const slot = db.slots.find((s) => s.slot_id === slotId);
    if (!slot) throw new Error('Selected slot does not exist.');
    if (slot.status === 'blocked') {
      throw new Error(`This slot is blocked (${slot.block_reason || 'College maintenance/event'}).`);
    }

    // Validate booking window
    const todayStr = formatDateISO(new Date());
    const maxDateStr = addDaysISO(new Date(), db.settings.booking_window_days - 1);
    if (slot.date < todayStr || slot.date > maxDateStr) {
      throw new Error('Selected date is outside the permitted advance booking window.');
    }

    if (!Array.isArray(members) || members.length < 1) {
      throw new Error('At least 1 participant is required.');
    }

    // Validate all participant register numbers against MCE student registry & check duplicates
    const seenRegs = new Set();
    const validatedMembers = [];
    for (const m of members) {
      const reg = (m.register_no || '').trim();
      if (!reg) throw new Error('Every participant must have a valid MCE register number.');
      if (seenRegs.has(reg)) throw new Error(`Duplicate register number detected: ${reg}`);
      seenRegs.add(reg);

      const matched = db.students.find((s) => s.register_no === reg && s.status === 'active');
      if (!matched) {
        throw new Error(`Register number ${reg} is invalid or not an active MCE student.`);
      }
      validatedMembers.push({
        register_no: matched.register_no,
        student_name: matched.name
      });
    }

    const count = validatedMembers.length;
    if (count > db.settings.max_participants) {
      throw new Error(`Maximum ${db.settings.max_participants} participants allowed per booking.`);
    }

    const remaining = getSlotRemaining(slot);
    if (count > remaining) {
      throw new Error(`Slot capacity conflict: Only ${remaining} seat(s) remaining for ${slotLabel(slot)}.`);
    }

    // Atomic update: hold capacity + create booking + booking_members + pending payment
    slot.held_count = (slot.held_count || 0) + count;
    const bookingId = `MCE-TRF-${slot.date.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const totalAmount = count * Number(slot.fee_per_student);
    const expiresAt = new Date(Date.now() + db.settings.hold_duration_mins * 60 * 1000).toISOString();

    const booking = {
      booking_id: bookingId,
      slot_id: slot.slot_id,
      student_id: student.student_id,
      participants: count,
      total_amount: totalAmount,
      booking_status: 'pending_payment',
      refund_status: 'none',
      attendance_status: 'pending',
      hold_expires_at: expiresAt,
      created_at: nowISO()
    };
    db.bookings.unshift(booking);

    for (const vm of validatedMembers) {
      db.booking_members.push({
        booking_id: bookingId,
        register_no: vm.register_no,
        student_name: vm.student_name
      });
    }

    const payment = {
      payment_id: uid('PAY'),
      booking_id: bookingId,
      gateway_order_id: `order_RZP_${Date.now().toString(36).toUpperCase()}`,
      gateway_payment_id: '',
      method: upiMethod || 'UPI Checkout',
      amount: totalAmount,
      status: 'pending',
      verified_at: null,
      created_at: nowISO()
    };
    db.payments.unshift(payment);

    addAuditLog(
      db,
      'SLOT_HOLD_CREATED',
      student.student_id,
      'student',
      bookingId,
      `Atomic 5-min hold for ${count} seat(s) on ${slot.date} (${slotLabel(slot)}), ₹${totalAmount}.`
    );

    saveDB(db);
    return { booking, payment, slot };
  }

  // Simulated / Gateway-Verified Payment Resolution (never trusts screenshot or click alone)
  function resolvePaymentGateway({ bookingId, outcome, upiApp, gatewayPaymentId }) {
    const db = releaseExpiredHolds();
    const booking = db.bookings.find((b) => b.booking_id === bookingId);
    if (!booking) throw new Error('Booking record not found.');
    const payment = db.payments.find((p) => p.booking_id === bookingId);
    if (!payment) throw new Error('Linked payment record missing.');
    const slot = db.slots.find((s) => s.slot_id === booking.slot_id);
    if (!slot) throw new Error('Slot not found.');

    if (booking.booking_status === 'confirmed') {
      return { booking, payment, slot };
    }
    if (booking.booking_status === 'expired' && outcome !== 'delayed_success') {
      throw new Error('Temporary 5-minute hold expired before payment verification. Please select a slot again.');
    }

    if (upiApp) payment.method = upiApp;

    if (outcome === 'success' || outcome === 'delayed_success') {
      // If delayed success arrived after local hold expired, verify slot still has capacity before confirming
      if (booking.booking_status === 'expired') {
        const remaining = getSlotRemaining(slot);
        if (remaining < booking.participants) {
          payment.status = 'successful';
          payment.gateway_payment_id = gatewayPaymentId || `pay_UPI_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
          payment.verified_at = nowISO();
          booking.booking_status = 'cancelled';
          booking.refund_status = 'initiated';
          addAuditLog(
            db,
            'DELAYED_PAYMENT_CONFLICT_REFUND',
            'GATEWAY_WEBHOOK',
            'system',
            bookingId,
            'Delayed UPI payment succeeded after hold expired and slot filled; auto-flagged for refund.'
          );
          saveDB(db);
          throw new Error('Payment succeeded after hold expired and slot is now full. Refund automatically initiated.');
        }
        slot.booked_count += booking.participants;
      } else {
        slot.held_count = Math.max(0, (slot.held_count || 0) - booking.participants);
        slot.booked_count += booking.participants;
      }

      payment.status = 'successful';
      payment.gateway_payment_id = gatewayPaymentId || `pay_UPI_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      payment.verified_at = nowISO();
      booking.booking_status = 'confirmed';
      booking.hold_expires_at = null;

      addAuditLog(
        db,
        'PAYMENT_VERIFIED_CONFIRMED',
        'GATEWAY_WEBHOOK',
        'system',
        bookingId,
        `Verified ${payment.method} payment ${payment.gateway_payment_id} for ₹${payment.amount}. Pass issued.`
      );
    } else {
      // Failed or Cancelled payment releases hold immediately
      if (booking.booking_status === 'pending_payment') {
        slot.held_count = Math.max(0, (slot.held_count || 0) - booking.participants);
      }
      payment.status = 'failed';
      booking.booking_status = 'failed';
      booking.hold_expires_at = null;

      addAuditLog(
        db,
        'PAYMENT_FAILED_HOLD_RELEASED',
        'GATEWAY_WEBHOOK',
        'system',
        bookingId,
        `Payment failed/cancelled for ${bookingId}. Released ${booking.participants} seat(s).`
      );
    }

    saveDB(db);
    return { booking, payment, slot };
  }

  function cancelBookingByStudent(bookingId, studentId) {
    const db = releaseExpiredHolds();
    const booking = db.bookings.find((b) => b.booking_id === bookingId && b.student_id === studentId);
    if (!booking) throw new Error('Booking not found for this student.');
    if (booking.booking_status !== 'confirmed') {
      throw new Error('Only confirmed bookings can be cancelled.');
    }

    const slot = db.slots.find((s) => s.slot_id === booking.slot_id);
    if (slot) {
      const slotStart = new Date(`${slot.date}T${slot.start_time}:00`);
      const diffHours = (slotStart.getTime() - Date.now()) / (1000 * 60 * 60);
      if (diffHours < db.settings.cancellation_deadline_hours) {
        throw new Error(`Cancellation deadline passed (must cancel at least ${db.settings.cancellation_deadline_hours} hours before slot start).`);
      }
      slot.booked_count = Math.max(0, slot.booked_count - booking.participants);
    }

    booking.booking_status = 'cancelled';
    booking.refund_status = 'initiated';
    addAuditLog(db, 'STUDENT_BOOKING_CANCELLED', studentId, 'student', bookingId, 'Student cancelled booking within policy window; refund initiated.');
    saveDB(db);
    return booking;
  }

  // Role permission helper mirroring Admin separation
  function requireAdminRole(admin, allowedRoles) {
    if (!admin || admin.status !== 'active') throw new Error('Active admin session required.');
    if (!allowedRoles.includes(admin.role)) {
      throw new Error(`Permission denied for role "${admin.role}". Required: ${allowedRoles.join(' or ')}.`);
    }
  }

  function adminSaveSlot(admin, { date, start_time, end_time, capacity, fee_per_student }) {
    requireAdminRole(admin, ['principal', 'coordinator']);
    const db = releaseExpiredHolds();
    if (!date || !start_time || !end_time) throw new Error('Date, start time, and end time are required.');
    const existing = db.slots.find((s) => s.date === date && s.start_time === start_time);
    if (existing) {
      if (capacity < existing.booked_count + (existing.held_count || 0)) {
        throw new Error(`Cannot reduce capacity below currently booked/held seats (${existing.booked_count + (existing.held_count || 0)}).`);
      }
      existing.end_time = end_time;
      existing.capacity = Number(capacity);
      if (admin.role === 'principal') {
        existing.fee_per_student = Number(fee_per_student);
      }
      addAuditLog(db, 'SLOT_UPDATED', admin.admin_id, admin.role, existing.slot_id, `Updated slot ${date} ${start_time}-${end_time}, cap=${capacity}.`);
      saveDB(db);
      return existing;
    }

    const newSlot = {
      slot_id: `SLT-${date}-${start_time.replace(':', '')}`,
      date,
      start_time,
      end_time,
      capacity: Number(capacity),
      booked_count: 0,
      held_count: 0,
      fee_per_student: admin.role === 'principal' ? Number(fee_per_student) : db.settings.fee_per_student,
      status: 'open',
      block_reason: ''
    };
    db.slots.push(newSlot);
    db.slots.sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
    addAuditLog(db, 'SLOT_CREATED', admin.admin_id, admin.role, newSlot.slot_id, `Created slot ${date} ${start_time}-${end_time}.`);
    saveDB(db);
    return newSlot;
  }

  function adminToggleSlotBlock(admin, slotId, block, reason) {
    requireAdminRole(admin, ['principal', 'coordinator']);
    const db = releaseExpiredHolds();
    const slot = db.slots.find((s) => s.slot_id === slotId);
    if (!slot) throw new Error('Slot not found.');

    slot.status = block ? 'blocked' : 'open';
    slot.block_reason = block ? (reason || 'Blocked by Turf Coordinator') : '';

    let impactedCount = 0;
    if (block) {
      for (const b of db.bookings) {
        if (b.slot_id === slotId && b.booking_status === 'confirmed') {
          impactedCount++;
        }
      }
    }
    addAuditLog(
      db,
      block ? 'SLOT_BLOCKED' : 'SLOT_UNBLOCKED',
      admin.admin_id,
      admin.role,
      slotId,
      `${block ? 'Blocked' : 'Unblocked'} slot (${slot.date} ${slot.start_time}). Existing confirmed bookings: ${impactedCount}.`
    );
    saveDB(db);
    return { slot, impactedCount };
  }

  function adminToggleDateBlock(admin, dateStr, block, reason) {
    requireAdminRole(admin, ['principal', 'coordinator']);
    const db = releaseExpiredHolds();
    const daySlots = db.slots.filter((s) => s.date === dateStr);
    if (daySlots.length === 0) throw new Error(`No slots found on ${dateStr}.`);

    let impactedCount = 0;
    for (const slot of daySlots) {
      slot.status = block ? 'blocked' : 'open';
      slot.block_reason = block ? (reason || 'Full-day College Event / Maintenance') : '';
      if (block) {
        for (const b of db.bookings) {
          if (b.slot_id === slot.slot_id && b.booking_status === 'confirmed') {
            impactedCount++;
          }
        }
      }
    }

    addAuditLog(
      db,
      block ? 'DATE_BLOCKED' : 'DATE_UNBLOCKED',
      admin.admin_id,
      admin.role,
      dateStr,
      `${block ? 'Blocked' : 'Unblocked'} all ${daySlots.length} slot(s) on ${dateStr}. Impacted confirmed bookings: ${impactedCount}.`
    );
    saveDB(db);
    return { count: daySlots.length, impactedCount };
  }

  function adminMarkAttendance(admin, bookingId, attendanceStatus) {
    requireAdminRole(admin, ['principal', 'coordinator']);
    const db = releaseExpiredHolds();
    const booking = db.bookings.find((b) => b.booking_id === bookingId);
    if (!booking) throw new Error('Booking not found.');
    if (booking.booking_status !== 'confirmed') throw new Error('Only confirmed bookings can be checked in.');
    booking.attendance_status = attendanceStatus;
    addAuditLog(db, 'ATTENDANCE_UPDATED', admin.admin_id, admin.role, bookingId, `Marked attendance as ${attendanceStatus}.`);
    saveDB(db);
    return booking;
  }

  function adminCancelAndRefund(admin, bookingId, actionType) {
    requireAdminRole(admin, ['principal', 'accounts']);
    const db = releaseExpiredHolds();
    const booking = db.bookings.find((b) => b.booking_id === bookingId);
    if (!booking) throw new Error('Booking not found.');
    const slot = db.slots.find((s) => s.slot_id === booking.slot_id);
    const payment = db.payments.find((p) => p.booking_id === bookingId);

    if (actionType === 'cancel_and_initiate') {
      if (booking.booking_status === 'confirmed' && slot) {
        slot.booked_count = Math.max(0, slot.booked_count - booking.participants);
      }
      booking.booking_status = 'cancelled';
      booking.refund_status = payment && payment.status === 'successful' ? 'initiated' : 'none';
      addAuditLog(db, 'ADMIN_BOOKING_CANCELLED', admin.admin_id, admin.role, bookingId, 'Admin cancelled booking and flagged refund if paid.');
    } else if (actionType === 'complete_refund') {
      if (booking.booking_status !== 'cancelled') throw new Error('Booking must be cancelled before completing refund.');
      booking.refund_status = 'refunded';
      if (payment) payment.status = 'refunded';
      addAuditLog(db, 'REFUND_COMPLETED', admin.admin_id, admin.role, bookingId, `Marked ₹${booking.total_amount} refund completed.`);
    }
    saveDB(db);
    return booking;
  }

  function adminUpdateStudentStatus(admin, studentId, status) {
    requireAdminRole(admin, ['principal']);
    const db = releaseExpiredHolds();
    const stu = db.students.find((s) => s.student_id === studentId);
    if (!stu) throw new Error('Student not found.');
    stu.status = status;
    addAuditLog(db, 'STUDENT_STATUS_CHANGED', admin.admin_id, admin.role, stu.register_no, `Set student ${stu.name} status to ${status}.`);
    saveDB(db);
    return stu;
  }

  function adminAddOrImportStudents(admin, rows) {
    requireAdminRole(admin, ['principal']);
    const db = releaseExpiredHolds();
    let added = 0;
    let skipped = 0;
    for (const row of rows) {
      const reg = (row.register_no || '').trim();
      const email = (row.email || '').trim().toLowerCase();
      if (!reg || !row.name) {
        skipped++;
        continue;
      }
      const dup = db.students.find((s) => s.register_no === reg || (email && s.email.toLowerCase() === email));
      if (dup) {
        skipped++;
        continue;
      }
      db.students.push({
        student_id: uid('STU'),
        name: row.name.trim(),
        register_no: reg,
        department: (row.department || 'GEN').trim(),
        year: (row.year || 'I').trim(),
        section: (row.section || 'A').trim(),
        email: email || `${reg}@mce.edu.in`,
        mobile: (row.mobile || '').trim(),
        status: 'active'
      });
      added++;
    }
    addAuditLog(db, 'STUDENTS_IMPORTED', admin.admin_id, admin.role, 'ERP_IMPORT', `Imported ${added} student(s), skipped ${skipped} duplicate/invalid rows.`);
    saveDB(db);
    return { added, skipped };
  }

  function adminUpdateSettings(admin, newSettings) {
    requireAdminRole(admin, ['principal']);
    const db = releaseExpiredHolds();
    db.settings = {
      ...db.settings,
      fee_per_student: Math.max(1, Number(newSettings.fee_per_student)),
      max_participants: Math.max(1, Number(newSettings.max_participants)),
      booking_window_days: Math.max(1, Number(newSettings.booking_window_days)),
      hold_duration_mins: Math.max(1, Number(newSettings.hold_duration_mins)),
      cancellation_deadline_hours: Math.max(0, Number(newSettings.cancellation_deadline_hours)),
      upi_vpa: (newSettings.upi_vpa || db.settings.upi_vpa || 'mceturf@icici').trim(),
      cancellation_policy: newSettings.cancellation_policy || db.settings.cancellation_policy,
      turf_rules: newSettings.turf_rules || db.settings.turf_rules
    };
    // Update future unbooked slots fee & capacity defaults if desired? Keep explicit per-slot, update open future empty slots
    for (const s of db.slots) {
      if (s.booked_count === 0 && (s.held_count || 0) === 0) {
        s.fee_per_student = db.settings.fee_per_student;
        s.capacity = db.settings.max_participants;
      }
    }
    addAuditLog(db, 'SETTINGS_UPDATED', admin.admin_id, admin.role, 'SETTINGS', `Updated fee=₹${db.settings.fee_per_student}, max=${db.settings.max_participants}, window=${db.settings.booking_window_days}d.`);
    saveDB(db);
    return db.settings;
  }

  function buildCSVReport(range) {
    const db = releaseExpiredHolds();
    const now = new Date();
    const todayStr = formatDateISO(now);
    const minDays = range === 'daily' ? 0 : range === 'weekly' ? 6 : 29;
    const minDate = addDaysISO(now, -minDays);

    const headers = [
      'Booking ID',
      'Slot Date',
      'Slot Time',
      'Lead Student',
      'Register No',
      'Department',
      'Participants',
      'Amount (INR)',
      'Booking Status',
      'Payment Status',
      'Gateway Payment ID',
      'Refund Status',
      'Attendance'
    ];

    const rows = [headers.join(',')];
    for (const b of db.bookings) {
      const slot = db.slots.find((s) => s.slot_id === b.slot_id);
      const stu = db.students.find((s) => s.student_id === b.student_id);
      const pay = db.payments.find((p) => p.booking_id === b.booking_id);
      const sDate = slot ? slot.date : '';
      if (range === 'daily' && sDate !== todayStr) continue;
      if (range !== 'daily' && sDate && sDate < minDate) continue;

      const vals = [
        b.booking_id,
        sDate,
        slot ? slotLabel(slot) : '',
        stu ? stu.name : b.student_id,
        stu ? stu.register_no : '',
        stu ? stu.department : '',
        b.participants,
        b.total_amount,
        b.booking_status,
        pay ? pay.status : 'none',
        pay ? pay.gateway_payment_id : '',
        b.refund_status,
        b.attendance_status
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
      rows.push(vals.join(','));
    }
    return rows.join('\n');
  }

  function resetDemoDatabase() {
    const fresh = createSeedDB();
    saveDB(fresh);
    return fresh;
  }

  global.MCEStore = {
    STORAGE_KEY,
    SYNC_CHANNEL,
    formatDateISO,
    addDaysISO,
    formatTime12,
    slotLabel,
    getSlotRemaining,
    getSlotVisualStatus,
    loadDB,
    releaseExpiredHolds,
    authenticateStudent,
    authenticateAdmin,
    createBookingHold,
    resolvePaymentGateway,
    cancelBookingByStudent,
    adminSaveSlot,
    adminToggleSlotBlock,
    adminToggleDateBlock,
    adminMarkAttendance,
    adminCancelAndRefund,
    adminUpdateStudentStatus,
    adminAddOrImportStudents,
    adminUpdateSettings,
    buildCSVReport,
    resetDemoDatabase
  };
})(window);

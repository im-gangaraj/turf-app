const crypto = require('crypto');
const admin = require('firebase-admin');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const Razorpay = require('razorpay');

admin.initializeApp();
const db = admin.firestore();

const RZP_KEY_ID = defineSecret('RAZORPAY_KEY_ID');
const RZP_KEY_SECRET = defineSecret('RAZORPAY_KEY_SECRET');
const RZP_WEBHOOK_SECRET = defineSecret('RAZORPAY_WEBHOOK_SECRET');

function getRazorpayClient() {
  return new Razorpay({
    key_id: RZP_KEY_ID.value(),
    key_secret: RZP_KEY_SECRET.value()
  });
}

/**
 * 1. Atomic Slot Hold + Razorpay Order Creation (5-minute lock)
 */
exports.createBookingHold = onCall(
  { region: 'asia-south1', secrets: [RZP_KEY_ID, RZP_KEY_SECRET] },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Student login required.');
    const uid = request.auth.uid;
    const { slotId, memberRegisterNumbers } = request.data || {};

    if (!slotId || !Array.isArray(memberRegisterNumbers) || memberRegisterNumbers.length < 1) {
      throw new HttpsError('invalid-argument', 'Valid slotId and participant register numbers are required.');
    }

    const uniqueRegs = [...new Set(memberRegisterNumbers.map((r) => String(r).trim()))];
    if (uniqueRegs.length !== memberRegisterNumbers.length) {
      throw new HttpsError('invalid-argument', 'Duplicate register numbers are not allowed.');
    }

    const stuSnap = await db.collection('students').doc(uid).get();
    if (!stuSnap.exists || stuSnap.data().status !== 'active') {
      throw new HttpsError('permission-denied', 'Account is not an active verified MCE student.');
    }

    // Verify all participant register numbers exist and are active
    const memberDocs = [];
    for (const reg of uniqueRegs) {
      const q = await db.collection('students')
        .where('register_no', '==', reg)
        .where('status', '==', 'active')
        .limit(1)
        .get();
      if (q.empty) {
        throw new HttpsError('invalid-argument', `Invalid or inactive MCE register number: ${reg}`);
      }
      memberDocs.push({ register_no: reg, student_name: q.docs[0].data().name });
    }

    const settingsSnap = await db.collection('settings').doc('global').get();
    const settings = settingsSnap.exists ? settingsSnap.data() : { hold_duration_mins: 5, max_participants: 14 };
    const count = memberDocs.length;
    if (count > (settings.max_participants || 14)) {
      throw new HttpsError('invalid-argument', 'Exceeds maximum participants per booking.');
    }

    const bookingRef = db.collection('bookings').doc();
    const bookingId = `MCE-TRF-${bookingRef.id.slice(0, 8).toUpperCase()}`;
    const holdMinutes = settings.hold_duration_mins || 5;
    const holdExpiresAt = admin.firestore.Timestamp.fromMillis(Date.now() + holdMinutes * 60 * 1000);

    let totalAmount = 0;
    await db.runTransaction(async (tx) => {
      const slotRef = db.collection('slots').doc(slotId);
      const slotSnap = await tx.get(slotRef);
      if (!slotSnap.exists) throw new HttpsError('not-found', 'Slot not found.');
      const slot = slotSnap.data();

      if (slot.status === 'blocked') {
        throw new HttpsError('failed-precondition', 'Slot is blocked for maintenance or college event.');
      }
      const remaining = Number(slot.capacity) - Number(slot.booked_count || 0) - Number(slot.held_count || 0);
      if (count > remaining) {
        throw new HttpsError('resource-exhausted', `Only ${Math.max(0, remaining)} seats remaining.`);
      }

      totalAmount = count * Number(slot.fee_per_student);
      tx.update(slotRef, {
        held_count: admin.firestore.FieldValue.increment(count)
      });

      tx.set(bookingRef, {
        booking_id: bookingId,
        slot_id: slotId,
        student_id: uid,
        participants: count,
        total_amount: totalAmount,
        booking_status: 'pending_payment',
        refund_status: 'none',
        attendance_status: 'pending',
        hold_expires_at: holdExpiresAt,
        created_at: admin.firestore.FieldValue.serverTimestamp()
      });

      for (const m of memberDocs) {
        tx.set(db.collection('booking_members').doc(), {
          booking_id: bookingRef.id,
          booking_code: bookingId,
          register_no: m.register_no,
          student_name: m.student_name
        });
      }
    });

    // Create Razorpay Order on backend (amount in paise)
    const rzp = getRazorpayClient();
    const order = await rzp.orders.create({
      amount: totalAmount * 100,
      currency: 'INR',
      receipt: bookingId,
      notes: { bookingDocId: bookingRef.id, studentUid: uid, slotId }
    });

    await db.collection('payments').doc(order.id).set({
      payment_id: order.id,
      booking_id: bookingRef.id,
      booking_code: bookingId,
      gateway_order_id: order.id,
      gateway_payment_id: '',
      amount: totalAmount,
      status: 'pending',
      created_at: admin.firestore.FieldValue.serverTimestamp()
    });

    await db.collection('audit_logs').add({
      action: 'SLOT_HOLD_CREATED',
      user_id: uid,
      record_id: bookingRef.id,
      timestamp: admin.firestore.FieldValue.serverTimestamp()
    });

    return {
      bookingDocId: bookingRef.id,
      bookingId,
      orderId: order.id,
      amountPaise: order.amount,
      currency: order.currency,
      holdExpiresAtMillis: holdExpiresAt.toMillis()
    };
  }
);

/**
 * 2. Verify Razorpay Payment Signature & Confirm Booking Atomically
 */
exports.verifyRazorpayPayment = onCall(
  { region: 'asia-south1', secrets: [RZP_KEY_SECRET] },
  async (request) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Login required.');
    const { bookingDocId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = request.data || {};

    const expectedSig = crypto
      .createHmac('sha256', RZP_KEY_SECRET.value())
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSig !== razorpay_signature) {
      throw new HttpsError('permission-denied', 'Invalid Razorpay payment signature.');
    }

    await confirmBookingTransaction(bookingDocId, razorpay_order_id, razorpay_payment_id);
    return { confirmed: true, bookingDocId, paymentId: razorpay_payment_id };
  }
);

/**
 * 3. Razorpay Webhook (Authoritative asynchronous confirmation for delayed UPI payments)
 */
exports.razorpayWebhook = onRequest(
  { region: 'asia-south1', secrets: [RZP_WEBHOOK_SECRET] },
  async (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', RZP_WEBHOOK_SECRET.value())
      .update(rawBody)
      .digest('hex');

    if (signature !== expected) {
      res.status(401).send('Invalid webhook signature');
      return;
    }

    const event = req.body;
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const entity = event.payload.payment.entity;
      const orderId = entity.order_id;
      const paymentId = entity.id;
      const paySnap = await db.collection('payments').doc(orderId).get();
      if (paySnap.exists) {
        await confirmBookingTransaction(paySnap.data().booking_id, orderId, paymentId);
      }
    }
    res.status(200).json({ ok: true });
  }
);

async function confirmBookingTransaction(bookingDocId, orderId, paymentId) {
  await db.runTransaction(async (tx) => {
    const bookingRef = db.collection('bookings').doc(bookingDocId);
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists) throw new Error('Booking not found');
    const booking = bookingSnap.data();
    if (booking.booking_status === 'confirmed') return;

    const slotRef = db.collection('slots').doc(booking.slot_id);
    const slotSnap = await tx.get(slotRef);
    const slot = slotSnap.data();

    if (booking.booking_status === 'pending_payment') {
      tx.update(slotRef, {
        held_count: admin.firestore.FieldValue.increment(-booking.participants),
        booked_count: admin.firestore.FieldValue.increment(booking.participants)
      });
    } else if (booking.booking_status === 'expired') {
      const remaining = Number(slot.capacity) - Number(slot.booked_count || 0) - Number(slot.held_count || 0);
      if (remaining < booking.participants) {
        tx.update(bookingRef, { booking_status: 'cancelled', refund_status: 'initiated' });
        tx.update(db.collection('payments').doc(orderId), {
          gateway_payment_id: paymentId,
          status: 'successful',
          verified_at: admin.firestore.FieldValue.serverTimestamp()
        });
        return;
      }
      tx.update(slotRef, { booked_count: admin.firestore.FieldValue.increment(booking.participants) });
    }

    tx.update(bookingRef, {
      booking_status: 'confirmed',
      hold_expires_at: null
    });
    tx.update(db.collection('payments').doc(orderId), {
      gateway_payment_id: paymentId,
      status: 'successful',
      verified_at: admin.firestore.FieldValue.serverTimestamp()
    });
    tx.set(db.collection('audit_logs').doc(), {
      action: 'PAYMENT_VERIFIED_CONFIRMED',
      user_id: 'GATEWAY',
      record_id: bookingDocId,
      timestamp: admin.firestore.FieldValue.serverTimestamp()
    });
  });
}

/**
 * 4. Scheduled Hold Expiry Cleanup (runs every 2 minutes)
 */
exports.releaseExpiredHolds = onSchedule(
  { schedule: 'every 2 minutes', region: 'asia-south1' },
  async () => {
    const now = admin.firestore.Timestamp.now();
    const expiredSnap = await db.collection('bookings')
      .where('booking_status', '==', 'pending_payment')
      .where('hold_expires_at', '<=', now)
      .limit(50)
      .get();

    for (const doc of expiredSnap.docs) {
      await db.runTransaction(async (tx) => {
        const bSnap = await tx.get(doc.ref);
        if (!bSnap.exists || bSnap.data().booking_status !== 'pending_payment') return;
        const b = bSnap.data();
        const slotRef = db.collection('slots').doc(b.slot_id);
        tx.update(slotRef, {
          held_count: admin.firestore.FieldValue.increment(-b.participants)
        });
        tx.update(doc.ref, { booking_status: 'expired' });
        tx.set(db.collection('audit_logs').doc(), {
          action: 'HOLD_EXPIRED_RELEASED',
          user_id: 'SYSTEM',
          record_id: doc.id,
          timestamp: admin.firestore.FieldValue.serverTimestamp()
        });
      });
    }
  }
);

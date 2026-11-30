import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  addDaysISO,
  calculateEstimated1RM,
  calculateExpiryDate,
  calculateStreakStats,
  DEFAULT_PLANS,
  diffDaysISO,
  getDayOfWeekKey,
  getEffectiveMembershipStatus,
} from './src/shared/gymLogic';
import type {
  ExpenseCategory,
  GymDatabaseState,
  MemberProfile,
  PaymentKind,
  PaymentMethod,
  PlanDuration,
  SessionUser,
  WorkoutSplitId,
} from './src/shared/types';
import {
  generateRotatingQrToken,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifyQrCheckInCode,
  verifySessionToken,
} from './src/server/security';
import {
  appendAuditLog,
  buildClientPayload,
  getTodayISO,
  loadDatabase,
  nextMemberId,
  nextReceiptNumber,
  saveDatabase,
} from './src/server/store';

interface AuthenticatedRequest extends express.Request {
  sessionUser?: SessionUser;
}

const sseClients = new Set<express.Response>();

function broadcastSync(reason: string): void {
  const payload = JSON.stringify({ reason, timestamp: new Date().toISOString() });
  for (const res of sseClients) {
    try {
      res.write(`event: sync\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function getBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
  return queryToken;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.sessionUser = user;
  next();
}

function requireStaff(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!req.sessionUser || (req.sessionUser.role !== 'owner' && req.sessionUser.role !== 'admin')) {
    res.status(403).json({ error: 'Owner or Staff permissions required' });
    return;
  }
  next();
}

function requireOwner(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
): void {
  if (!req.sessionUser || req.sessionUser.role !== 'owner') {
    res.status(403).json({ error: 'Owner permissions required for this action' });
    return;
  }
  next();
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Ensure DB initializes cleanly on boot
  loadDatabase();

  // Real-time Server-Sent Events stream (authenticated via token)
  app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Login: Members use mobile number; Staff & Owner support mobile number or email/ID
  app.post('/api/auth/login', (req, res) => {
    const rawIdentifier = String(req.body?.identifier ?? req.body?.phone ?? '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const loginAs =
      req.body?.loginAs === 'member' || req.body?.loginAs === 'staff'
        ? (req.body.loginAs as 'member' | 'staff')
        : null;
    const phone = normalizePhone(rawIdentifier);
    const idLower = rawIdentifier.toLowerCase();

    if (!rawIdentifier || !password) {
      res.status(400).json({ error: 'Please enter your login credentials and password.' });
      return;
    }

    const db = loadDatabase();

    if (loginAs !== 'member') {
      const staffMatch = db.staff.find((s) => {
        if (!s.active) return false;
        const phoneMatch = phone.length >= 10 && normalizePhone(s.phone) === phone;
        const emailMatch = Boolean(s.email && s.email.toLowerCase() === idLower);
        const idMatch = s.id.toLowerCase() === idLower;
        return (phoneMatch || emailMatch || idMatch) && verifyPassword(password, s.passwordHash);
      });
      if (staffMatch) {
        const user: SessionUser = {
          id: staffMatch.id,
          name: staffMatch.name,
          phone: staffMatch.phone,
          role: staffMatch.role,
        };
        const token = signSessionToken(user);
        const state = buildClientPayload(db, user);
        res.json({ token, user, state });
        return;
      }
      if (loginAs === 'staff') {
        res.status(401).json({ error: 'Invalid staff phone/email or password.' });
        return;
      }
    }

    if (loginAs === 'member' && rawIdentifier.includes('@')) {
      res.status(400).json({ error: 'Members must sign in using their registered mobile number.' });
      return;
    }

    const memberMatch =
      phone.length >= 10
        ? db.members.find(
            (m) => normalizePhone(m.phone) === phone && verifyPassword(password, m.passwordHash)
          )
        : undefined;
    if (memberMatch) {
      const user: SessionUser = {
        id: memberMatch.id,
        name: memberMatch.fullName,
        phone: memberMatch.phone,
        role: 'member',
      };
      const token = signSessionToken(user);
      const state = buildClientPayload(db, user);
      res.json({ token, user, state });
      return;
    }

    res.status(401).json({
      error:
        loginAs === 'member'
          ? 'Invalid mobile number or password.'
          : 'Invalid phone number or password.',
    });
  });

  // Change password (required on member first login with admin-issued password, or optional later)
  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }

    const db = loadDatabase();
    if (user.role === 'member') {
      const member = db.members.find((m) => m.id === user.id);
      if (!member) {
        res.status(404).json({ error: 'Member account not found.' });
        return;
      }
      if (!member.mustChangePassword) {
        if (!currentPassword || !verifyPassword(currentPassword, member.passwordHash)) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
      } else if (verifyPassword(newPassword, member.passwordHash)) {
        res.status(400).json({
          error: 'Please choose a new personal password different from the temporary password.',
        });
        return;
      }

      member.passwordHash = hashPassword(newPassword);
      member.mustChangePassword = false;
      member.updatedAt = new Date().toISOString();

      appendAuditLog(db, {
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: 'MEMBER_PASSWORD_CHANGED',
        entityType: 'member',
        entityId: member.id,
        entityLabel: `${member.fullName} (${member.id})`,
        previousValue: 'Temporary/previous password',
        newValue: 'Personal password set by member',
      });

      saveDatabase(db);
      broadcastSync('password_changed');
      res.json({ ok: true });
      return;
    }

    const staff = db.staff.find((s) => s.id === user.id);
    if (!staff) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }
    if (!currentPassword || !verifyPassword(currentPassword, staff.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    staff.passwordHash = hashPassword(newPassword);
    saveDatabase(db);
    res.json({ ok: true });
  });

  // Role-scoped full state
  app.get('/api/state', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const payload = buildClientPayload(db, req.sessionUser!);
    if (!payload) {
      res.status(404).json({ error: 'User profile not found' });
      return;
    }
    res.json(payload);
  });

  // Rotating QR code for front desk display
  app.get('/api/qr/current', requireAuth, requireStaff, (_req, res) => {
    const db = loadDatabase();
    const rotating = generateRotatingQrToken(0);
    res.json({
      rotatingCode: rotating.code,
      expiresInSeconds: rotating.expiresInSeconds,
      staticFallbackCode: db.settings.staticFallbackQrCode,
      gymName: db.settings.gymName,
    });
  });

  // QR or Desk Check-in
  app.post('/api/checkin', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();

    const targetMemberId =
      user.role === 'member'
        ? user.id
        : typeof req.body?.memberId === 'string'
        ? req.body.memberId
        : '';
    const method: 'qr' | 'desk_manual' =
      user.role === 'member' ? 'qr' : req.body?.method === 'desk_manual' ? 'desk_manual' : 'qr';
    const qrCode = typeof req.body?.qrCode === 'string' ? req.body.qrCode : '';

    const member = db.members.find((m) => m.id === targetMemberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }

    if (method === 'qr') {
      if (!verifyQrCheckInCode(qrCode, db.settings.staticFallbackQrCode)) {
        res.status(400).json({
          error: 'Invalid or expired gym QR code. Please scan the live front-desk QR.',
        });
        return;
      }
    }

    const effStatus = getEffectiveMembershipStatus(member, todayISO);
    if (effStatus === 'expired') {
      res.status(403).json({
        error: `Membership expired on ${member.currentExpiryDate}. Please renew at the front desk.`,
      });
      return;
    }
    if (effStatus === 'frozen') {
      res.status(403).json({
        error: 'Membership is currently frozen. Please ask staff to resume it before checking in.',
      });
      return;
    }

    const alreadyCheckedIn = db.attendance.some(
      (a) => a.memberId === member.id && a.date === todayISO
    );
    if (alreadyCheckedIn) {
      res.status(409).json({
        error: `${member.fullName} has already checked in today (${todayISO}). Duplicate daily check-ins are prevented.`,
      });
      return;
    }

    const now = new Date();
    db.attendance.push({
      id: `ATT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      memberId: member.id,
      date: todayISO,
      checkInTime: now.toISOString(),
      hourOfDay: now.getHours(),
      method,
      verified: true,
    });

    saveDatabase(db);
    broadcastSync('checkin');

    const memberDates = db.attendance.filter((a) => a.memberId === member.id).map((a) => a.date);
    const stats = calculateStreakStats(
      memberDates,
      member.registrationDate,
      db.holidays.map((h) => h.date),
      todayISO
    );

    res.json({
      ok: true,
      message: `Checked in! Current streak: ${stats.currentStreak} day(s).`,
      stats,
    });
  });

  // Add Member (Owner / Admin)
  app.post('/api/members', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();

    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = normalizePhone(String(req.body?.phone ?? ''));
    const password = String(req.body?.password ?? 'member123').trim() || 'member123';
    const dateOfBirth = String(req.body?.dateOfBirth ?? '1998-01-01').trim();
    const plan = (req.body?.plan as PlanDuration) || 'monthly';
    const registrationDate = String(req.body?.registrationDate ?? todayISO).trim();
    const manualExpiryDate = typeof req.body?.expiryDate === 'string' ? req.body.expiryDate.trim() : '';

    if (!fullName || phone.length < 10) {
      res.status(400).json({ error: 'Full name and a valid 10-digit phone number are required.' });
      return;
    }
    if (
      db.members.some((m) => normalizePhone(m.phone) === phone) ||
      db.staff.some((s) => normalizePhone(s.phone) === phone)
    ) {
      res.status(409).json({ error: 'A user with this phone number already exists.' });
      return;
    }

    const planConfig = db.settings.plans.find((p) => p.id === plan) ?? DEFAULT_PLANS[0];
    const autoExpiry = calculateExpiryDate(registrationDate, plan);
    const finalExpiry = manualExpiryDate || autoExpiry;
    const expiryManuallyEdited = finalExpiry !== autoExpiry;

    if (expiryManuallyEdited && user.role === 'admin' && !db.settings.adminPermissions.canEditExpiryDates) {
      res.status(403).json({ error: 'Owner has restricted staff from manually altering expiry dates.' });
      return;
    }

    const paidAmount = Math.max(0, Number(req.body?.paidAmount ?? planConfig.price));
    const planFee = Math.max(0, Number(req.body?.planFee ?? planConfig.price));
    const pendingAmount = Math.max(0, planFee - paidAmount);
    const advanceCredit = Math.max(0, paidAmount - planFee);
    const paymentMethod = (req.body?.paymentMethod as PaymentMethod) || 'upi';

    const newId = nextMemberId(db);
    const nowISO = new Date().toISOString();

    const newMember: MemberProfile = {
      id: newId,
      fullName,
      phone,
      passwordHash: hashPassword(password),
      dateOfBirth,
      gender: req.body?.gender || 'other',
      heightCm: req.body?.heightCm ? Number(req.body.heightCm) : undefined,
      weightKg: req.body?.weightKg ? Number(req.body.weightKg) : undefined,
      fitnessGoal: typeof req.body?.fitnessGoal === 'string' ? req.body.fitnessGoal.trim() : '',
      profileCompleted: Boolean(req.body?.heightCm && req.body?.weightKg),
      mustChangePassword: true,
      registrationDate,
      currentPlan: plan,
      currentExpiryDate: finalExpiry,
      status: diffDaysISO(todayISO, finalExpiry) < 0 ? 'expired' : 'active',
      pendingFees: pendingAmount,
      advanceCredit,
      referredByMemberId: req.body?.referredByMemberId || undefined,
      referralCode: `${fullName.replace(/[^A-Za-z]/g, '').slice(0, 5).toUpperCase() || 'FIT'}${newId.slice(-4)}`,
      assignedTrainer: typeof req.body?.assignedTrainer === 'string' ? req.body.assignedTrainer.trim() : undefined,
      selectedSplit: (req.body?.selectedSplit as WorkoutSplitId) || 'split_1',
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    const mrId = `MR-${Date.now()}`;
    db.members.push(newMember);
    db.membershipHistory.push({
      id: mrId,
      memberId: newId,
      plan,
      planName: planConfig.label,
      startDate: registrationDate,
      expiryDate: finalExpiry,
      planFee,
      paidAmount,
      pendingAmount,
      status: newMember.status,
      createdAt: nowISO,
      createdBy: user.id,
      notes: expiryManuallyEdited ? `Expiry manually adjusted from ${autoExpiry} to ${finalExpiry}` : undefined,
    });

    if (paidAmount > 0) {
      db.payments.push({
        id: `PAY-${Date.now()}`,
        receiptNumber: nextReceiptNumber(db),
        memberId: newId,
        memberName: fullName,
        membershipRecordId: mrId,
        amount: paidAmount,
        date: registrationDate,
        method: paymentMethod,
        kind: pendingAmount > 0 ? 'partial' : advanceCredit > 0 ? 'advance' : 'full',
        notes: `Initial registration (${planConfig.label})`,
        createdAt: nowISO,
        createdBy: user.id,
        createdByName: user.name,
      });
    }

    if (newMember.heightCm && newMember.weightKg) {
      db.bodyMetrics.push({
        id: `BM-${Date.now()}`,
        memberId: newId,
        date: registrationDate,
        heightCm: newMember.heightCm,
        weightKg: newMember.weightKg,
      });
    }

    // Mark enquiry converted if enquiryId provided
    if (typeof req.body?.enquiryId === 'string' && req.body.enquiryId) {
      const enq = db.enquiries.find((e) => e.id === req.body.enquiryId);
      if (enq) {
        enq.status = 'converted';
        enq.convertedMemberId = newId;
      }
    }

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: expiryManuallyEdited ? 'MEMBER_CREATED_MANUAL_EXPIRY' : 'MEMBER_CREATED',
      entityType: 'member',
      entityId: newId,
      entityLabel: `${fullName} (${newId})`,
      previousValue: 'None',
      newValue: `${planConfig.label} · Reg ${registrationDate} · Expiry ${finalExpiry}${expiryManuallyEdited ? ` (Auto was ${autoExpiry})` : ''}`,
    });

    saveDatabase(db);
    broadcastSync('member_created');
    res.status(201).json({ ok: true, memberId: newId });
  });

  // Update Member (Staff can edit details & dates with audit log; Member can edit permitted personal fitness fields)
  app.patch('/api/members/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const memberId = req.params.id;
    const db = loadDatabase();
    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    if (user.role === 'member' && user.id !== memberId) {
      res.status(403).json({ error: 'You can only update your own profile.' });
      return;
    }

    const prevSnapshot = {
      fullName: member.fullName,
      phone: member.phone,
      registrationDate: member.registrationDate,
      currentExpiryDate: member.currentExpiryDate,
      heightCm: member.heightCm,
      weightKg: member.weightKg,
      selectedSplit: member.selectedSplit,
    };

    if (user.role === 'member') {
      // Permitted member self-service fields
      if (typeof req.body?.dateOfBirth === 'string' && req.body.dateOfBirth) {
        member.dateOfBirth = req.body.dateOfBirth.trim();
      }
      if (typeof req.body?.emergencyContact === 'string') {
        member.emergencyContact = req.body.emergencyContact.trim();
      }
      if (typeof req.body?.address === 'string') {
        member.address = req.body.address.trim();
      }
      if (req.body?.heightCm !== undefined && req.body.heightCm !== '') {
        const h = Number(req.body.heightCm);
        if (!Number.isFinite(h) || h < 80 || h > 260) {
          res.status(400).json({ error: 'Height must be between 80 cm and 260 cm.' });
          return;
        }
        member.heightCm = h;
      }
      if (req.body?.weightKg !== undefined && req.body.weightKg !== '') {
        const w = Number(req.body.weightKg);
        if (!Number.isFinite(w) || w < 25 || w > 300) {
          res.status(400).json({ error: 'Weight must be between 25 kg and 300 kg.' });
          return;
        }
        member.weightKg = w;
      }
      if (typeof req.body?.fitnessGoal === 'string') {
        member.fitnessGoal = req.body.fitnessGoal.trim();
      }
      if (typeof req.body?.selectedSplit === 'string') {
        member.selectedSplit = req.body.selectedSplit as WorkoutSplitId;
      }
      if (req.body?.customSplit && typeof req.body.customSplit === 'object') {
        member.customSplit = req.body.customSplit;
      }
      member.profileCompleted = true;
    } else {
      // Owner or Admin
      if (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) {
        member.fullName = req.body.fullName.trim();
      }
      if (typeof req.body?.phone === 'string' && normalizePhone(req.body.phone).length >= 10) {
        member.phone = normalizePhone(req.body.phone);
      }
      if (typeof req.body?.dateOfBirth === 'string' && req.body.dateOfBirth) {
        member.dateOfBirth = req.body.dateOfBirth.trim();
      }
      if (typeof req.body?.assignedTrainer === 'string') {
        member.assignedTrainer = req.body.assignedTrainer.trim();
      }
      if (typeof req.body?.fitnessGoal === 'string') {
        member.fitnessGoal = req.body.fitnessGoal.trim();
      }
      if (typeof req.body?.emergencyContact === 'string') {
        member.emergencyContact = req.body.emergencyContact.trim();
      }
      if (req.body?.heightCm !== undefined && req.body.heightCm !== '') {
        member.heightCm = Number(req.body.heightCm);
      }
      if (req.body?.weightKg !== undefined && req.body.weightKg !== '') {
        member.weightKg = Number(req.body.weightKg);
      }
      if (typeof req.body?.registrationDate === 'string' && req.body.registrationDate) {
        member.registrationDate = req.body.registrationDate.trim();
      }
      if (typeof req.body?.currentExpiryDate === 'string' && req.body.currentExpiryDate) {
        const nextExp = req.body.currentExpiryDate.trim();
        if (
          nextExp !== member.currentExpiryDate &&
          user.role === 'admin' &&
          !db.settings.adminPermissions.canEditExpiryDates
        ) {
          res.status(403).json({ error: 'Owner has restricted staff from editing expiry dates.' });
          return;
        }
        member.currentExpiryDate = nextExp;
      }
    }

    member.updatedAt = new Date().toISOString();

    // Update BodyMetricLog if height & weight present and changed
    const todayISO = getTodayISO();
    if (
      member.heightCm &&
      member.weightKg &&
      (member.weightKg !== prevSnapshot.weightKg || member.heightCm !== prevSnapshot.heightCm)
    ) {
      const existingToday = db.bodyMetrics.find(
        (b) => b.memberId === member.id && b.date === todayISO
      );
      if (existingToday) {
        existingToday.weightKg = member.weightKg;
        existingToday.heightCm = member.heightCm;
      } else {
        db.bodyMetrics.push({
          id: `BM-${Date.now()}`,
          memberId: member.id,
          date: todayISO,
          weightKg: member.weightKg,
          heightCm: member.heightCm,
        });
      }
    }

    // Record audit logs for key changes
    if (prevSnapshot.currentExpiryDate !== member.currentExpiryDate) {
      appendAuditLog(db, {
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: 'EXPIRY_DATE_EDITED',
        entityType: 'membership',
        entityId: member.id,
        entityLabel: `${member.fullName} (${member.id})`,
        previousValue: prevSnapshot.currentExpiryDate,
        newValue: member.currentExpiryDate,
      });
    } else if (
      prevSnapshot.registrationDate !== member.registrationDate ||
      prevSnapshot.fullName !== member.fullName ||
      prevSnapshot.phone !== member.phone
    ) {
      appendAuditLog(db, {
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        action: 'MEMBER_UPDATED',
        entityType: 'member',
        entityId: member.id,
        entityLabel: `${member.fullName} (${member.id})`,
        previousValue: `${prevSnapshot.fullName} · ${prevSnapshot.phone} · Reg ${prevSnapshot.registrationDate}`,
        newValue: `${member.fullName} · ${member.phone} · Reg ${member.registrationDate}`,
      });
    }

    saveDatabase(db);
    broadcastSync('member_updated');
    res.json({ ok: true });
  });

  // Renew Membership (Preserves all prior membership records and creates a new renewal record)
  app.post('/api/members/:id/renew', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    const plan = (req.body?.plan as PlanDuration) || 'monthly';
    const planConfig = db.settings.plans.find((p) => p.id === plan) ?? DEFAULT_PLANS[0];
    const startDate = String(req.body?.startDate ?? todayISO).trim();
    const autoExpiry = calculateExpiryDate(startDate, plan);
    const manualExpiry = typeof req.body?.expiryDate === 'string' ? req.body.expiryDate.trim() : '';
    const finalExpiry = manualExpiry || autoExpiry;
    const expiryManuallyEdited = finalExpiry !== autoExpiry;

    if (expiryManuallyEdited && user.role === 'admin' && !db.settings.adminPermissions.canEditExpiryDates) {
      res.status(403).json({ error: 'Owner has restricted staff from manually editing expiry dates.' });
      return;
    }

    const planFee = Math.max(0, Number(req.body?.planFee ?? planConfig.price));
    const paidAmount = Math.max(0, Number(req.body?.paidAmount ?? planFee));
    const applyAdvance = Math.min(member.advanceCredit || 0, Math.max(0, planFee - paidAmount));
    const effectivePaid = paidAmount + applyAdvance;
    const newPending = Math.max(0, planFee - effectivePaid);
    const newAdvance = Math.max(0, (member.advanceCredit || 0) - applyAdvance + Math.max(0, paidAmount - planFee));
    const paymentMethod = (req.body?.paymentMethod as PaymentMethod) || 'upi';

    const prevPlan = member.currentPlan;
    const prevExpiry = member.currentExpiryDate;

    const mrId = `MR-${Date.now()}`;
    const nowISO = new Date().toISOString();

    // Preserve previous history; push brand new record
    db.membershipHistory.push({
      id: mrId,
      memberId: member.id,
      plan,
      planName: planConfig.label,
      startDate,
      expiryDate: finalExpiry,
      planFee,
      paidAmount: effectivePaid,
      pendingAmount: newPending,
      status: 'active',
      createdAt: nowISO,
      createdBy: user.id,
      notes: req.body?.notes || (expiryManuallyEdited ? `Manual expiry override (auto ${autoExpiry})` : 'Membership renewal'),
    });

    member.currentPlan = plan;
    member.currentExpiryDate = finalExpiry;
    member.status = 'active';
    member.pendingFees = (member.pendingFees || 0) + newPending;
    member.advanceCredit = newAdvance;
    member.updatedAt = nowISO;

    if (paidAmount > 0) {
      db.payments.push({
        id: `PAY-${Date.now()}`,
        receiptNumber: nextReceiptNumber(db),
        memberId: member.id,
        memberName: member.fullName,
        membershipRecordId: mrId,
        amount: paidAmount,
        date: startDate,
        method: paymentMethod,
        kind: newPending > 0 ? 'partial' : paidAmount > planFee ? 'advance' : 'full',
        notes: `Renewal — ${planConfig.label}`,
        createdAt: nowISO,
        createdBy: user.id,
        createdByName: user.name,
      });
    }

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: expiryManuallyEdited ? 'MEMBER_RENEWAL_MANUAL_EXPIRY' : 'MEMBER_RENEWAL',
      entityType: 'membership',
      entityId: member.id,
      entityLabel: `${member.fullName} (${member.id})`,
      previousValue: `${prevPlan} · Expiry ${prevExpiry}`,
      newValue: `${planConfig.label} · Start ${startDate} · Expiry ${finalExpiry}${expiryManuallyEdited ? ` (Auto ${autoExpiry})` : ''}`,
    });

    saveDatabase(db);
    broadcastSync('member_renewed');
    res.json({ ok: true, expiryDate: finalExpiry });
  });

  // Freeze / Resume membership
  app.post('/api/members/:id/freeze', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    const prevStatus = member.status;
    member.status = 'frozen';
    member.updatedAt = new Date().toISOString();

    const latest = [...db.membershipHistory]
      .filter((mr) => mr.memberId === member.id)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    if (latest) {
      latest.status = 'frozen';
      latest.frozenAt = todayISO;
    }

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'MEMBERSHIP_FROZEN',
      entityType: 'membership',
      entityId: member.id,
      entityLabel: `${member.fullName} (${member.id})`,
      previousValue: prevStatus,
      newValue: `frozen on ${todayISO}`,
    });

    saveDatabase(db);
    broadcastSync('member_frozen');
    res.json({ ok: true });
  });

  app.post('/api/members/:id/resume', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    const latest = [...db.membershipHistory]
      .filter((mr) => mr.memberId === member.id)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];

    let frozenDays = 0;
    if (latest?.frozenAt) {
      frozenDays = Math.max(0, diffDaysISO(latest.frozenAt, todayISO));
      latest.frozenDaysAccumulated = (latest.frozenDaysAccumulated ?? 0) + frozenDays;
      latest.frozenAt = undefined;
      latest.status = 'active';
    }

    const prevExpiry = member.currentExpiryDate;
    if (frozenDays > 0) {
      member.currentExpiryDate = addDaysISO(member.currentExpiryDate, frozenDays);
      if (latest) latest.expiryDate = member.currentExpiryDate;
    }
    member.status = 'active';
    member.updatedAt = new Date().toISOString();

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'MEMBERSHIP_RESUMED',
      entityType: 'membership',
      entityId: member.id,
      entityLabel: `${member.fullName} (${member.id})`,
      previousValue: `frozen · Expiry ${prevExpiry}`,
      newValue: `active · Extended +${frozenDays}d to ${member.currentExpiryDate}`,
    });

    saveDatabase(db);
    broadcastSync('member_resumed');
    res.json({ ok: true, extendedDays: frozenDays, expiryDate: member.currentExpiryDate });
  });

  // Record Payment (Partial / Full / Advance / Dues Clearance)
  app.post('/api/payments', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();

    const memberId = String(req.body?.memberId ?? '');
    const amount = Number(req.body?.amount ?? 0);
    const method = (req.body?.method as PaymentMethod) || 'upi';
    const kind = (req.body?.kind as PaymentKind) || 'dues_clearance';
    const date = String(req.body?.date ?? todayISO).trim();
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }

    const prevPending = member.pendingFees;
    const prevAdvance = member.advanceCredit;

    if (kind === 'advance') {
      member.advanceCredit = (member.advanceCredit || 0) + amount;
    } else {
      const duesCovered = Math.min(member.pendingFees || 0, amount);
      member.pendingFees = Math.max(0, (member.pendingFees || 0) - duesCovered);
      const excess = amount - duesCovered;
      if (excess > 0) {
        member.advanceCredit = (member.advanceCredit || 0) + excess;
      }
    }
    member.updatedAt = new Date().toISOString();

    const receiptNumber = nextReceiptNumber(db);
    const payId = `PAY-${Date.now()}`;
    db.payments.push({
      id: payId,
      receiptNumber,
      memberId: member.id,
      memberName: member.fullName,
      amount,
      date,
      method,
      kind,
      notes,
      createdAt: new Date().toISOString(),
      createdBy: user.id,
      createdByName: user.name,
    });

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'PAYMENT_RECORDED',
      entityType: 'payment',
      entityId: payId,
      entityLabel: `${receiptNumber} · ${member.fullName}`,
      previousValue: `Pending ${prevPending}, Advance ${prevAdvance}`,
      newValue: `+${amount} (${method}, ${kind}) -> Pending ${member.pendingFees}, Advance ${member.advanceCredit}`,
    });

    saveDatabase(db);
    broadcastSync('payment_recorded');
    res.status(201).json({ ok: true, receiptNumber });
  });

  // Reverse Payment (Owner ONLY — never silent deletion)
  app.post('/api/payments/:id/reverse', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const payment = db.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment record not found' });
      return;
    }
    if (payment.reversed) {
      res.status(409).json({ error: 'This payment has already been reversed.' });
      return;
    }
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A reversal reason is required for the audit trail.' });
      return;
    }

    payment.reversed = true;
    payment.reversedAt = new Date().toISOString();
    payment.reversedBy = user.name;
    payment.reversalReason = reason;

    const member = db.members.find((m) => m.id === payment.memberId);
    if (member) {
      if (payment.kind === 'advance') {
        member.advanceCredit = Math.max(0, (member.advanceCredit || 0) - payment.amount);
      } else {
        member.pendingFees = (member.pendingFees || 0) + payment.amount;
      }
    }

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'PAYMENT_REVERSED',
      entityType: 'payment',
      entityId: payment.id,
      entityLabel: `${payment.receiptNumber} · ${payment.memberName}`,
      previousValue: `Active payment ${payment.amount} (${payment.method})`,
      newValue: `REVERSED — Reason: ${reason}`,
    });

    saveDatabase(db);
    broadcastSync('payment_reversed');
    res.json({ ok: true });
  });

  // Expenses
  app.post('/api/expenses', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (user.role === 'admin' && !db.settings.adminPermissions.canManageExpenses) {
      res.status(403).json({ error: 'Owner has restricted staff from adding expenses.' });
      return;
    }
    const todayISO = getTodayISO();
    const title = String(req.body?.title ?? '').trim();
    const amount = Number(req.body?.amount ?? 0);
    const category = (req.body?.category as ExpenseCategory) || 'other';
    const date = String(req.body?.date ?? todayISO).trim();
    const method = (req.body?.method as PaymentMethod) || 'upi';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

    if (!title || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Expense title and positive amount are required.' });
      return;
    }

    const expId = `EXP-${Date.now()}`;
    db.expenses.push({
      id: expId,
      category,
      title,
      amount,
      date,
      method,
      notes,
      createdAt: new Date().toISOString(),
      createdBy: user.id,
      createdByName: user.name,
    });

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'EXPENSE_RECORDED',
      entityType: 'expense',
      entityId: expId,
      entityLabel: `${title} (${category})`,
      previousValue: 'None',
      newValue: `${amount} on ${date} (${method})`,
    });

    saveDatabase(db);
    broadcastSync('expense_recorded');
    res.status(201).json({ ok: true });
  });

  app.post('/api/expenses/:id/reverse', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const expense = db.expenses.find((e) => e.id === req.params.id);
    if (!expense) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }
    if (expense.reversed) {
      res.status(409).json({ error: 'Expense already reversed' });
      return;
    }
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A reversal reason is required.' });
      return;
    }
    expense.reversed = true;
    expense.reversedAt = new Date().toISOString();
    expense.reversedBy = user.name;
    expense.reversalReason = reason;

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'EXPENSE_REVERSED',
      entityType: 'expense',
      entityId: expense.id,
      entityLabel: expense.title,
      previousValue: `Active expense ${expense.amount}`,
      newValue: `REVERSED — Reason: ${reason}`,
    });

    saveDatabase(db);
    broadcastSync('expense_reversed');
    res.json({ ok: true });
  });

  // Member workout log & body metric log
  app.post('/api/workouts/log', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const memberId = user.role === 'member' ? user.id : String(req.body?.memberId ?? '');
    const date = String(req.body?.date ?? todayISO).trim();
    const muscleGroup = String(req.body?.muscleGroup ?? '').trim();
    const completed = Boolean(req.body?.completed);

    if (!memberId || !muscleGroup) {
      res.status(400).json({ error: 'Member and muscle group are required.' });
      return;
    }

    const existing = db.workoutLogs.find((w) => w.memberId === memberId && w.date === date);
    if (existing) {
      existing.completed = completed;
      existing.muscleGroup = muscleGroup;
      existing.notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : existing.notes;
    } else {
      db.workoutLogs.push({
        id: `WL-${Date.now()}`,
        memberId,
        date,
        dayKey: getDayOfWeekKey(date),
        muscleGroup,
        completed,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
      });
    }

    saveDatabase(db);
    broadcastSync('workout_logged');
    res.json({ ok: true });
  });

  app.post('/api/metrics/log', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const memberId = user.role === 'member' ? user.id : String(req.body?.memberId ?? '');
    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    const weightKg = Number(req.body?.weightKg);
    const heightCm = Number(req.body?.heightCm ?? member.heightCm ?? 170);
    const date = String(req.body?.date ?? todayISO).trim();

    if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 300) {
      res.status(400).json({ error: 'Please enter a valid weight in kg (25–300).' });
      return;
    }

    member.weightKg = weightKg;
    if (Number.isFinite(heightCm) && heightCm >= 80 && heightCm <= 260) {
      member.heightCm = heightCm;
    }
    member.updatedAt = new Date().toISOString();

    const existing = db.bodyMetrics.find((b) => b.memberId === memberId && b.date === date);
    if (existing) {
      existing.weightKg = weightKg;
      existing.heightCm = member.heightCm || heightCm;
    } else {
      db.bodyMetrics.push({
        id: `BM-${Date.now()}`,
        memberId,
        date,
        weightKg,
        heightCm: member.heightCm || heightCm,
      });
    }

    saveDatabase(db);
    broadcastSync('metrics_logged');
    res.json({ ok: true });
  });

  // Personal Records (1RM / Strength PRs)
  app.post('/api/prs', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const todayISO = getTodayISO();
    const memberId = user.role === 'member' ? user.id : String(req.body?.memberId ?? '');
    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    const exerciseName = String(req.body?.exerciseName ?? '').trim();
    const muscleGroup = String(req.body?.muscleGroup ?? 'Full Body').trim();
    const weightKg = Number(req.body?.weightKg);
    const reps = Math.round(Number(req.body?.reps));
    const date = String(req.body?.date ?? todayISO).trim();
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined;

    if (!exerciseName || !Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps < 1 || reps > 50) {
      res.status(400).json({ error: 'Valid exercise name, positive weight (kg), and reps (1–50) are required.' });
      return;
    }

    if (!Array.isArray(db.personalRecords)) db.personalRecords = [];
    const estimated1RM = calculateEstimated1RM(weightKg, reps);
    db.personalRecords.unshift({
      id: `PR-${Date.now()}`,
      memberId,
      exerciseName,
      muscleGroup,
      weightKg,
      reps,
      estimated1RM,
      date,
      notes,
    });

    saveDatabase(db);
    broadcastSync('pr_logged');
    res.status(201).json({ ok: true, estimated1RM });
  });

  // Holidays & Announcements
  app.post('/api/holidays', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (user.role === 'admin' && !db.settings.adminPermissions.canManageHolidaysAndAnnouncements) {
      res.status(403).json({ error: 'Owner has restricted staff from managing holidays.' });
      return;
    }
    const date = String(req.body?.date ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    const reason = String(req.body?.reason ?? '').trim();
    const kind =
      req.body?.kind === 'public' || req.body?.kind === 'festival' || req.body?.kind === 'gym'
        ? req.body.kind
        : 'gym';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !title) {
      res.status(400).json({ error: 'Valid holiday date (YYYY-MM-DD) and title are required.' });
      return;
    }

    const holId = `HOL-${Date.now()}`;
    const finalReason = reason || 'Official gym holiday (streaks protected)';
    db.holidays.push({
      id: holId,
      date,
      title,
      reason: finalReason,
      kind,
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });

    // Automatically log an announcement when a holiday is added
    db.announcements.unshift({
      id: `ANN-HOL-${Date.now()}`,
      title: `New Holiday Added: ${title}`,
      message: `The gym will be closed on ${date} (${finalReason}). Member attendance streaks are automatically protected.`,
      category: 'holiday',
      publishDate: getTodayISO(),
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'HOLIDAY_ADDED',
      entityType: 'holiday',
      entityId: holId,
      entityLabel: `${title} (${date})`,
      previousValue: 'Open',
      newValue: `Closed holiday on ${date}`,
    });

    saveDatabase(db);
    broadcastSync('holiday_added');
    res.status(201).json({ ok: true });
  });

  app.delete('/api/holidays/:id', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (user.role === 'admin' && !db.settings.adminPermissions.canManageHolidaysAndAnnouncements) {
      res.status(403).json({ error: 'Owner has restricted staff from managing holidays.' });
      return;
    }
    const idx = db.holidays.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Holiday not found' });
      return;
    }
    const [removed] = db.holidays.splice(idx, 1);

    // Automatically log an announcement when a holiday is removed
    db.announcements.unshift({
      id: `ANN-HOL-DEL-${Date.now()}`,
      title: `Holiday Removed: ${removed.title}`,
      message: `The holiday previously scheduled for ${removed.date} (${removed.title}) has been cancelled. The gym will operate on normal schedule.`,
      category: 'holiday',
      publishDate: getTodayISO(),
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });

    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'HOLIDAY_REMOVED',
      entityType: 'holiday',
      entityId: removed.id,
      entityLabel: `${removed.title} (${removed.date})`,
      previousValue: `Holiday on ${removed.date}`,
      newValue: 'Removed',
    });
    saveDatabase(db);
    broadcastSync('holiday_removed');
    res.json({ ok: true });
  });

  app.post('/api/announcements', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (user.role === 'admin' && !db.settings.adminPermissions.canManageHolidaysAndAnnouncements) {
      res.status(403).json({ error: 'Owner has restricted staff from publishing announcements.' });
      return;
    }
    const title = String(req.body?.title ?? '').trim();
    const message = String(req.body?.message ?? '').trim();
    const category = (req.body?.category as 'notice' | 'holiday' | 'maintenance' | 'event') || 'notice';
    const publishDate = String(req.body?.publishDate ?? getTodayISO()).trim();
    if (!title || !message) {
      res.status(400).json({ error: 'Announcement title and message are required.' });
      return;
    }
    const annId = `ANN-${Date.now()}`;
    db.announcements.unshift({
      id: annId,
      title,
      message,
      category,
      publishDate,
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });
    saveDatabase(db);
    broadcastSync('announcement_added');
    res.status(201).json({ ok: true });
  });

  app.delete('/api/announcements/:id', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (user.role === 'admin' && !db.settings.adminPermissions.canManageHolidaysAndAnnouncements) {
      res.status(403).json({ error: 'Owner has restricted staff from removing announcements.' });
      return;
    }
    db.announcements = db.announcements.filter((a) => a.id !== req.params.id);
    saveDatabase(db);
    broadcastSync('announcement_removed');
    res.json({ ok: true });
  });

  // Gym Tasks
  app.post('/api/tasks', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    const title = String(req.body?.title ?? '').trim();
    const dueDate = String(req.body?.dueDate ?? getTodayISO()).trim();
    if (!title) {
      res.status(400).json({ error: 'Task name is required.' });
      return;
    }
    db.tasks.push({
      id: `TSK-${Date.now()}`,
      title,
      category: req.body?.category || 'reminder',
      dueDate,
      amount: req.body?.amount ? Number(req.body.amount) : undefined,
      status: 'pending',
      notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
      reminderEnabled: req.body?.reminderEnabled !== false,
      createdBy: user.name,
      createdAt: new Date().toISOString(),
    });
    saveDatabase(db);
    broadcastSync('task_added');
    res.status(201).json({ ok: true });
  });

  app.patch('/api/tasks/:id', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const task = db.tasks.find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    if (req.body?.status) {
      task.status = req.body.status;
      task.completedAt = req.body.status === 'completed' ? new Date().toISOString() : undefined;
    }
    if (typeof req.body?.notes === 'string') {
      task.notes = req.body.notes.trim();
    }
    saveDatabase(db);
    broadcastSync('task_updated');
    res.json({ ok: true });
  });

  // Enquiries & Referrals
  app.post('/api/enquiries', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const fullName = String(req.body?.fullName ?? '').trim();
    const phone = normalizePhone(String(req.body?.phone ?? ''));
    if (!fullName || phone.length < 10) {
      res.status(400).json({ error: 'Prospect name and 10-digit phone number are required.' });
      return;
    }
    db.enquiries.unshift({
      id: `ENQ-${Date.now()}`,
      fullName,
      phone,
      interestPlan: (req.body?.interestPlan as PlanDuration) || 'monthly',
      source: req.body?.source || 'walk_in',
      referredByMemberId: req.body?.referredByMemberId || undefined,
      followUpDate: String(req.body?.followUpDate ?? getTodayISO()),
      status: 'new',
      notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : undefined,
      createdAt: new Date().toISOString(),
    });
    saveDatabase(db);
    broadcastSync('enquiry_added');
    res.status(201).json({ ok: true });
  });

  app.patch('/api/enquiries/:id', requireAuth, requireStaff, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const enq = db.enquiries.find((e) => e.id === req.params.id);
    if (!enq) {
      res.status(404).json({ error: 'Enquiry not found' });
      return;
    }
    if (req.body?.status) enq.status = req.body.status;
    if (typeof req.body?.notes === 'string') enq.notes = req.body.notes.trim();
    if (typeof req.body?.followUpDate === 'string') enq.followUpDate = req.body.followUpDate;
    saveDatabase(db);
    broadcastSync('enquiry_updated');
    res.json({ ok: true });
  });

  // Owner Settings, Plans & Staff Restrictions
  app.patch('/api/settings', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const db = loadDatabase();
    if (typeof req.body?.gymName === 'string' && req.body.gymName.trim()) {
      db.settings.gymName = req.body.gymName.trim();
    }
    if (req.body?.maxCapacityPerHour) {
      db.settings.maxCapacityPerHour = Math.max(5, Number(req.body.maxCapacityPerHour));
    }
    if (typeof req.body?.staticFallbackQrCode === 'string' && req.body.staticFallbackQrCode.trim()) {
      db.settings.staticFallbackQrCode = req.body.staticFallbackQrCode.trim().toUpperCase();
    }
    if (req.body?.adminPermissions) {
      db.settings.adminPermissions = {
        ...db.settings.adminPermissions,
        ...req.body.adminPermissions,
      };
    }
    if (Array.isArray(req.body?.plans)) {
      db.settings.plans = req.body.plans;
    }
    appendAuditLog(db, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'settings',
      entityId: 'SETTINGS',
      entityLabel: db.settings.gymName,
      previousValue: 'Prior settings',
      newValue: 'Updated gym/staff/plan settings',
    });
    saveDatabase(db);
    broadcastSync('settings_updated');
    res.json({ ok: true });
  });

  app.post('/api/staff', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const name = String(req.body?.name ?? '').trim();
    const phone = normalizePhone(String(req.body?.phone ?? ''));
    const email = typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim().toLowerCase() : undefined;
    const password = String(req.body?.password ?? 'staff123').trim() || 'staff123';
    if (!name || phone.length < 10) {
      res.status(400).json({ error: 'Staff name and 10-digit phone number are required.' });
      return;
    }
    if (db.staff.some((s) => normalizePhone(s.phone) === phone)) {
      res.status(409).json({ error: 'Staff member with this phone already exists.' });
      return;
    }
    db.staff.push({
      id: `STF-${Date.now()}`,
      name,
      phone,
      email,
      role: 'admin',
      passwordHash: hashPassword(password),
      active: true,
      createdAt: new Date().toISOString(),
    });
    saveDatabase(db);
    broadcastSync('staff_added');
    res.status(201).json({ ok: true });
  });

  app.patch('/api/staff/:id', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const staff = db.staff.find((s) => s.id === req.params.id);
    if (!staff || staff.role === 'owner') {
      res.status(404).json({ error: 'Staff account not found' });
      return;
    }
    if (typeof req.body?.active === 'boolean') staff.active = req.body.active;
    saveDatabase(db);
    broadcastSync('staff_updated');
    res.json({ ok: true });
  });

  // Full JSON Backup & Restore (Owner ONLY)
  app.get('/api/backup', requireAuth, requireOwner, (_req, res) => {
    const db = loadDatabase();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="fitflow-backup-${getTodayISO()}.json"`
    );
    res.send(JSON.stringify(db, null, 2));
  });

  app.post('/api/restore', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const user = req.sessionUser!;
    const incoming = req.body?.backup as GymDatabaseState | undefined;
    if (
      !incoming ||
      !Array.isArray(incoming.members) ||
      !Array.isArray(incoming.staff) ||
      !Array.isArray(incoming.payments) ||
      !incoming.settings
    ) {
      res.status(400).json({ error: 'Invalid FitFlow backup JSON structure.' });
      return;
    }
    appendAuditLog(incoming, {
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      action: 'BACKUP_RESTORED',
      entityType: 'backup',
      entityId: 'FULL_DB',
      entityLabel: 'Database Restore',
      previousValue: 'Previous database state',
      newValue: `Restored ${incoming.members.length} members, ${incoming.payments.length} payments`,
    });
    saveDatabase(incoming);
    broadcastSync('backup_restored');
    res.json({ ok: true });
  });

  // Mount Vite in dev or serve static dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));
  if (isProd) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FitFlow server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FitFlow server:', err);
  process.exit(1);
});

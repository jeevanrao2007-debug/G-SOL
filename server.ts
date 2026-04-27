import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import {
  extractNeedFromText,
  getVolunteerExplanation,
  predictEscalation,
  predictEscalationRisk
} from "./src/lib/server-gemini-service.ts";
import { 
  scoreVolunteer, 
  db,
  collection,
  addDoc,
  serverTimestamp,
  Timestamp,
  doc,
  getDoc,
  runTransaction,
  increment,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  updateDoc
} from "./src/lib/server-utils.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
    };
  }
  return { message: String(error) };
}

function logInfo(event: string, context: Record<string, unknown> = {}) {
  console.log(JSON.stringify({
    level: "info",
    event,
    timestamp: new Date().toISOString(),
    ...context,
  }));
}

function logWarn(event: string, context: Record<string, unknown> = {}) {
  console.warn(JSON.stringify({
    level: "warn",
    event,
    timestamp: new Date().toISOString(),
    ...context,
  }));
}

function logError(event: string, error: unknown, context: Record<string, unknown> = {}) {
  console.error(JSON.stringify({
    level: "error",
    event,
    timestamp: new Date().toISOString(),
    error: serializeError(error),
    ...context,
  }));
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 8080;
  const isProduction = process.env.NODE_ENV === "production";
  const ESCALATION_ASSIGNMENT_TIMEOUT_MINUTES = Number(process.env.ESCALATION_ASSIGNMENT_TIMEOUT_MINUTES) || 15;
  const ESCALATION_SCAN_BATCH_SIZE = Number(process.env.ESCALATION_SCAN_BATCH_SIZE) || 25;
  const ESCALATION_MAX_AI_EVALS_PER_SWEEP = Number(process.env.ESCALATION_MAX_AI_EVALS_PER_SWEEP) || 3;
  const ESCALATION_KEYWORDS = ["critical", "urgent", "life-threatening", "immediate help"];

  app.use(express.json({ limit: "1mb" }));

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      logInfo("request.completed", {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    });
    next();
  });

  app.post("/api/gemini", async (req, res) => {
    try {
      const { action, payload } = req.body || {};

      if (!action) {
        return res.status(400).json({ error: "action is required" });
      }

      switch (action) {
        case "extractNeedFromText": {
          if (!payload?.rawInput) {
            return res.status(400).json({ error: "payload.rawInput is required" });
          }
          const extracted = await extractNeedFromText(payload.rawInput);
          return res.json(extracted);
        }
        case "getVolunteerExplanation": {
          if (!payload?.need || !payload?.volunteer || !payload?.scoreResult) {
            return res.status(400).json({ error: "payload.need, payload.volunteer and payload.scoreResult are required" });
          }
          const explanation = await getVolunteerExplanation(payload.need, payload.volunteer, payload.scoreResult);
          return res.json(explanation);
        }
        case "predictEscalation": {
          if (!payload?.need || typeof payload?.minutesOpen !== "number" || typeof payload?.volunteerCount !== "number") {
            return res.status(400).json({ error: "payload.need, payload.minutesOpen and payload.volunteerCount are required" });
          }
          const prediction = await predictEscalation(payload.need, payload.minutesOpen, payload.volunteerCount);
          return res.json(prediction);
        }
        case "predictEscalationRisk": {
          if (!payload?.text) {
            return res.status(400).json({ error: "payload.text is required" });
          }
          const prediction = await predictEscalationRisk(String(payload.text));
          return res.json(prediction);
        }
        default:
          return res.status(400).json({ error: "Unsupported gemini action" });
      }
    } catch (error) {
      logError("api.gemini.failed", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  function getMinutesOpen(need: any) {
    if (!need?.created_at?.toDate) {
      return 0;
    }
    const createdAt = need.created_at.toDate().getTime();
    return (Date.now() - createdAt) / 60000;
  }

  function findEscalationKeyword(need: any): string | null {
    const haystack = `${need?.raw_input || ""} ${need?.description || ""}`.toLowerCase();
    for (const keyword of ESCALATION_KEYWORDS) {
      if (haystack.includes(keyword)) {
        return keyword;
      }
    }
    return null;
  }

  function evaluateEscalationRules(need: any): string | null {
    const priorityScore = Number(need?.priority_score || 0);
    if (priorityScore > 80) {
      return "Priority score exceeded threshold (>80)";
    }

    const keyword = findEscalationKeyword(need);
    if (keyword) {
      return `Keyword detected: ${keyword}`;
    }

    const timedOutWithoutAssignment =
      need?.status === "open" &&
      !need?.assigned_volunteer_id &&
      getMinutesOpen(need) >= ESCALATION_ASSIGNMENT_TIMEOUT_MINUTES;

    if (timedOutWithoutAssignment) {
      return "No assignment within time threshold";
    }

    return null;
  }

  async function selectNotificationRecipients(maxRecipients = 5): Promise<string[]> {
    const volunteersQuery = query(
      collection(db, "volunteers"),
      where("available", "==", true),
      limit(maxRecipients)
    );
    const volunteers = await getDocs(volunteersQuery);
    return volunteers.docs.map((d) => d.id);
  }

  async function sendSMSNotification(recipients: string[], message: string): Promise<boolean> {
    try {
      if (process.env.ENABLE_SMS_NOTIFICATIONS !== "true") {
        return false;
      }

      // Placeholder hook for Twilio/FCM integration.
      logInfo("sms.notification.placeholder", {
        recipientCount: recipients.length,
        messageLength: message.length,
      });
      return true;
    } catch (error) {
      logError("sms.notification.failed", error, { recipientCount: recipients.length });
      return false;
    }
  }

  async function createNotification({
    needId,
    message,
    recipients,
  }: {
    needId: string;
    message: string;
    recipients?: string[];
  }) {
    const resolvedRecipients = recipients && recipients.length > 0
      ? recipients
      : await selectNotificationRecipients(5);

    const type = "ESCALATION";
    const notificationId = `${type}_${needId}`;
    const notificationRef = doc(db, "notifications", notificationId);

    const result = await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(notificationRef);
      if (existing.exists()) {
        return { created: false };
      }

      transaction.set(notificationRef, {
        id: notificationId,
        needId,
        type,
        message,
        recipients: resolvedRecipients,
        createdAt: serverTimestamp(),
        status: "pending"
      });

      return { created: true };
    });

    if (!result.created) {
      logWarn("Notification skipped (duplicate)", { needId });
      return { created: false };
    }

    logInfo("Notification created", { needId });

    const smsSent = await sendSMSNotification(resolvedRecipients, message);
    if (smsSent) {
      try {
        await updateDoc(notificationRef, { status: "sent" });
      } catch (error) {
        logError("notification.status.update.failed", error, { needId });
      }
    }

    return { created: true };
  }

  async function persistEscalationIfNeeded(needId: string, reason: string) {
    const needRef = doc(db, "needs", needId);
    const escalationRef = doc(db, "escalations", needId);
    const eventRef = doc(collection(db, "event_logs"));

    const escalationResult = await runTransaction(db, async (transaction) => {
      const [needSnap, escalationSnap] = await Promise.all([
        transaction.get(needRef),
        transaction.get(escalationRef),
      ]);

      if (!needSnap.exists()) {
        return { escalated: false, reason: "Need not found" };
      }

      const need = needSnap.data() as any;
      if (need?.status === "resolved") {
        return { escalated: false, reason: "Need already resolved" };
      }

      if (need?.status === "escalated" || escalationSnap.exists()) {
        return { escalated: false, reason: "Need already escalated" };
      }

      transaction.update(needRef, {
        status: "escalated",
        predicted_escalation_reason: reason,
        priority_score: Math.min(Math.max(Number(need?.priority_score || 0) + 30, 0), 100)
      });

      transaction.set(escalationRef, {
        needId,
        reason,
        createdAt: serverTimestamp(),
        status: "active"
      });

      transaction.set(eventRef, {
        type: "PREDICTED_ESCALATION",
        payload: { need_id: needId, reason },
        timestamp: serverTimestamp(),
      });

      return { escalated: true, reason };
    });

    if (escalationResult.escalated) {
      try {
        await createNotification({
          needId,
          message: "Critical need escalated: immediate attention required",
        });
      } catch (error) {
        logError("notification.create.failed", error, { needId });
      }
    }

    return escalationResult;
  }

  async function evaluateNeedForEscalation(
    needId: string,
    options: { allowGemini?: boolean; needData?: any } = {}
  ): Promise<{ escalated: boolean; reason: string; aiEvaluated: boolean }> {
    const { allowGemini = true, needData } = options;
    const need = needData || await (async () => {
      const snap = await getDoc(doc(db, "needs", needId));
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() };
    })();

    if (!need) {
      logWarn("Escalation skipped", { needId, reason: "Need not found" });
      return { escalated: false, reason: "Need not found", aiEvaluated: false };
    }

    if (need.status === "resolved" || need.status === "escalated") {
      const reason = `Need already ${need.status}`;
      logWarn("Escalation skipped", { needId, reason });
      return { escalated: false, reason, aiEvaluated: false };
    }

    let reason = evaluateEscalationRules(need);
    let aiEvaluated = false;

    if (!reason && allowGemini) {
      const text = `${need.raw_input || ""}\n${need.description || ""}`.trim();
      if (text) {
        aiEvaluated = true;
        try {
          const prediction = await predictEscalationRisk(text);
          if (prediction.risk === "high") {
            reason = "Gemini predicted high urgency";
          }
        } catch (error) {
          logError("worker.escalation.geminiRisk.failed", error, { needId });
        }
      }
    }

    if (!reason) {
      const skipReason = "No escalation criteria met";
      logWarn("Escalation skipped", { needId, reason: skipReason });
      return { escalated: false, reason: skipReason, aiEvaluated };
    }

    const persisted = await persistEscalationIfNeeded(needId, reason);
    if (persisted.escalated) {
      logInfo("Escalation triggered", { needId, reason: persisted.reason });
    } else {
      logWarn("Escalation skipped", { needId, reason: persisted.reason });
    }

    return { escalated: persisted.escalated, reason: persisted.reason, aiEvaluated };
  }

  app.post("/api/escalation/evaluate", async (req, res) => {
    try {
      const { needId } = req.body || {};
      if (!needId || typeof needId !== "string") {
        return res.status(400).json({ error: "needId is required" });
      }

      const result = await evaluateNeedForEscalation(needId, { allowGemini: true });
      if (result.escalated) {
        void dispatchEngine();
      }

      return res.json({
        escalated: result.escalated,
        reason: result.reason,
      });
    } catch (error) {
      logError("api.escalation.evaluate.failed", error);
      return res.status(500).json({ error: "Internal server error" });
    }
  });

  // API Routes
  app.post("/api/ingestNeed", async (req, res) => {
    try {
      const { raw_input, extracted_data } = req.body;
      if (!raw_input || !extracted_data) return res.status(400).json({ error: "raw_input and extracted_data are required" });

      const now = new Date();
      const deadline = new Date(now.getTime() + (extracted_data.estimated_deadline_minutes || 60) * 60000);

      const needData = {
        raw_input,
        ...extracted_data,
        deadline: Timestamp.fromDate(deadline),
        status: "open",
        priority_score: extracted_data.urgency_level * 10,
        created_at: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, "needs"), needData);
      
      await addDoc(collection(db, "event_logs"), {
        type: "NEED_CREATED",
        payload: { need_id: docRef.id, ...extracted_data },
        timestamp: serverTimestamp(),
      });

      // Trigger dispatch engine (internal call)
      setTimeout(() => {
        void dispatchEngine();
      }, 1000);

      res.json({ id: docRef.id, extracted_data });
    } catch (error) {
      logError("api.ingestNeed.failed", error);
      res.status(500).json({ error: "Internal server error", details: error instanceof Error ? error.message : String(error) });
    }
  });

  app.post("/api/dispatchNeed", async (req, res) => {
    try {
      const { need_id } = req.body;
      const needDoc = await getDoc(doc(db, "needs", need_id));
      if (!needDoc.exists()) return res.status(404).json({ error: "Need not found" });
      
      const need = { id: needDoc.id, ...needDoc.data() } as any;
      
      if (need.status !== "open" && need.status !== "escalated") {
        return res.status(400).json({ error: "Need is not in an assignable state" });
      }

      const volunteersQuery = query(
        collection(db, "volunteers"),
        where("available", "==", true)
      );
      const volunteers = await getDocs(volunteersQuery);
      
      const candidates = volunteers.docs
        .map(d => ({ id: d.id, ...d.data() } as any))
        .filter(v => v.active_assignment_count < v.max_active_assignments);

      if (candidates.length === 0) {
        return res.json({ success: false, message: "No available volunteers found at this moment." });
      }

      const results = candidates.map(v => ({
        volunteer: v,
        score: scoreVolunteer(v, need, Date.now())
      })).sort((a, b) => b.score.totalScore - a.score.totalScore);

      const best = results[0];
      if (best) {
        await createAssignment(need, best.volunteer, best.score);
        return res.json({ success: true, volunteer: best.volunteer.name, score: best.score.totalScore });
      }

      res.json({ success: false, message: "Could not find a suitable match." });
    } catch (error) {
      logError("api.dispatchNeed.failed", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/resolveAssignment", async (req, res) => {
    try {
      const { assignment_id } = req.body;
      const assignmentRef = doc(db, "assignments", assignment_id);
      const assignmentDoc = await getDoc(assignmentRef);
      
      if (!assignmentDoc.exists()) return res.status(404).json({ error: "Assignment not found" });
      
      const assignmentData = assignmentDoc.data();
      const { volunteer_id, need_id } = assignmentData!;

      await runTransaction(db, async (transaction) => {
        transaction.update(assignmentRef, { status: "completed" });
        transaction.update(doc(db, "volunteers", volunteer_id), {
          active_assignment_count: increment(-1)
        });
        transaction.update(doc(db, "needs", need_id), { status: "resolved" });
      });

      await addDoc(collection(db, "event_logs"), {
        type: "RESOLVED",
        payload: { assignment_id, need_id, volunteer_id },
        timestamp: serverTimestamp(),
      });

      res.json({ success: true });
    } catch (error) {
      logError("api.resolveAssignment.failed", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  async function dispatchEngine() {
    try {
      const openNeedsQuery = query(
        collection(db, "needs"),
        where("status", "in", ["open", "escalated"])
      );
      const openNeeds = await getDocs(openNeedsQuery);
      
      const volunteersQuery = query(
        collection(db, "volunteers"),
        where("available", "==", true)
      );
      const volunteers = await getDocs(volunteersQuery);

      interface Volunteer {
        id: string;
        name: string;
        active_assignment_count: number;
        max_active_assignments: number;
        skill: string;
        rating: number;
        latitude?: number;
        longitude?: number;
      }

      const volunteerList = volunteers.docs.map(d => ({ id: d.id, ...d.data() })) as Volunteer[];

      for (const needDoc of openNeeds.docs) {
        const need = { id: needDoc.id, ...needDoc.data() } as any;
        let bestVolunteer: Volunteer | null = null;
        let bestScore = -Infinity;
        let bestScoreResult = null;

        for (const v of volunteerList) {
          if (v.active_assignment_count >= v.max_active_assignments) continue;
          
          const scoreResult = scoreVolunteer(v, need, Date.now());
          if (scoreResult.totalScore > bestScore) {
            bestScore = scoreResult.totalScore;
            bestVolunteer = v;
            bestScoreResult = scoreResult;
          }
        }

        if (bestVolunteer && bestScoreResult) {
          await createAssignment(need, bestVolunteer, bestScoreResult);
        }
      }
    } catch (error) {
      logError("worker.dispatchEngine.failed", error);
    }
  }

  async function createAssignment(need: any, volunteer: any, scoreResult: any) {
    const vRef = doc(db, "volunteers", volunteer.id);
    const nRef = doc(db, "needs", need.id);
    const aRef = doc(db, "assignments", doc(collection(db, "assignments")).id);

    try {
      await runTransaction(db, async (transaction) => {
        const vDoc = await transaction.get(vRef);
        const vData = vDoc.data();
        if (vData!.active_assignment_count >= vData!.max_active_assignments) {
          throw new Error("Volunteer now over capacity");
        }

        transaction.update(vRef, {
          active_assignment_count: increment(1)
        });
        transaction.update(nRef, { 
          status: "assigned",
          assigned_volunteer_id: volunteer.id
        });
        transaction.set(doc(db, "assignments", aRef.id), {
          need_id: need.id,
          volunteer_id: volunteer.id,
          volunteer_name: volunteer.name,
          status: "active",
          score_breakdown: scoreResult.breakdown,
          created_at: serverTimestamp(),
        });
      });

      // Explanation generation is now handled by the client when viewing the assignment

      await addDoc(collection(db, "event_logs"), {
        type: "NEED_ASSIGNED",
        payload: { need_id: need.id, volunteer_id: volunteer.id, total_score: scoreResult.totalScore },
        timestamp: serverTimestamp(),
      });
    } catch (e) {
      logError("worker.createAssignment.failed", e, {
        needId: need?.id,
        volunteerId: volunteer?.id,
      });
    }
  }

  function startBackgroundWorkers() {
    let isEscalationSweepRunning = false;

    setInterval(async () => {
      if (isEscalationSweepRunning) {
        return;
      }

      isEscalationSweepRunning = true;
      try {
        const openNeedsQuery = query(
          collection(db, "needs"),
          where("status", "==", "open"),
          orderBy("created_at", "asc"),
          limit(ESCALATION_SCAN_BATCH_SIZE)
        );
        const openNeeds = await getDocs(openNeedsQuery);
        let aiEvaluationsLeft = ESCALATION_MAX_AI_EVALS_PER_SWEEP;
        let escalationsTriggered = 0;
        
        for (const d of openNeeds.docs) {
          const need = { id: d.id, ...d.data() } as any;

          if (need.status === "escalated" || need.status === "resolved") {
            continue;
          }

          const result = await evaluateNeedForEscalation(d.id, {
            needData: need,
            allowGemini: aiEvaluationsLeft > 0,
          });

          if (result.aiEvaluated && aiEvaluationsLeft > 0) {
            aiEvaluationsLeft -= 1;
          }

          if (result.escalated) {
            escalationsTriggered += 1;
          }
        }

        if (escalationsTriggered > 0) {
          void dispatchEngine();
        }
      } catch (e) {
        logError("worker.escalationPredictor.failed", e);
      } finally {
        isEscalationSweepRunning = false;
      }
    }, 30000); // 30 seconds

    logInfo("worker.escalationPredictor.started", { intervalMs: 30000 });
  }

  app.post("/api/seed", async (req, res) => {
    try {
      const seedVolunteers = [
        { name: "Dr. Elena Vance", skill: "medical", rating: 4.9, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9716, longitude: 77.5946 },
        { name: "Unit 404 (Rescue)", skill: "rescue", rating: 4.5, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 12.9816, longitude: 77.6046 },
        { name: "Sam Porter", skill: "logistics", rating: 4.2, available: true, active_assignment_count: 0, max_active_assignments: 5, latitude: 12.9616, longitude: 77.5846 },
        { name: "Sarah Connor", skill: "counseling", rating: 4.8, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9916, longitude: 77.6146 },
        { name: "Dr. Strange", skill: "medical", rating: 4.7, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 12.9516, longitude: 77.5746 },
        { name: "John McClane", skill: "rescue", rating: 4.3, available: true, active_assignment_count: 0, max_active_assignments: 2, latitude: 13.0016, longitude: 77.6246 },
        { name: "Cortana AI", skill: "logistics", rating: 4.9, available: true, active_assignment_count: 0, max_active_assignments: 10, latitude: 12.9416, longitude: 77.5646 },
        { name: "Geralt of Rivia", skill: "rescue", rating: 4.6, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 13.0116, longitude: 77.6346 },
        { name: "Dana Scully", skill: "medical", rating: 4.8, available: true, active_assignment_count: 0, max_active_assignments: 3, latitude: 12.9316, longitude: 77.5546 },
        { name: "Fox Mulder", skill: "logistics", rating: 4.0, available: true, active_assignment_count: 0, max_active_assignments: 4, latitude: 13.0216, longitude: 77.6446 }
      ];

      for (const v of seedVolunteers) {
        await addDoc(collection(db, "volunteers"), {
          ...v,
          created_at: serverTimestamp()
        });
      }
      res.json({ success: true, message: "Volunteers seeded" });
    } catch (error) {
      logError("api.seed.failed", error);
      res.status(500).json({ error: "Seeding failed" });
    }
  });

  // Vite middleware for development
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    logInfo("server.started", {
      port: PORT,
      bind: "0.0.0.0",
      nodeEnv: process.env.NODE_ENV || "development",
    });
    startBackgroundWorkers();
  });
}

process.on("unhandledRejection", (reason) => {
  logError("process.unhandledRejection", reason);
});

process.on("uncaughtException", (error) => {
  logError("process.uncaughtException", error);
});

startServer().catch((error) => {
  logError("server.startup.failed", error);
  process.exit(1);
});

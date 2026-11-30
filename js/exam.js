/**
 * js/exam.js
 * Exam Session Engine
 * Manages Total Countdown Timer, Per-Part (sub_topic) Pacing Timers
 * (Advisory Mode & Strict Part Timer Mode), Per-Question Stopwatch,
 * 30/15/5 Minute Warnings, Flagging, Clear Answer, and Auto-Submit.
 */

import { DEFAULT_CONFIG, getPartLabel, getPartQuotaMinutes, getRuntimeConfig } from './config.js';
import { clearActiveExamSnapshot, saveActiveExamSnapshot } from './storage.js';

export class ExamEngine {
  constructor(options) {
    const runtimeConfig = getRuntimeConfig();

    this.attemptId = options.attemptId || `TU-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    this.examMode = options.examMode || 'full_simulation';
    this.sessionLabel = options.sessionLabel || 'จำลองการสอบ';
    this.studentName = options.studentName || runtimeConfig.studentName || 'ผู้เข้าสอบทั่วไป';
    this.timerMode = options.timerMode === 'strict' ? 'strict' : 'advisory'; // 'advisory' | 'strict'

    // Sort questions cleanly by Subject order -> Part order -> Passage group -> Original index
    this.questions = [...options.questions];
    this.totalDurationSec = Math.max(60, Math.round((options.durationMinutes || 60) * 60));
    this.remainingSec =
      typeof options.remainingSec === 'number' ? options.remainingSec : this.totalDurationSec;
    this.elapsedTotalSec = typeof options.elapsedTotalSec === 'number' ? options.elapsedTotalSec : 0;

    // Build part metadata & quota seconds map
    this.partsOrder = [];
    this.partMeta = {};
    this.partQuotaSeconds = {};
    this.partElapsedSeconds = { ...(options.partElapsedSeconds || {}) };
    this.partWarnedSet = new Set(options.partWarnedList || []);
    this.lockedParts = new Set(options.lockedPartsList || []);

    const customQuotaMap = options.partQuotasMinutes || {};

    for (const q of this.questions) {
      const partKey = `${q.subject}::${q.sub_topic}`;
      if (!this.partMeta[partKey]) {
        const quotaMin =
          typeof customQuotaMap[partKey] === 'number' && customQuotaMap[partKey] > 0
            ? customQuotaMap[partKey]
            : getPartQuotaMinutes(q.subject, q.sub_topic, runtimeConfig);

        this.partsOrder.push(partKey);
        this.partMeta[partKey] = {
          partKey,
          subject: q.subject,
          subjectNameTh: DEFAULT_CONFIG.SUBJECTS[q.subject]?.nameTh || q.subject,
          sub_topic: q.sub_topic,
          sub_topic_label: getPartLabel(q.subject, q.sub_topic, q.sub_topic_label),
          quotaMinutes: quotaMin,
          quotaSec: Math.round(quotaMin * 60),
          questionIndices: [],
        };
        this.partQuotaSeconds[partKey] = Math.round(quotaMin * 60);
        if (this.partElapsedSeconds[partKey] === undefined) {
          this.partElapsedSeconds[partKey] = 0;
        }
      }
      const qIdx = this.questions.indexOf(q);
      this.partMeta[partKey].questionIndices.push(qIdx);
    }

    // Per-question state
    this.currentIndex = typeof options.currentIndex === 'number' ? options.currentIndex : 0;
    this.answers = { ...(options.answers || {}) };
    this.flagged = new Set(options.flaggedIds || []);
    this.questionTimes = { ...(options.questionTimes || {}) };
    for (const q of this.questions) {
      if (this.questionTimes[q.id] === undefined) {
        this.questionTimes[q.id] = 0;
      }
    }

    // Warnings already shown (minutes)
    this.triggeredWarnings = new Set(options.triggeredWarnings || []);
    this.isRunning = false;
    this.isSubmitted = false;
    this.intervalHandle = null;
    this.startedAt = options.startedAt || new Date().toISOString();

    // Event callbacks
    this.callbacks = {
      onTick: options.onTick || (() => {}),
      onWarning: options.onWarning || (() => {}),
      onPartExpire: options.onPartExpire || (() => {}),
      onStateChange: options.onStateChange || (() => {}),
      onComplete: options.onComplete || (() => {}),
    };
  }

  getCurrentQuestion() {
    return this.questions[this.currentIndex] || null;
  }

  getCurrentPartKey() {
    const q = this.getCurrentQuestion();
    return q ? `${q.subject}::${q.sub_topic}` : null;
  }

  getPartTimerState(partKey) {
    if (!partKey || !this.partMeta[partKey]) return null;
    const meta = this.partMeta[partKey];
    const elapsed = this.partElapsedSeconds[partKey] || 0;
    const quota = this.partQuotaSeconds[partKey] || 900;
    const diff = quota - elapsed; // >= 0 remaining, < 0 overtime
    const isOvertime = diff < 0;
    const overtimeSec = isOvertime ? Math.abs(diff) : 0;
    const isLocked = this.lockedParts.has(partKey);

    let severity = 'normal';
    if (isLocked) {
      severity = 'locked';
    } else if (isOvertime && overtimeSec >= 120) {
      severity = 'danger';
    } else if (isOvertime) {
      severity = 'warning';
    } else if (diff <= 60) {
      severity = 'low';
    }

    return {
      ...meta,
      elapsedSec: elapsed,
      quotaSec: quota,
      remainingSec: Math.max(0, diff),
      isOvertime,
      overtimeSec,
      isLocked,
      severity,
    };
  }

  isQuestionLocked(questionOrIndex) {
    const q =
      typeof questionOrIndex === 'number' ? this.questions[questionOrIndex] : questionOrIndex;
    if (!q) return false;
    if (this.timerMode !== 'strict') return false;
    const partKey = `${q.subject}::${q.sub_topic}`;
    return this.lockedParts.has(partKey);
  }

  start() {
    if (this.isRunning || this.isSubmitted) return;
    this.isRunning = true;
    this.intervalHandle = setInterval(() => this._tick(), 1000);
    this._persistSnapshot();
    this.callbacks.onStateChange(this.getSnapshot());
  }

  pause() {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
    this._persistSnapshot();
  }

  destroy() {
    this.pause();
  }

  _tick() {
    if (this.isSubmitted) return;

    // 1. Advance total timers
    this.elapsedTotalSec += 1;
    this.remainingSec = Math.max(0, this.remainingSec - 1);

    // 2. Advance current question stopwatch & current part timer
    const q = this.getCurrentQuestion();
    if (q) {
      const partKey = `${q.subject}::${q.sub_topic}`;
      const isLocked = this.isQuestionLocked(q);

      if (!isLocked) {
        this.questionTimes[q.id] = (this.questionTimes[q.id] || 0) + 1;
        this.partElapsedSeconds[partKey] = (this.partElapsedSeconds[partKey] || 0) + 1;

        const quotaSec = this.partQuotaSeconds[partKey] || 900;
        const elapsedPart = this.partElapsedSeconds[partKey];

        // Trigger part expiration event exactly when elapsed reaches quota
        if (elapsedPart >= quotaSec && !this.partWarnedSet.has(partKey)) {
          this.partWarnedSet.add(partKey);
          this._handlePartExpired(partKey);
        }
      }
    }

    // 3. Check 30, 15, 5 minute remaining warnings
    for (const warnMin of DEFAULT_CONFIG.WARNING_THRESHOLDS_MIN) {
      const warnSec = warnMin * 60;
      if (
        this.totalDurationSec > warnSec &&
        this.remainingSec <= warnSec &&
        this.remainingSec > 0 &&
        !this.triggeredWarnings.has(warnMin)
      ) {
        this.triggeredWarnings.add(warnMin);
        this.callbacks.onWarning({
          minutesRemaining: warnMin,
          message: `แจ้งเตือนเวลาสอบ: เหลือเวลาอีก ${warnMin} นาที กรุณาตรวจสอบคำตอบและบริหารเวลาให้ครบทุกพาร์ท`,
        });
      }
    }

    // 4. Autosave every 5 seconds
    if (this.elapsedTotalSec % 5 === 0) {
      this._persistSnapshot();
    }

    // 5. Notify UI tick
    this.callbacks.onTick({
      remainingSec: this.remainingSec,
      elapsedTotalSec: this.elapsedTotalSec,
      currentQuestionTimeSec: q ? this.questionTimes[q.id] : 0,
      partTimer: this.getPartTimerState(this.getCurrentPartKey()),
    });

    // 6. Auto-submit when total time reaches 0
    if (this.remainingSec <= 0) {
      this.submit(true);
    }
  }

  _handlePartExpired(partKey) {
    const meta = this.partMeta[partKey];
    if (!meta) return;

    if (this.timerMode === 'strict') {
      this.lockedParts.add(partKey);
      // Find next unlocked part and jump to its first question
      const nextPartKey = this.partsOrder.find((pk) => !this.lockedParts.has(pk));
      let movedToLabel = '';
      if (nextPartKey && this.partMeta[nextPartKey]?.questionIndices.length > 0) {
        this.currentIndex = this.partMeta[nextPartKey].questionIndices[0];
        movedToLabel = `${this.partMeta[nextPartKey].subjectNameTh} — ${this.partMeta[nextPartKey].sub_topic_label}`;
      }
      this.callbacks.onPartExpire({
        mode: 'strict',
        partKey,
        meta,
        movedToLabel,
        allPartsLocked: !nextPartKey,
      });
      this._persistSnapshot();
      this.callbacks.onStateChange(this.getSnapshot());
    } else {
      // Advisory mode: warn student and count overtime
      this.callbacks.onPartExpire({
        mode: 'advisory',
        partKey,
        meta,
        movedToLabel: '',
        allPartsLocked: false,
      });
    }
  }

  selectAnswer(choiceKey) {
    const q = this.getCurrentQuestion();
    if (!q || this.isSubmitted || this.isQuestionLocked(q)) return false;
    this.answers[q.id] = choiceKey;
    this._persistSnapshot();
    this.callbacks.onStateChange(this.getSnapshot());
    return true;
  }

  clearAnswer() {
    const q = this.getCurrentQuestion();
    if (!q || this.isSubmitted || this.isQuestionLocked(q)) return false;
    delete this.answers[q.id];
    this._persistSnapshot();
    this.callbacks.onStateChange(this.getSnapshot());
    return true;
  }

  toggleFlag() {
    const q = this.getCurrentQuestion();
    if (!q || this.isSubmitted) return false;
    if (this.flagged.has(q.id)) {
      this.flagged.delete(q.id);
    } else {
      this.flagged.add(q.id);
    }
    this._persistSnapshot();
    this.callbacks.onStateChange(this.getSnapshot());
    return this.flagged.has(q.id);
  }

  goToIndex(index) {
    if (index < 0 || index >= this.questions.length) return false;
    this.currentIndex = index;
    this._persistSnapshot();
    this.callbacks.onStateChange(this.getSnapshot());
    return true;
  }

  nextQuestion() {
    if (this.currentIndex < this.questions.length - 1) {
      return this.goToIndex(this.currentIndex + 1);
    }
    return false;
  }

  prevQuestion() {
    if (this.currentIndex > 0) {
      return this.goToIndex(this.currentIndex - 1);
    }
    return false;
  }

  submit(isAutoSubmit = false) {
    if (this.isSubmitted) return null;
    this.isSubmitted = true;
    this.pause();
    clearActiveExamSnapshot();

    const resultPayload = {
      attemptId: this.attemptId,
      timestamp: new Date().toISOString(),
      startedAt: this.startedAt,
      studentName: this.studentName,
      examMode: this.examMode,
      sessionLabel: this.sessionLabel,
      timerMode: this.timerMode,
      isAutoSubmit,
      questions: this.questions,
      answers: { ...this.answers },
      flaggedIds: Array.from(this.flagged),
      questionTimes: { ...this.questionTimes },
      partElapsedSeconds: { ...this.partElapsedSeconds },
      partQuotaSeconds: { ...this.partQuotaSeconds },
      totalElapsedSeconds: this.elapsedTotalSec,
    };

    this.callbacks.onComplete(resultPayload);
    return resultPayload;
  }

  getStats() {
    const answeredCount = Object.keys(this.answers).length;
    const flaggedCount = this.flagged.size;
    const unansweredCount = this.questions.length - answeredCount;
    return {
      total: this.questions.length,
      answeredCount,
      flaggedCount,
      unansweredCount,
      lockedPartCount: this.lockedParts.size,
    };
  }

  getSnapshot() {
    return {
      attemptId: this.attemptId,
      examMode: this.examMode,
      sessionLabel: this.sessionLabel,
      studentName: this.studentName,
      timerMode: this.timerMode,
      startedAt: this.startedAt,
      questions: this.questions,
      durationMinutes: this.totalDurationSec / 60,
      remainingSec: this.remainingSec,
      elapsedTotalSec: this.elapsedTotalSec,
      currentIndex: this.currentIndex,
      answers: { ...this.answers },
      flaggedIds: Array.from(this.flagged),
      questionTimes: { ...this.questionTimes },
      partElapsedSeconds: { ...this.partElapsedSeconds },
      partQuotasMinutes: Object.fromEntries(
        Object.entries(this.partQuotaSeconds).map(([k, v]) => [k, v / 60])
      ),
      partWarnedList: Array.from(this.partWarnedSet),
      lockedPartsList: Array.from(this.lockedParts),
      triggeredWarnings: Array.from(this.triggeredWarnings),
    };
  }

  _persistSnapshot() {
    if (!this.isSubmitted) {
      saveActiveExamSnapshot(this.getSnapshot());
    }
  }
}

/**
 * Format seconds into HH:MM:SS or MM:SS for timer displays
 */
export function formatClock(seconds, forceHours = false) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (h > 0 || forceHours) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

/**
 * js/storage.js
 * 2-Layer Persistence Engine (IndexedDB primary + LocalStorage mirror/fallback)
 * Handles Attempt History, Sync Queue (Pending / Synced / Error),
 * Question History (for Careless Regression analysis), GAS Sync, and JSON Backup.
 */

import { DEFAULT_CONFIG, getRuntimeConfig, saveRuntimeSettings } from './config.js';
import { MOCK_QUESTIONS } from './mockData.js';

const DB_NAME = 'TriamUdomMockDB_v1';
const DB_VERSION = 1;

const LS_KEYS = {
  ATTEMPTS: 'tu_mock_attempts_v1',
  QUESTIONS: 'tu_mock_cached_questions_v1',
  BENCHMARKS: 'tu_mock_cached_benchmarks_v1',
  HISTORY: 'tu_mock_question_history_v1',
  ACTIVE_SESSION: 'tu_mock_active_session_v1',
};

let dbPromise = null;

/**
 * Open or initialize IndexedDB database safely
 */
function openDB() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('attempts')) {
          db.createObjectStore('attempts', { keyPath: 'attemptId' });
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function idbPut(storeName, value) {
  const db = await openDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbGetAll(storeName) {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(storeName, key) {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbClear(storeName) {
  const db = await openDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readLS(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota limits; IndexedDB remains primary
  }
}

// ===========================================================================
// ATTEMPTS & SYNC QUEUE
// ===========================================================================

export async function getAllAttempts() {
  const idbList = await idbGetAll('attempts');
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }
  const lsList = readLS(LS_KEYS.ATTEMPTS, []);
  return lsList.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

export async function saveAttemptLocal(attemptRecord) {
  const record = {
    ...attemptRecord,
    syncStatus: attemptRecord.syncStatus || 'Pending',
    syncError: attemptRecord.syncError || '',
    syncAttempts: attemptRecord.syncAttempts || 0,
    lastSyncAt: attemptRecord.lastSyncAt || null,
  };

  // Layer 1: IndexedDB
  await idbPut('attempts', record);

  // Layer 2: LocalStorage mirror
  const existing = readLS(LS_KEYS.ATTEMPTS, []);
  const idx = existing.findIndex((item) => item.attemptId === record.attemptId);
  if (idx >= 0) {
    existing[idx] = record;
  } else {
    existing.unshift(record);
  }
  writeLS(LS_KEYS.ATTEMPTS, existing);

  return record;
}

export async function updateAttemptSyncStatus(attemptId, syncStatus, syncError = '') {
  const all = await getAllAttempts();
  const target = all.find((item) => item.attemptId === attemptId);
  if (!target) return null;

  target.syncStatus = syncStatus;
  target.syncError = syncError;
  target.syncAttempts = (target.syncAttempts || 0) + 1;
  target.lastSyncAt = new Date().toISOString();

  return saveAttemptLocal(target);
}

// ===========================================================================
// QUESTION HISTORY (for Regression Mistake Detection & Mistake Bank)
// ===========================================================================

export async function getQuestionHistory() {
  const idbEntry = await idbGet('kv', 'questionHistory');
  if (idbEntry && idbEntry.value) {
    return idbEntry.value;
  }
  return readLS(LS_KEYS.HISTORY, {});
}

export async function recordQuestionHistory(itemReviews) {
  const history = await getQuestionHistory();

  for (const item of itemReviews) {
    const prev = history[item.id] || {
      id: item.id,
      subject: item.subject,
      sub_topic: item.sub_topic,
      attempts: 0,
      correctCount: 0,
      wrongCount: 0,
      everCorrect: false,
      lastCorrect: null,
      lastFlagged: false,
      lastAttemptAt: null,
    };

    prev.attempts += 1;
    if (item.isCorrect) {
      prev.correctCount += 1;
      prev.everCorrect = true;
    } else {
      prev.wrongCount += 1;
    }
    prev.lastCorrect = item.isCorrect;
    prev.lastFlagged = Boolean(item.isFlagged);
    prev.lastAttemptAt = new Date().toISOString();
    history[item.id] = prev;
  }

  await idbPut('kv', { key: 'questionHistory', value: history });
  writeLS(LS_KEYS.HISTORY, history);
  return history;
}

/**
 * Return unique question IDs across history that were last answered wrong OR flagged
 */
export async function getMistakeBankIds() {
  const history = await getQuestionHistory();
  return Object.values(history)
    .filter((entry) => entry.lastCorrect === false || entry.lastFlagged === true)
    .map((entry) => entry.id);
}

// ===========================================================================
// CACHED QUESTIONS & BENCHMARKS (Mock vs Google Sheets)
// ===========================================================================

export async function getCachedQuestions() {
  const idbEntry = await idbGet('kv', 'cachedQuestions');
  if (idbEntry && Array.isArray(idbEntry.value) && idbEntry.value.length > 0) {
    return idbEntry.value;
  }
  return readLS(LS_KEYS.QUESTIONS, []);
}

export async function saveCachedQuestions(questions) {
  await idbPut('kv', { key: 'cachedQuestions', value: questions });
  writeLS(LS_KEYS.QUESTIONS, questions);
}

export async function getCachedBenchmarks() {
  const idbEntry = await idbGet('kv', 'cachedBenchmarks');
  if (idbEntry && idbEntry.value) {
    return idbEntry.value;
  }
  return readLS(LS_KEYS.BENCHMARKS, null);
}

export async function saveCachedBenchmarks(benchmarks) {
  await idbPut('kv', { key: 'cachedBenchmarks', value: benchmarks });
  writeLS(LS_KEYS.BENCHMARKS, benchmarks);
}

/**
 * Resolve active question pool (cached Google Sheets questions if enabled & available, else Mock Data)
 */
export async function getActiveQuestionBank() {
  const cfg = getRuntimeConfig();
  const cached = await getCachedQuestions();
  if (cfg.preferSheetQuestions && cached.length > 0) {
    return { source: 'คลังข้อสอบที่นำเข้า / Google Sheets', questions: cached };
  }
  return { source: 'ชุดโจทย์ตัวอย่างในเครื่อง (Mock Data)', questions: MOCK_QUESTIONS };
}

/**
 * Merge newly parsed PDF questions into local question bank and activate them immediately
 * mode: 'append' (keeps existing cached/mock questions) | 'replace' (uses only imported set)
 */
export async function mergeImportedQuestionsLocal(newQuestions, mode = 'append') {
  const cleanIncoming = newQuestions.map((q) => {
    const { has_diagram_in_pdf, ...rest } = q;
    return rest;
  });

  let finalPool = [];
  if (mode === 'replace') {
    finalPool = cleanIncoming;
  } else {
    const existingCached = await getCachedQuestions();
    const base = existingCached.length > 0 ? existingCached : MOCK_QUESTIONS;
    const byId = new Map(base.map((q) => [q.id, q]));
    for (const q of cleanIncoming) {
      byId.set(q.id, q);
    }
    finalPool = Array.from(byId.values());
  }

  await saveCachedQuestions(finalPool);
  saveRuntimeSettings({ preferSheetQuestions: true });

  return {
    addedCount: cleanIncoming.length,
    totalCount: finalPool.length,
  };
}

/**
 * Resolve benchmarks with fallback chain:
 * 1) Cached GAS Benchmarks sheet
 * 2) DEFAULT_CONFIG.DEFAULT_BENCHMARKS
 */
export async function getActiveBenchmarks() {
  const cached = await getCachedBenchmarks();
  if (cached && typeof cached === 'object' && Object.keys(cached).length > 0) {
    return { ...DEFAULT_CONFIG.DEFAULT_BENCHMARKS, ...cached };
  }
  return { ...DEFAULT_CONFIG.DEFAULT_BENCHMARKS };
}

// ===========================================================================
// ACTIVE EXAM AUTOSAVE (prevents losing progress on accidental refresh)
// ===========================================================================

export function saveActiveExamSnapshot(snapshot) {
  writeLS(LS_KEYS.ACTIVE_SESSION, snapshot);
}

export function loadActiveExamSnapshot() {
  return readLS(LS_KEYS.ACTIVE_SESSION, null);
}

export function clearActiveExamSnapshot() {
  try {
    localStorage.removeItem(LS_KEYS.ACTIVE_SESSION);
  } catch {
    // Ignore
  }
}

// ===========================================================================
// GOOGLE APPS SCRIPT (GAS) INTEGRATION: doGet & doPost
// ===========================================================================

/**
 * Fetch Questions & Benchmarks from Google Apps Script (doGet)
 */
export async function fetchFromGAS() {
  const cfg = getRuntimeConfig();
  if (!cfg.GAS_URL) {
    throw new Error('ยังไม่ได้ตั้งค่า GAS_URL กรุณากรอก URL ของ Google Apps Script Web App ก่อน');
  }

  const sep = cfg.GAS_URL.includes('?') ? '&' : '?';
  const url = `${cfg.GAS_URL}${sep}action=bootstrap&t=${Date.now()}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`เชื่อมต่อ GAS ไม่สำเร็จ (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (data.ok === false) {
    throw new Error(data.error || 'GAS ส่งกลับสถานะผิดพลาด');
  }

  const validQuestions = Array.isArray(data.questions)
    ? data.questions.filter((q) => q && q.id && q.subject && q.question_text && q.choices)
    : [];

  if (validQuestions.length > 0) {
    await saveCachedQuestions(validQuestions);
  }

  if (data.benchmarks && typeof data.benchmarks === 'object') {
    await saveCachedBenchmarks(data.benchmarks);
  }

  return {
    questionCount: validQuestions.length,
    benchmarkKeys: data.benchmarks ? Object.keys(data.benchmarks) : [],
    benchmarkSource: data.benchmarkSource || 'Google Sheets',
  };
}

/**
 * Sync a single saved attempt to Google Sheets via GAS doPost
 * Uses Content-Type: text/plain;charset=utf-8 to bypass CORS preflight on GitHub Pages.
 */
export async function syncAttemptToGAS(attemptRecord) {
  const cfg = getRuntimeConfig();
  if (!cfg.GAS_URL) {
    return updateAttemptSyncStatus(
      attemptRecord.attemptId,
      'Pending',
      'ยังไม่ได้ระบุ GAS_URL (เก็บไว้ในเครื่องแล้ว สามารถซิงค์ภายหลังได้)'
    );
  }

  try {
    const payload = {
      token: cfg.API_TOKEN,
      action: 'saveResult',
      result: {
        attemptId: attemptRecord.attemptId,
        timestamp: attemptRecord.timestamp,
        studentName: attemptRecord.studentName || 'ผู้เข้าสอบทั่วไป',
        examMode: attemptRecord.examMode,
        sessionLabel: attemptRecord.sessionLabel,
        timerMode: attemptRecord.timerMode,
        totalCorrect: attemptRecord.summary.totalCorrect,
        totalQuestions: attemptRecord.summary.totalQuestions,
        rawPercent: attemptRecord.summary.rawPercent,
        weightedScore: attemptRecord.summary.weightedScore,
        compositeTScore: attemptRecord.summary.compositeTScore,
        avgTimePerQuestion: attemptRecord.summary.avgTimePerQuestion,
        carelessIndex: attemptRecord.summary.carelessAnalysis.index,
        carelessLevel: attemptRecord.summary.carelessAnalysis.level,
        wastedTimeCount: attemptRecord.summary.wastedTimeCount,
        subjectBreakdown: attemptRecord.summary.subjectBreakdown,
        partBreakdown: attemptRecord.summary.partBreakdown,
        questionTimes: attemptRecord.questionTimes,
        wrongIds: attemptRecord.summary.wrongIds,
        flaggedIds: attemptRecord.summary.flaggedIds,
      },
    };

    const response = await fetch(cfg.GAS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const resJson = await response.json();
    if (!resJson.ok) {
      throw new Error(resJson.error || 'Token ไม่ถูกต้องหรือเขียนลงชีตไม่สำเร็จ');
    }

    return updateAttemptSyncStatus(attemptRecord.attemptId, 'Synced', '');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ GAS ได้';
    return updateAttemptSyncStatus(attemptRecord.attemptId, 'Error', msg);
  }
}

/**
 * Retry syncing all attempts with status Pending or Error
 */
export async function retryAllPendingSyncs() {
  const attempts = await getAllAttempts();
  const queue = attempts.filter((a) => a.syncStatus !== 'Synced');
  const results = { total: queue.length, synced: 0, failed: 0 };

  for (const item of queue) {
    const updated = await syncAttemptToGAS(item);
    if (updated && updated.syncStatus === 'Synced') {
      results.synced += 1;
    } else {
      results.failed += 1;
    }
  }
  return results;
}

/**
 * Push parsed PDF questions directly into Google Sheets (Questions tab) via GAS doPost
 */
export async function pushQuestionsToGAS(questions) {
  const cfg = getRuntimeConfig();
  if (!cfg.GAS_URL) {
    throw new Error('ยังไม่ได้ตั้งค่า GAS_URL กรุณาตั้งค่าในแท็บ Google Sheets ก่อน');
  }

  const response = await fetch(cfg.GAS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      token: cfg.API_TOKEN,
      action: 'saveQuestions',
      questions,
    }),
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`ส่งข้อมูลขึ้น GAS ไม่สำเร็จ (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (!data.ok) {
    throw new Error(
      data.error ||
        'GAS ปฏิเสธคำขอ (หากเคย Deploy Code.gs รุ่นก่อนหน้า กรุณาอัปเดตโค้ด Code.gs และ Deploy ใหม่ หรือใช้ปุ่มคัดลอกตารางวางใน Sheet แทน)'
    );
  }

  return {
    insertedCount: Number(data.insertedCount || 0),
    skippedCount: Number(data.skippedCount || 0),
  };
}

const SHEET_QUESTION_HEADERS = [
  'id', 'subject', 'sub_topic', 'sub_topic_label',
  'passage_group', 'passage_text', 'question_text', 'image',
  'choice_a', 'choice_b', 'choice_c', 'choice_d', 'choice_e',
  'answer', 'explanation', 'difficulty', 'expected_seconds', 'active',
];

function questionToRowArray(q) {
  const ch = q.choices || {};
  return [
    q.id || '',
    q.subject || 'math',
    q.sub_topic || 'general',
    q.sub_topic_label || '',
    q.passage_group || '',
    q.passage_text || '',
    q.question_text || '',
    q.image || '',
    ch.A || '',
    ch.B || '',
    ch.C || '',
    ch.D || '',
    ch.E || '',
    q.answer || 'A',
    q.explanation || '',
    q.difficulty || 'medium',
    String(q.expected_seconds || 90),
    'TRUE',
  ];
}

export function questionsToCSV(questions) {
  const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [SHEET_QUESTION_HEADERS.join(',')];
  for (const q of questions) {
    lines.push(questionToRowArray(q).map(esc).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function questionsToTSV(questions, includeHeader = false) {
  const cleanCell = (val) => String(val ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
  const lines = includeHeader ? [SHEET_QUESTION_HEADERS.join('\t')] : [];
  for (const q of questions) {
    lines.push(questionToRowArray(q).map(cleanCell).join('\t'));
  }
  return lines.join('\n');
}

// ===========================================================================
// EXPORT / IMPORT JSON BACKUP
// ===========================================================================

export async function exportAllDataJSON() {
  const [attempts, questionHistory, cachedQuestions, cachedBenchmarks] = await Promise.all([
    getAllAttempts(),
    getQuestionHistory(),
    getCachedQuestions(),
    getCachedBenchmarks(),
  ]);

  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      app: 'TriamUdomSciMathMockupTest',
      settings: getRuntimeConfig(),
      attempts,
      questionHistory,
      cachedQuestions,
      cachedBenchmarks,
    },
    null,
    2
  );
}

export async function importAllDataJSON(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('ไฟล์ JSON ไม่ถูกต้อง ไม่สามารถอ่านข้อมูลได้');
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.attempts)) {
    throw new Error('โครงสร้างไฟล์สำรองข้อมูลไม่ตรงกับรูปแบบของระบบ');
  }

  // Merge attempts
  const currentAttempts = await getAllAttempts();
  const byId = new Map(currentAttempts.map((a) => [a.attemptId, a]));
  for (const imp of parsed.attempts) {
    if (imp && imp.attemptId) {
      byId.set(imp.attemptId, imp);
    }
  }

  await idbClear('attempts');
  const mergedAttempts = Array.from(byId.values()).sort(
    (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
  );
  for (const rec of mergedAttempts) {
    await idbPut('attempts', rec);
  }
  writeLS(LS_KEYS.ATTEMPTS, mergedAttempts);

  // Merge question history
  if (parsed.questionHistory && typeof parsed.questionHistory === 'object') {
    const currentHistory = await getQuestionHistory();
    const mergedHistory = { ...currentHistory, ...parsed.questionHistory };
    await idbPut('kv', { key: 'questionHistory', value: mergedHistory });
    writeLS(LS_KEYS.HISTORY, mergedHistory);
  }

  // Optional cached sheets data
  if (Array.isArray(parsed.cachedQuestions) && parsed.cachedQuestions.length > 0) {
    await saveCachedQuestions(parsed.cachedQuestions);
  }
  if (parsed.cachedBenchmarks && typeof parsed.cachedBenchmarks === 'object') {
    await saveCachedBenchmarks(parsed.cachedBenchmarks);
  }

  return {
    importedAttempts: parsed.attempts.length,
    totalAttempts: mergedAttempts.length,
  };
}

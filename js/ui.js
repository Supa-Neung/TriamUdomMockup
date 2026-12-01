/**
 * js/ui.js
 * Complete UI Controller & Renderer for Triam Udom Sci-Math Mockup Test
 * Handles Setup, Active Exam Workspace (with KaTeX, SVG Images, Sticky Passages,
 * Dual Timers, Question Navigator), Analytics Dashboard, Mistake Bank / Sync Queue,
 * and Google Sheets / Apps Script Setup.
 */

import {
  DEFAULT_CONFIG,
  getPartLabel,
  getPartQuotaMinutes,
  getRuntimeConfig,
  saveRuntimeSettings,
} from './config.js';
import { ExamEngine, formatClock } from './exam.js';
import { evaluateExamAttempt, formatDurationShort } from './scoring.js';
import {
  clearActiveExamSnapshot,
  exportAllDataJSON,
  fetchFromGAS,
  getActiveBenchmarks,
  getActiveQuestionBank,
  getAllAttempts,
  getCachedQuestions,
  getMistakeBankIds,
  getQuestionHistory,
  importAllDataJSON,
  loadActiveExamSnapshot,
  mergeImportedQuestionsLocal,
  pushQuestionsToGAS,
  questionsToCSV,
  questionsToTSV,
  recordQuestionHistory,
  retryAllPendingSyncs,
  saveAttemptLocal,
  syncAttemptToGAS,
} from './storage.js';

// ============================================================================
// APPLICATION STATE
// ============================================================================

const state = {
  view: 'setup', // 'setup' | 'exam' | 'results' | 'history' | 'sheets'
  setupMode: 'full', // 'full' | 'focus'
  selectedSession: 'morning', // 'morning' | 'afternoon' | 'full_combined'
  focusSubjects: new Set(['math', 'science']),
  focusQuestionCount: 15,
  focusDurationMinutes: 45,
  timerMode: getRuntimeConfig().timerMode || 'advisory',
  theme: getRuntimeConfig().theme || 'dark',
  partQuotas: {}, // { 'subject::sub_topic': minutes }

  // Question pool & attempts
  questionBank: [],
  questionBankSource: '',
  benchmarks: {},
  attempts: [],
  mistakeBankIds: [],
  mistakeFilterSubject: 'all',

  // Active exam engine & UI states
  engine: null,
  examAlerts: [],
  navFilter: 'all', // 'all' | 'unanswered' | 'flagged'
  passageLargeText: false,

  // Results viewer state
  activeAttempt: null,
  reviewFilter: 'all', // 'all' | 'wrong' | 'flagged' | 'wasted' | 'careless'
  gasScriptPreview: '',
  isSyncing: false,

  // PDF Importer state
  pdfImport: {
    file: null,
    fileName: '',
    fileSize: 0,
    defaultSubject: 'auto',
    idPrefix: 'TU-PDF',
    pageHint: '',
    autoExplain: true,
    isParsing: false,
    isPushingSheets: false,
    errorMessage: '',
    extractedQuestions: [],
    editingIndex: -1,
    lastSummary: null,
  },
};

const appRoot = document.getElementById('app-root');
const siteHeader = document.getElementById('site-header');
const headerCtaBtn = document.getElementById('header-primary-cta');
const modalRoot = document.getElementById('modal-root');
const toastContainer = document.getElementById('toast-container');

// ============================================================================
// SAFE HTML ESCAPING & KATEX MATH RENDERER
// ============================================================================

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Fallback clean math formatter when KaTeX CDN is offline or still loading
 */
function fallbackLatexToHtml(tex) {
  let out = escapeHtml(tex);
  out = out
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\\bar\{x\}/g, 'x̄')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\mu/g, 'μ')
    .replace(/\\circ/g, '°')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\approx/g, '≈')
    .replace(/\\rightarrow/g, '→')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\,/g, ' ')
    .replace(/\\left|\\right/g, '')
    .replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>')
    .replace(/\^([0-9a-zA-Z-]+)/g, '<sup>$1</sup>')
    .replace(/_\{([^}]+)\}/g, '<sub>$1</sub>')
    .replace(/_([0-9a-zA-Z]+)/g, '<sub>$1</sub>')
    .replace(/\\%/g, '%');
  return `<span class="math-fallback">${out}</span>`;
}

/**
 * Render mixed Thai/English prose + Markdown bold (**text**) + KaTeX ($...$ and $$...$$)
 */
function renderRichText(rawText) {
  if (!rawText) return '';
  const text = String(rawText);
  const tokens = [];

  // Extract $$...$$ and $...$ math blocks safely before escaping HTML
  const mathRegex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIdx = 0;
  let match;

  while ((match = mathRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ type: 'text', content: text.slice(lastIdx, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ type: 'displayMath', content: match[1].trim() });
    } else {
      tokens.push({ type: 'inlineMath', content: match[2].trim() });
    }
    lastIdx = mathRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push({ type: 'text', content: text.slice(lastIdx) });
  }

  return tokens
    .map((tok) => {
      if (tok.type === 'text') {
        // Escape first, then allow simple **bold** formatting
        return escapeHtml(tok.content).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      }
      const isDisplay = tok.type === 'displayMath';
      if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
        try {
          return window.katex.renderToString(tok.content, {
            displayMode: isDisplay,
            throwOnError: false,
            strict: false,
          });
        } catch {
          return fallbackLatexToHtml(tok.content);
        }
      }
      const fb = fallbackLatexToHtml(tok.content);
      return isDisplay ? `<div style="text-align:center;margin:8px 0;">${fb}</div>` : fb;
    })
    .join('');
}

// ============================================================================
// TOASTS & ACCESSIBLE IN-APP MODALS (Zero window.alert / window.confirm)
// ============================================================================

function showToast(message, tone = 'default') {
  const el = document.createElement('div');
  el.className = `toast ${tone === 'error' ? 'is-error' : tone === 'ok' ? 'is-ok' : ''}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4000);
}

function openModal({ title, bodyHtml, actionsHtml, wide = false }) {
  modalRoot.innerHTML = `
    <div class="modal-card ${wide ? 'is-wide' : ''}">
      <h3 class="modal-title">${escapeHtml(title)}</h3>
      <div class="modal-body">${bodyHtml}</div>
      <div class="modal-actions">${actionsHtml}</div>
    </div>
  `;
  modalRoot.classList.remove('hidden');
}

function closeModal() {
  modalRoot.classList.add('hidden');
  modalRoot.innerHTML = '';
}

modalRoot.addEventListener('click', (e) => {
  if (e.target === modalRoot) closeModal();
});

// ============================================================================
// INITIALIZATION & NAVIGATION
// ============================================================================

const headerThemeToggleBtn = document.getElementById('header-theme-toggle');

function applyTheme(themeName) {
  const normalized = themeName === 'light' ? 'light' : 'dark';
  state.theme = normalized;
  document.documentElement.setAttribute('data-theme', normalized);
  saveRuntimeSettings({ theme: normalized });

  if (headerThemeToggleBtn) {
    headerThemeToggleBtn.textContent = normalized === 'dark' ? 'โหมดเข้ม' : 'โหมดสว่าง';
    headerThemeToggleBtn.setAttribute(
      'title',
      normalized === 'dark' ? 'สลับเป็นโหมดสว่าง ชมพู–ฟ้า' : 'สลับเป็นโหมดเข้ม ชมพู–ฟ้า'
    );
    headerThemeToggleBtn.setAttribute('aria-pressed', normalized === 'dark' ? 'true' : 'false');
  }
}

if (headerThemeToggleBtn) {
  headerThemeToggleBtn.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });
}

async function refreshDataStores() {
  const [bank, benchmarks, attempts, mistakeIds] = await Promise.all([
    getActiveQuestionBank(),
    getActiveBenchmarks(),
    getAllAttempts(),
    getMistakeBankIds(),
  ]);

  state.questionBank = bank.questions;
  state.questionBankSource = bank.source;
  state.benchmarks = benchmarks;
  state.attempts = attempts;
  state.mistakeBankIds = mistakeIds;

  if (!state.activeAttempt && attempts.length > 0) {
    state.activeAttempt = attempts[0];
  }

  // Hydrate partQuotas from runtime config
  const cfg = getRuntimeConfig();
  state.timerMode = cfg.timerMode || 'advisory';
  for (const subj of DEFAULT_CONFIG.SUBJECT_ORDER) {
    const parts = DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[subj] || [];
    for (const part of parts) {
      const key = `${subj}::${part.sub_topic}`;
      if (state.partQuotas[key] === undefined) {
        state.partQuotas[key] = getPartQuotaMinutes(subj, part.sub_topic, cfg);
      }
    }
  }
}

function navigateTo(viewName) {
  if (state.view === 'exam' && viewName !== 'exam' && state.engine && !state.engine.isSubmitted) {
    openModal({
      title: 'ต้องการออกจากห้องสอบชั่วคราวหรือไม่?',
      bodyHtml:
        '<p>ระบบได้บันทึกคำตอบและเวลาปัจจุบันไว้ในเครื่องแล้ว คุณสามารถกลับเข้ามาทำต่อได้จากหน้าจัดชุดสอบ หรือส่งข้อสอบเพื่อดูผลวิเคราะห์</p>',
      actionsHtml: `
        <button type="button" class="btn btn-secondary" id="modal-cancel">ทำข้อสอบต่อ</button>
        <button type="button" class="btn btn-primary" id="modal-leave">พักการสอบชั่วคราว</button>
      `,
    });
    document.getElementById('modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('modal-leave')?.addEventListener('click', () => {
      state.engine.pause();
      state.engine = null;
      closeModal();
      state.view = viewName;
      render();
    });
    return;
  }

  state.view = viewName;
  render();
}

function updateTopBarState() {
  const inExam = state.view === 'exam';
  siteHeader.classList.toggle('is-hidden-in-exam', inExam);
  appRoot.classList.toggle('is-exam-fullscreen', inExam);

  document.querySelectorAll('.nav-link').forEach((link) => {
    const target = link.getAttribute('data-nav');
    link.classList.toggle('is-active', target === state.view);
  });
}

// Wire top navigation links & primary CTA
document.querySelectorAll('[data-nav]').forEach((el) => {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    const target = el.getAttribute('data-nav');
    if (target) navigateTo(target);
  });
});

headerCtaBtn.addEventListener('click', () => {
  if (state.view !== 'setup') {
    state.view = 'setup';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    launchConfiguredExam();
  }
});

// Keyboard shortcuts inside Active Exam view
window.addEventListener('keydown', (e) => {
  if (state.view !== 'exam' || !state.engine || !modalRoot.classList.contains('hidden')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

  const key = e.key.toUpperCase();
  const q = state.engine.getCurrentQuestion();
  if (!q) return;

  if (e.key === 'ArrowRight') {
    e.preventDefault();
    state.engine.nextQuestion();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    state.engine.prevQuestion();
  } else if (key === 'F') {
    e.preventDefault();
    state.engine.toggleFlag();
  } else if (['A', 'B', 'C', 'D', 'E'].includes(key) && q.choices[key]) {
    e.preventDefault();
    state.engine.selectAnswer(key);
  } else if (['1', '2', '3', '4', '5'].includes(key)) {
    const mapKey = ['A', 'B', 'C', 'D', 'E'][Number(key) - 1];
    if (q.choices[mapKey]) {
      e.preventDefault();
      state.engine.selectAnswer(mapKey);
    }
  }
});

// ============================================================================
// EXAM LAUNCH & SUBMISSION WORKFLOW
// ============================================================================

function getSelectedSubjectsForSetup() {
  if (state.setupMode === 'full') {
    return DEFAULT_CONFIG.SIMULATION_SESSIONS[state.selectedSession]?.subjects || ['math', 'thai', 'social'];
  }
  const list = DEFAULT_CONFIG.SUBJECT_ORDER.filter((s) => state.focusSubjects.has(s));
  return list.length > 0 ? list : ['math'];
}

function getActivePartsForSubjects(subjects) {
  const parts = [];
  const seen = new Set();

  // First include all parts present in the current question pool for these subjects
  for (const subj of subjects) {
    const subjQuestions = state.questionBank.filter((q) => q.subject === subj);
    const defaultDefs = DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[subj] || [];

    // Preserve canonical order from defaultDefs first
    for (const def of defaultDefs) {
      const count = subjQuestions.filter((q) => q.sub_topic === def.sub_topic).length;
      if (count > 0) {
        const key = `${subj}::${def.sub_topic}`;
        seen.add(key);
        parts.push({
          partKey: key,
          subject: subj,
          subjectNameTh: DEFAULT_CONFIG.SUBJECTS[subj]?.nameTh || subj,
          sub_topic: def.sub_topic,
          label: def.label,
          questionCount: count,
          quotaMinutes: state.partQuotas[key] || def.quotaMinutes,
        });
      }
    }

    // Any extra custom sub_topics imported from Google Sheets
    for (const q of subjQuestions) {
      const key = `${subj}::${q.sub_topic}`;
      if (!seen.has(key)) {
        seen.add(key);
        const count = subjQuestions.filter((item) => item.sub_topic === q.sub_topic).length;
        parts.push({
          partKey: key,
          subject: subj,
          subjectNameTh: DEFAULT_CONFIG.SUBJECTS[subj]?.nameTh || subj,
          sub_topic: q.sub_topic,
          label: getPartLabel(subj, q.sub_topic, q.sub_topic_label),
          questionCount: count,
          quotaMinutes: state.partQuotas[key] || 15,
        });
      }
    }
  }

  return parts;
}

function orderExamQuestions(questions) {
  const subjRank = (s) => {
    const idx = DEFAULT_CONFIG.SUBJECT_ORDER.indexOf(s);
    return idx >= 0 ? idx : 99;
  };
  const partRank = (s, st) => {
    const defs = DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[s] || [];
    const idx = defs.findIndex((d) => d.sub_topic === st);
    return idx >= 0 ? idx : 99;
  };

  return [...questions].sort((a, b) => {
    const sr = subjRank(a.subject) - subjRank(b.subject);
    if (sr !== 0) return sr;
    const pr = partRank(a.subject, a.sub_topic) - partRank(b.subject, b.sub_topic);
    if (pr !== 0) return pr;
    if (a.passage_group !== b.passage_group) {
      return (a.passage_group || '').localeCompare(b.passage_group || '');
    }
    return a.id.localeCompare(b.id);
  });
}

function launchConfiguredExam() {
  const cfg = getRuntimeConfig();
  const subjects = getSelectedSubjectsForSetup();
  let pool = state.questionBank.filter((q) => subjects.includes(q.subject));

  if (pool.length === 0) {
    showToast('ไม่พบโจทย์ในวิชาที่เลือก กรุณาเลือกวิชาอื่นหรือตรวจข้อมูลใน Google Sheets', 'error');
    return;
  }

  let durationMinutes = 60;
  let sessionLabel = '';
  let examMode = 'full_simulation';

  if (state.setupMode === 'full') {
    const session = DEFAULT_CONFIG.SIMULATION_SESSIONS[state.selectedSession];
    durationMinutes = session.durationMinutes;
    sessionLabel = `Full Simulation — ${session.label}`;
    examMode = `full_${session.id}`;
  } else {
    examMode = 'subject_focus';
    const maxCount = Math.max(1, Math.min(pool.length, Number(state.focusQuestionCount) || pool.length));
    pool = orderExamQuestions(pool).slice(0, maxCount);
    durationMinutes = Math.max(1, Number(state.focusDurationMinutes) || 30);
    const subjNames = subjects.map((s) => DEFAULT_CONFIG.SUBJECTS[s]?.shortLabel || s).join(', ');
    sessionLabel = `Subject Focus (${subjNames}) · ${pool.length} ข้อ`;
  }

  // Persist user's part quotas & timerMode preferences
  saveRuntimeSettings({
    timerMode: state.timerMode,
    customPartQuotas: { ...state.partQuotas },
  });

  startExamSession({
    examMode,
    sessionLabel,
    studentName: cfg.studentName || 'ผู้เข้าสอบทั่วไป',
    timerMode: state.timerMode,
    questions: orderExamQuestions(pool),
    durationMinutes,
    partQuotasMinutes: { ...state.partQuotas },
  });
}

function launchMistakeBankExam(subjectFilter = 'all', explicitIds = null) {
  const targetIds = new Set(explicitIds || state.mistakeBankIds);
  let pool = state.questionBank.filter((q) => targetIds.has(q.id));
  if (subjectFilter !== 'all') {
    pool = pool.filter((q) => q.subject === subjectFilter);
  }

  if (pool.length === 0) {
    showToast('ยังไม่มีข้อที่ผิดหรือปักธงในหมวดที่เลือก', 'error');
    return;
  }

  const ordered = orderExamQuestions(pool);
  const estMinutes = Math.max(5, Math.ceil(ordered.length * 1.8));
  const cfg = getRuntimeConfig();

  startExamSession({
    examMode: 'mistake_bank',
    sessionLabel: `Mistake Bank (ทบทวนข้อผิด/ปักธง) · ${ordered.length} ข้อ`,
    studentName: cfg.studentName || 'ผู้เข้าสอบทั่วไป',
    timerMode: state.timerMode,
    questions: ordered,
    durationMinutes: estMinutes,
    partQuotasMinutes: { ...state.partQuotas },
  });
}

function startExamSession(engineOptions) {
  if (state.engine) {
    state.engine.destroy();
  }

  state.examAlerts = [];
  state.navFilter = 'all';

  state.engine = new ExamEngine({
    ...engineOptions,
    onTick: (tickData) => updateLiveExamTimers(tickData),
    onWarning: (warning) => {
      state.examAlerts.unshift({
        id: `warn-${Date.now()}`,
        tone: warning.minutesRemaining <= 5 ? 'danger' : 'warn',
        text: warning.message,
      });
      renderExamAlerts();
      showToast(warning.message, warning.minutesRemaining <= 5 ? 'error' : 'default');
    },
    onPartExpire: (evt) => {
      if (evt.mode === 'strict') {
        const moveText = evt.movedToLabel
          ? ` ระบบเลื่อนไปยังพาร์ทถัดไป: ${evt.movedToLabel}`
          : ' ทุกพาร์ทหมดเวลาแล้ว คุณสามารถตรวจสอบภาพรวมและกดส่งข้อสอบได้';
        const msg = `หมดเวลาพาร์ท "${evt.meta.subjectNameTh} — ${evt.meta.sub_topic_label}" (โหมดล็อกพาร์ท)${moveText}`;
        state.examAlerts.unshift({ id: `part-${Date.now()}`, tone: 'danger', text: msg });
        showToast(msg, 'error');
      } else {
        const msg = `เกินเวลาพาร์ท "${evt.meta.subjectNameTh} — ${evt.meta.sub_topic_label}" แล้ว (โหมดเตือนจังหวะ: ยังทำต่อได้ โดยระบบจะนับเวลาเกินไว้ใช้วิเคราะห์)`;
        state.examAlerts.unshift({ id: `part-${Date.now()}`, tone: 'warn', text: msg });
        showToast(`เกินโควตาเวลาพาร์ท ${evt.meta.sub_topic_label} แล้ว`);
      }
      renderExamAlerts();
    },
    onStateChange: () => {
      if (state.view === 'exam') {
        renderExamWorkspace();
      }
    },
    onComplete: async (rawPayload) => {
      await handleExamCompleted(rawPayload);
    },
  });

  state.view = 'exam';
  render();
  state.engine.start();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

async function handleExamCompleted(rawPayload) {
  const previousHistory = await getQuestionHistory();
  const benchmarks = await getActiveBenchmarks();

  const summary = evaluateExamAttempt({
    questions: rawPayload.questions,
    answers: rawPayload.answers,
    flaggedIds: rawPayload.flaggedIds,
    questionTimes: rawPayload.questionTimes,
    partElapsedSeconds: rawPayload.partElapsedSeconds,
    partQuotaSeconds: rawPayload.partQuotaSeconds,
    benchmarks,
    previousHistory,
    totalElapsedSeconds: rawPayload.totalElapsedSeconds,
  });

  const attemptRecord = {
    attemptId: rawPayload.attemptId,
    timestamp: rawPayload.timestamp,
    studentName: rawPayload.studentName,
    examMode: rawPayload.examMode,
    sessionLabel: rawPayload.sessionLabel,
    timerMode: rawPayload.timerMode,
    isAutoSubmit: rawPayload.isAutoSubmit,
    questionTimes: rawPayload.questionTimes,
    summary,
    syncStatus: 'Pending',
    syncError: '',
    syncAttempts: 0,
  };

  // Layer 1 & 2: Save locally first ALWAYS
  await saveAttemptLocal(attemptRecord);
  await recordQuestionHistory(summary.itemReviews);

  state.engine = null;
  state.activeAttempt = attemptRecord;
  state.reviewFilter = 'all';
  state.view = 'results';

  await refreshDataStores();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (rawPayload.isAutoSubmit) {
    showToast('หมดเวลาสอบแล้ว ระบบส่งคำตอบอัตโนมัติและคำนวณผลเรียบร้อย', 'ok');
  } else {
    showToast('บันทึกผลสอบลงเครื่องแล้ว กำลังตรวจสอบการซิงค์ขึ้น Google Sheets...', 'ok');
  }

  // Attempt background sync to Google Apps Script
  const synced = await syncAttemptToGAS(attemptRecord);
  if (synced) {
    state.activeAttempt = synced;
    await refreshDataStores();
    if (state.view === 'results') {
      render();
    }
    if (synced.syncStatus === 'Synced') {
      showToast('ซิงค์ผลสอบขึ้น Google Sheets สำเร็จ', 'ok');
    }
  }
}

// ============================================================================
// MAIN RENDER DISPATCHER
// ============================================================================

function render() {
  updateTopBarState();

  switch (state.view) {
    case 'exam':
      renderExamWorkspace();
      break;
    case 'import':
      renderPdfImportView();
      break;
    case 'results':
      renderResultsView();
      break;
    case 'history':
      renderHistoryView();
      break;
    case 'sheets':
      renderSheetsSetupView();
      break;
    case 'setup':
    default:
      renderSetupView();
      break;
  }
}

// ============================================================================
// VIEW 1: SETUP & LAUNCH VIEW
// ============================================================================

function renderSetupView() {
  const cfg = getRuntimeConfig();
  const savedSnapshot = loadActiveExamSnapshot();
  const selectedSubjects = getSelectedSubjectsForSetup();
  const activeParts = getActivePartsForSubjects(selectedSubjects);
  const totalQuotaMin = activeParts.reduce((sum, p) => sum + Number(p.quotaMinutes || 0), 0);
  const totalQuestionsSelected =
    state.setupMode === 'full'
      ? state.questionBank.filter((q) => selectedSubjects.includes(q.subject)).length
      : Math.min(
          state.focusQuestionCount,
          state.questionBank.filter((q) => selectedSubjects.includes(q.subject)).length
        );

  const resumeBannerHtml = savedSnapshot
    ? `
      <div class="resume-banner">
        <div>
          <strong>พบชุดข้อสอบที่ยังทำค้างไว้: ${escapeHtml(savedSnapshot.sessionLabel)}</strong>
          <div class="meta-line" style="margin-top:4px;">
            <span>ตอบแล้ว ${Object.keys(savedSnapshot.answers || {}).length}/${(savedSnapshot.questions || []).length} ข้อ</span>
            <span class="meta-sep">·</span>
            <span class="tabular-nums">เวลาคงเหลือ ${formatClock(savedSnapshot.remainingSec, true)}</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-discard-resume">ล้างชุดค้างไว้</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-resume-exam">ทำข้อสอบต่อ</button>
        </div>
      </div>
    `
    : '';

  const fullSessionsHtml = Object.values(DEFAULT_CONFIG.SIMULATION_SESSIONS)
    .map((session) => {
      const qCount = state.questionBank.filter((q) => session.subjects.includes(q.subject)).length;
      const isSelected = state.selectedSession === session.id;
      return `
        <button
          type="button"
          class="radio-card ${isSelected ? 'is-selected' : ''}"
          data-select-session="${session.id}"
        >
          <div>
            <div class="radio-card-title">${escapeHtml(session.label)}</div>
            <div class="radio-card-desc">${escapeHtml(session.description)}</div>
          </div>
          <div class="radio-card-meta">${qCount} ข้อ</div>
        </button>
      `;
    })
    .join('');

  const focusControlsHtml = `
    <div style="margin-top:16px;">
      <label class="field-label">เลือกวิชาที่ต้องการฝึกซ้อม</label>
      <div class="subject-check-grid">
        ${DEFAULT_CONFIG.SUBJECT_ORDER.map((subjId) => {
          const meta = DEFAULT_CONFIG.SUBJECTS[subjId];
          const count = state.questionBank.filter((q) => q.subject === subjId).length;
          const checked = state.focusSubjects.has(subjId);
          return `
            <button
              type="button"
              class="subject-toggle ${checked ? 'is-checked' : ''}"
              data-toggle-subject="${subjId}"
            >
              <span>${checked ? '✓ ' : ''}${escapeHtml(meta.nameTh)}</span>
              <span class="tabular-nums" style="font-size:0.8rem;color:var(--ink-muted);">${count} ข้อ</span>
            </button>
          `;
        }).join('')}
      </div>

      <div class="form-row-2">
        <div>
          <label class="field-label" for="input-focus-count">จำนวนข้อสูงสุด</label>
          <input
            id="input-focus-count"
            type="number"
            min="1"
            max="200"
            class="input tabular-nums"
            value="${state.focusQuestionCount}"
          />
        </div>
        <div>
          <label class="field-label" for="input-focus-duration">เวลารวมที่กำหนด (นาที)</label>
          <input
            id="input-focus-duration"
            type="number"
            min="1"
            max="360"
            class="input tabular-nums"
            value="${state.focusDurationMinutes}"
          />
        </div>
      </div>
    </div>
  `;

  const quotaRowsHtml = activeParts
    .map(
      (part) => `
      <tr>
        <td>
          <strong>${escapeHtml(part.subjectNameTh)}</strong>
          <div style="font-size:0.8rem;color:var(--ink-muted);">${escapeHtml(part.label)}</div>
        </td>
        <td class="num">${part.questionCount} ข้อ</td>
        <td class="num">
          <input
            type="number"
            min="1"
            max="180"
            step="1"
            class="input input-sm tabular-nums quota-input"
            data-part-quota="${escapeHtml(part.partKey)}"
            value="${part.quotaMinutes}"
            aria-label="โควตาเวลา ${escapeHtml(part.label)} (นาที)"
          />
        </td>
      </tr>
    `
    )
    .join('');

  appRoot.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">จำลองการสอบเข้าเตรียมอุดมศึกษา แผนวิทย์–คณิต</h1>
        <p class="page-subtitle">
          ฝึกทำข้อสอบจับเวลาจริงพร้อมระบบคุมจังหวะรายพาร์ท คำนวณคะแนนถ่วงน้ำหนัก T-Score วิเคราะห์เวลาต่อข้อ และซิงค์ผลสอบเข้า Google Sheets
        </p>
      </div>
      <div class="meta-line">
        <span>แหล่งข้อสอบ: ${escapeHtml(state.questionBankSource)}</span>
        <span class="meta-sep">·</span>
        <span class="tabular-nums">${state.questionBank.length} ข้อพร้อมสอบ</span>
        <span class="meta-sep">·</span>
        <span class="tabular-nums">คลังข้อผิด ${state.mistakeBankIds.length} ข้อ</span>
      </div>
    </div>

    ${resumeBannerHtml}

    <div class="setup-grid">
      <!-- Left Column: Mode, Subjects, Candidate Name -->
      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>1. เลือกรูปแบบการสอบ</h2>
            <p>สลับระหว่างจำลองสนามสอบจริง (Full Simulation) หรือฝึกเฉพาะวิชา</p>
          </div>
          <div class="segmented" role="tablist">
            <button
              type="button"
              class="segmented-btn ${state.setupMode === 'full' ? 'is-active' : ''}"
              data-setup-mode="full"
            >Full Simulation</button>
            <button
              type="button"
              class="segmented-btn ${state.setupMode === 'focus' ? 'is-active' : ''}"
              data-setup-mode="focus"
            >Subject Focus</button>
          </div>
        </div>

        ${state.setupMode === 'full' ? `<div class="session-options">${fullSessionsHtml}</div>` : focusControlsHtml}

        <div class="form-row-2" style="margin-top:22px;padding-top:18px;border-top:1px solid var(--border-hairline);">
          <div>
            <label class="field-label" for="input-student-name">ชื่อผู้เข้าสอบ (สำหรับบันทึกผลลง Google Sheets)</label>
            <input
              id="input-student-name"
              type="text"
              class="input"
              placeholder="เช่น นักเรียนห้อง ม.3/1"
              value="${escapeHtml(cfg.studentName)}"
            />
          </div>
          <div>
            <label class="field-label" for="select-timer-mode">โหมดควบคุมเวลารายพาร์ท (Part Timer)</label>
            <select id="select-timer-mode" class="select">
              <option value="advisory" ${state.timerMode === 'advisory' ? 'selected' : ''}>
                Advisory Mode — เตือนเมื่อเกินโควตาและนับเวลาเกินต่อ (ทำต่อได้)
              </option>
              <option value="strict" ${state.timerMode === 'strict' ? 'selected' : ''}>
                Strict Part Timer — ล็อกพาร์ทเดิมและเลื่อนไปพาร์ทถัดไปเมื่อหมดโควตา
              </option>
            </select>
          </div>
        </div>

        <div class="weight-list" aria-label="น้ำหนักคะแนนแผนวิทย์-คณิต">
          ${DEFAULT_CONFIG.SUBJECT_ORDER.map((id) => {
            const s = DEFAULT_CONFIG.SUBJECTS[id];
            return `
              <div class="weight-item">
                <span class="weight-item-name">${escapeHtml(s.nameTh)}</span>
                <span class="weight-item-val">${s.weightPercent}%</span>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Right Column: Sub-topic Part Quotas & Launch CTA -->
      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>2. โควตาเวลารายพาร์ท (นาที)</h2>
            <p>ปรับจังหวะแต่ละหัวข้อย่อยก่อนเริ่มสอบ (รวมโควตา ${totalQuotaMin} นาที)</p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-reset-quotas">รีเซ็ตค่าเริ่มต้น</button>
        </div>

        <div class="quota-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>วิชา / พาร์ท</th>
                <th class="num">จำนวนข้อ</th>
                <th class="num">โควตา (นาที)</th>
              </tr>
            </thead>
            <tbody>
              ${quotaRowsHtml || '<tr><td colspan="3" style="color:var(--ink-muted);">ไม่พบหัวข้อย่อยในวิชาที่เลือก</td></tr>'}
            </tbody>
          </table>
        </div>

        <div style="margin-top:20px;display:flex;flex-direction:column;gap:10px;">
          <button type="button" class="btn btn-primary" id="btn-start-exam" style="width:100%;min-height:46px;">
            เริ่มทำข้อสอบ (${totalQuestionsSelected} ข้อ · ${
              state.setupMode === 'full'
                ? DEFAULT_CONFIG.SIMULATION_SESSIONS[state.selectedSession].durationMinutes
                : state.focusDurationMinutes
            } นาที)
          </button>
          ${
            state.mistakeBankIds.length > 0
              ? `<button type="button" class="btn btn-secondary" id="btn-quick-mistake-bank" style="width:100%;">
                   ฝึกซ้อมเฉพาะคลังข้อผิดและปักธง (${state.mistakeBankIds.length} ข้อ)
                 </button>`
              : ''
          }
        </div>
      </section>
    </div>
  `;

  // Bind Setup Interactions
  document.getElementById('btn-resume-exam')?.addEventListener('click', () => {
    if (savedSnapshot) startExamSession(savedSnapshot);
  });

  document.getElementById('btn-discard-resume')?.addEventListener('click', () => {
    clearActiveExamSnapshot();
    renderSetupView();
    showToast('ล้างชุดสอบที่ค้างไว้แล้ว');
  });

  document.querySelectorAll('[data-setup-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.setupMode = btn.getAttribute('data-setup-mode');
      renderSetupView();
    });
  });

  document.querySelectorAll('[data-select-session]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedSession = btn.getAttribute('data-select-session');
      renderSetupView();
    });
  });

  document.querySelectorAll('[data-toggle-subject]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-toggle-subject');
      if (state.focusSubjects.has(id)) {
        if (state.focusSubjects.size > 1) state.focusSubjects.delete(id);
      } else {
        state.focusSubjects.add(id);
      }
      renderSetupView();
    });
  });

  document.getElementById('input-focus-count')?.addEventListener('change', (e) => {
    state.focusQuestionCount = Math.max(1, Number(e.target.value) || 10);
    renderSetupView();
  });

  document.getElementById('input-focus-duration')?.addEventListener('change', (e) => {
    state.focusDurationMinutes = Math.max(1, Number(e.target.value) || 30);
    renderSetupView();
  });

  document.getElementById('input-student-name')?.addEventListener('change', (e) => {
    saveRuntimeSettings({ studentName: e.target.value });
  });

  document.getElementById('select-timer-mode')?.addEventListener('change', (e) => {
    state.timerMode = e.target.value === 'strict' ? 'strict' : 'advisory';
    saveRuntimeSettings({ timerMode: state.timerMode });
  });

  document.querySelectorAll('[data-part-quota]').forEach((input) => {
    input.addEventListener('change', (e) => {
      const key = e.target.getAttribute('data-part-quota');
      const val = Math.max(1, Math.min(180, Number(e.target.value) || 10));
      state.partQuotas[key] = val;
      saveRuntimeSettings({ customPartQuotas: { ...state.partQuotas } });
      renderSetupView();
    });
  });

  document.getElementById('btn-reset-quotas')?.addEventListener('click', () => {
    state.partQuotas = {};
    saveRuntimeSettings({ customPartQuotas: {} });
    for (const subj of DEFAULT_CONFIG.SUBJECT_ORDER) {
      for (const p of DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[subj] || []) {
        state.partQuotas[`${subj}::${p.sub_topic}`] = p.quotaMinutes;
      }
    }
    renderSetupView();
    showToast('รีเซ็ตโควตาเวลารายพาร์ทเป็นค่าเริ่มต้นแล้ว');
  });

  document.getElementById('btn-start-exam')?.addEventListener('click', launchConfiguredExam);
  document.getElementById('btn-quick-mistake-bank')?.addEventListener('click', () => launchMistakeBankExam('all'));
}

// ============================================================================
// VIEW 2: ACTIVE EXAM WORKSPACE
// ============================================================================

function renderExamWorkspace() {
  const engine = state.engine;
  if (!engine) {
    state.view = 'setup';
    render();
    return;
  }

  const q = engine.getCurrentQuestion();
  const partKey = engine.getCurrentPartKey();
  const partState = engine.getPartTimerState(partKey);
  const stats = engine.getStats();
  const isLocked = engine.isQuestionLocked(q);
  const selectedChoice = engine.answers[q.id] || null;
  const isFlagged = engine.flagged.has(q.id);
  const hasPassage = Boolean(q.passage_text && q.passage_text.trim());
  const subjMeta = DEFAULT_CONFIG.SUBJECTS[q.subject] || { nameTh: q.subject };

  const partTimerClass =
    partState?.severity === 'danger'
      ? 'is-danger'
      : partState?.severity === 'warning' || partState?.severity === 'low'
      ? 'is-warn'
      : partState?.severity === 'locked'
      ? 'is-locked'
      : '';

  const partTimerText = partState
    ? partState.isLocked
      ? 'ล็อกพาร์ทแล้ว'
      : partState.isOvertime
      ? `+${formatClock(partState.overtimeSec)}`
      : formatClock(partState.remainingSec)
    : '--:--';

  const partTimerSubLabel = partState
    ? partState.isLocked
      ? `พาร์ท: ${partState.sub_topic_label} (หมดโควตา)`
      : partState.isOvertime
      ? `เกินเวลาพาร์ท: ${partState.sub_topic_label}`
      : `พาร์ท: ${partState.sub_topic_label}`
    : 'เวลาพาร์ท';

  const mainTimerClass =
    engine.remainingSec <= 300 ? 'is-danger' : engine.remainingSec <= 900 ? 'is-warn' : '';

  const choicesHtml = Object.entries(q.choices)
    .map(([key, val]) => {
      const isSelected = selectedChoice === key;
      return `
        <button
          type="button"
          class="choice-btn ${isSelected ? 'is-selected' : ''}"
          data-choice="${escapeHtml(key)}"
          ${isLocked ? 'disabled' : ''}
        >
          <span class="choice-key">${escapeHtml(key)}</span>
          <span class="choice-text">${renderRichText(val)}</span>
        </button>
      `;
    })
    .join('');

  const figureHtml = q.image
    ? `
      <figure class="question-figure">
        <img
          src="${escapeHtml(DEFAULT_CONFIG.IMAGES_BASE_PATH + q.image)}"
          alt="รูปประกอบข้อสอบ ${escapeHtml(q.id)}"
          referrerpolicy="no-referrer"
          id="exam-question-img"
        />
        <figcaption>คลิกที่รูปเพื่อขยายเต็มหน้าจอ (${escapeHtml(q.image)})</figcaption>
      </figure>
    `
    : '';

  const passageColumnHtml = hasPassage
    ? `
      <aside class="passage-panel" aria-label="บทความประกอบคำถาม">
        <div class="passage-header">
          <span class="passage-title">บทความอ้างอิง · ชุด ${escapeHtml(q.passage_group || 'Reading')}</span>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-toggle-passage-size">
            ${state.passageLargeText ? 'ตัวอักษรปกติ' : 'ขยายตัวอักษร'}
          </button>
        </div>
        <div class="passage-body ${state.passageLargeText ? 'font-lg' : ''}">
          ${renderRichText(q.passage_text)}
        </div>
      </aside>
    `
    : '';

  const questionCardHtml = `
    <article class="question-panel">
      <div class="question-meta-header">
        <div>
          <div class="question-number-heading">
            ข้อที่ ${engine.currentIndex + 1} / ${engine.questions.length}
          </div>
          <div class="meta-line" style="margin-top:3px;">
            <span>${escapeHtml(subjMeta.nameTh)}</span>
            <span class="meta-sep">·</span>
            <span>${escapeHtml(getPartLabel(q.subject, q.sub_topic, q.sub_topic_label))}</span>
            <span class="meta-sep">·</span>
            <span class="tabular-nums">${escapeHtml(q.id)}</span>
          </div>
        </div>
        <div class="meta-line">
          <span>เวลาที่ใช้ข้อนี้:</span>
          <strong id="live-q-timer" class="tabular-nums" style="color:var(--ink-primary);">
            ${formatClock(engine.questionTimes[q.id] || 0)}
          </strong>
        </div>
      </div>

      ${
        isLocked
          ? `<div class="locked-notice">พาร์ทนี้หมดโควตาเวลาแล้ว (Strict Part Timer Mode) — ดูโจทย์ได้อย่างเดียว ไม่สามารถแก้ไขคำตอบได้</div>`
          : ''
      }

      <div class="question-stem">${renderRichText(q.question_text)}</div>
      ${figureHtml}
      <div class="choices-list">${choicesHtml}</div>

      <div class="question-actions">
        <div class="question-actions-group">
          <button
            type="button"
            class="btn btn-secondary"
            id="btn-prev-q"
            ${engine.currentIndex === 0 ? 'disabled' : ''}
          >ก่อนหน้า</button>
          <button
            type="button"
            class="btn btn-ghost"
            id="btn-clear-answer"
            ${!selectedChoice || isLocked ? 'disabled' : ''}
          >ล้างคำตอบ</button>
        </div>

        <div class="question-actions-group">
          <button
            type="button"
            class="btn ${isFlagged ? 'btn-flag-active' : 'btn-secondary'}"
            id="btn-flag-q"
          >${isFlagged ? '★ ปักธงทบทวนแล้ว' : '☆ ปักธงทบทวน'}</button>
          ${
            engine.currentIndex < engine.questions.length - 1
              ? `<button type="button" class="btn btn-primary" id="btn-next-q">ข้อถัดไป</button>`
              : `<button type="button" class="btn btn-primary" id="btn-finish-bottom">ตรวจทานและส่งข้อสอบ</button>`
          }
        </div>
      </div>
    </article>
  `;

  // Build Question Navigator grouped by Subject + Part
  const navigatorGroupsHtml = engine.partsOrder
    .map((pk) => {
      const pMeta = engine.partMeta[pk];
      const pState = engine.getPartTimerState(pk);
      const filteredIndices = pMeta.questionIndices.filter((idx) => {
        const item = engine.questions[idx];
        if (state.navFilter === 'unanswered') return !engine.answers[item.id];
        if (state.navFilter === 'flagged') return engine.flagged.has(item.id);
        return true;
      });

      if (filteredIndices.length === 0) return '';

      const buttons = filteredIndices
        .map((idx) => {
          const item = engine.questions[idx];
          const answered = Boolean(engine.answers[item.id]);
          const flagged = engine.flagged.has(item.id);
          const locked = engine.isQuestionLocked(item);
          const current = idx === engine.currentIndex;

          const classes = [
            'nav-q-btn',
            answered ? 'is-answered' : '',
            flagged ? 'is-flagged' : '',
            locked ? 'is-locked' : '',
            current ? 'is-current' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return `
            <button
              type="button"
              class="${classes}"
              data-jump-idx="${idx}"
              title="ข้อ ${idx + 1} (${escapeHtml(item.id)})${flagged ? ' - ปักธง' : ''}${answered ? ' - ตอบแล้ว' : ' - ยังไม่ทำ'}"
            >
              ${idx + 1}
              ${flagged ? '<span class="nav-flag-mark" aria-hidden="true">★</span>' : ''}
            </button>
          `;
        })
        .join('');

      const quotaStatusLabel = pState.isLocked
        ? 'ล็อกแล้ว'
        : pState.isOvertime
        ? `เกิน +${formatClock(pState.overtimeSec)}`
        : `${formatClock(pState.remainingSec)}`;

      return `
        <div class="nav-part-group">
          <div class="nav-part-title">
            <span>${escapeHtml(pMeta.subjectNameTh)} · ${escapeHtml(pMeta.sub_topic_label)}</span>
            <span class="nav-part-quota-tag" data-nav-part-clock="${escapeHtml(pk)}">${quotaStatusLabel}</span>
          </div>
          <div class="nav-grid">${buttons}</div>
        </div>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="exam-topbar">
      <div class="exam-topbar-inner">
        <div class="exam-title-group">
          <div class="exam-session-name">${escapeHtml(engine.sessionLabel)}</div>
          <div class="meta-line">
            <span>โหมดเวลา: ${engine.timerMode === 'strict' ? 'Strict Part Timer' : 'Advisory Mode'}</span>
            <span class="meta-sep">·</span>
            <span>ทำแล้ว ${stats.answeredCount}/${stats.total} ข้อ</span>
            <span class="meta-sep">·</span>
            <span>ปักธง ${stats.flaggedCount} ข้อ</span>
          </div>
        </div>

        <div class="exam-timers-cluster">
          <div id="live-part-timer-box" class="timer-readout ${partTimerClass}">
            <span id="live-part-timer-label" class="timer-readout-label">${escapeHtml(partTimerSubLabel)}</span>
            <span id="live-part-timer-val" class="timer-readout-value">${partTimerText}</span>
          </div>

          <div id="live-main-timer-box" class="timer-readout ${mainTimerClass}">
            <span class="timer-readout-label">เวลารวมคงเหลือ</span>
            <span id="live-main-timer-val" class="timer-readout-value">${formatClock(engine.remainingSec, true)}</span>
          </div>

          <button type="button" class="btn btn-secondary btn-sm" id="btn-pause-leave">พักชั่วคราว</button>
          <button type="button" class="btn btn-primary" id="btn-submit-exam">ส่งข้อสอบ</button>
        </div>
      </div>
    </div>

    <div id="exam-alerts-region" class="exam-alert-stack"></div>

    <div class="exam-workspace">
      <div class="${hasPassage ? 'question-stage-split' : ''}">
        ${passageColumnHtml}
        ${questionCardHtml}
      </div>

      <aside class="navigator-sidebar" aria-label="แผนผังข้อสอบ">
        <div class="nav-summary-bar">
          <strong>Question Navigator</strong>
          <span class="tabular-nums">${stats.answeredCount}/${stats.total}</span>
        </div>

        <div class="nav-filter-row">
          <button type="button" class="nav-filter-btn ${state.navFilter === 'all' ? 'is-active' : ''}" data-nav-filter="all">ทั้งหมด</button>
          <button type="button" class="nav-filter-btn ${state.navFilter === 'unanswered' ? 'is-active' : ''}" data-nav-filter="unanswered">ยังไม่ทำ (${stats.unansweredCount})</button>
          <button type="button" class="nav-filter-btn ${state.navFilter === 'flagged' ? 'is-active' : ''}" data-nav-filter="flagged">ปักธง (${stats.flaggedCount})</button>
        </div>

        ${navigatorGroupsHtml || '<p style="font-size:0.84rem;color:var(--ink-muted);padding:12px 0;">ไม่มีข้อสอบในตัวกรองนี้</p>'}

        <div class="nav-legend">
          <div class="legend-item"><span class="legend-swatch is-answered">✓</span> ทำแล้ว</div>
          <div class="legend-item"><span class="legend-swatch is-flagged">★</span> ปักธงทบทวน</div>
          <div class="legend-item"><span class="legend-swatch"></span> ยังไม่ทำ</div>
          <div class="legend-item"><span class="legend-swatch is-locked">×</span> พาร์ทถูกล็อก</div>
        </div>
      </aside>
    </div>
  `;

  renderExamAlerts();

  // Image error fallback + click-to-zoom lightbox
  const imgEl = document.getElementById('exam-question-img');
  if (imgEl) {
    imgEl.addEventListener('error', () => {
      const fig = imgEl.closest('.question-figure');
      if (fig) {
        fig.innerHTML = `<div class="figure-fallback">ไม่พบไฟล์รูปภาพ "${escapeHtml(q.image)}" ในโฟลเดอร์ ./images/</div>`;
      }
    });
    imgEl.addEventListener('click', () => {
      openModal({
        title: `รูปประกอบข้อ ${q.id}`,
        wide: true,
        bodyHtml: `<img src="${escapeHtml(DEFAULT_CONFIG.IMAGES_BASE_PATH + q.image)}" alt="รูปประกอบข้อสอบ ${escapeHtml(q.id)}" referrerpolicy="no-referrer" style="width:100%;height:auto;border-radius:8px;" />`,
        actionsHtml: '<button type="button" class="btn btn-primary" id="modal-close-img">ปิดหน้าต่าง</button>',
      });
      document.getElementById('modal-close-img')?.addEventListener('click', closeModal);
    });
  }

  // Bind Choice Selection & Actions
  document.querySelectorAll('[data-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      engine.selectAnswer(btn.getAttribute('data-choice'));
    });
  });

  document.getElementById('btn-prev-q')?.addEventListener('click', () => engine.prevQuestion());
  document.getElementById('btn-next-q')?.addEventListener('click', () => engine.nextQuestion());
  document.getElementById('btn-clear-answer')?.addEventListener('click', () => engine.clearAnswer());
  document.getElementById('btn-flag-q')?.addEventListener('click', () => engine.toggleFlag());
  document.getElementById('btn-toggle-passage-size')?.addEventListener('click', () => {
    state.passageLargeText = !state.passageLargeText;
    renderExamWorkspace();
  });

  document.querySelectorAll('[data-jump-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      engine.goToIndex(Number(btn.getAttribute('data-jump-idx')));
    });
  });

  document.querySelectorAll('[data-nav-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.navFilter = btn.getAttribute('data-nav-filter');
      renderExamWorkspace();
    });
  });

  document.getElementById('btn-pause-leave')?.addEventListener('click', () => navigateTo('setup'));
  document.getElementById('btn-submit-exam')?.addEventListener('click', openSubmitConfirmModal);
  document.getElementById('btn-finish-bottom')?.addEventListener('click', openSubmitConfirmModal);
}

function renderExamAlerts() {
  const container = document.getElementById('exam-alerts-region');
  if (!container) return;

  container.innerHTML = state.examAlerts
    .slice(0, 3)
    .map(
      (alert) => `
      <div class="exam-alert is-${alert.tone}">
        <span>${escapeHtml(alert.text)}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-dismiss-alert="${alert.id}">รับทราบ</button>
      </div>
    `
    )
    .join('');

  container.querySelectorAll('[data-dismiss-alert]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-dismiss-alert');
      state.examAlerts = state.examAlerts.filter((a) => a.id !== id);
      renderExamAlerts();
    });
  });
}

/**
 * Lightweight 1-second DOM patcher so timers tick smoothly without re-rendering KaTeX or losing scroll
 */
function updateLiveExamTimers({ remainingSec, currentQuestionTimeSec, partTimer }) {
  const mainVal = document.getElementById('live-main-timer-val');
  const mainBox = document.getElementById('live-main-timer-box');
  if (mainVal) mainVal.textContent = formatClock(remainingSec, true);
  if (mainBox) {
    mainBox.classList.toggle('is-danger', remainingSec <= 300);
    mainBox.classList.toggle('is-warn', remainingSec > 300 && remainingSec <= 900);
  }

  const qVal = document.getElementById('live-q-timer');
  if (qVal) qVal.textContent = formatClock(currentQuestionTimeSec);

  if (partTimer) {
    const pVal = document.getElementById('live-part-timer-val');
    const pLabel = document.getElementById('live-part-timer-label');
    const pBox = document.getElementById('live-part-timer-box');

    if (pVal) {
      pVal.textContent = partTimer.isLocked
        ? 'ล็อกพาร์ทแล้ว'
        : partTimer.isOvertime
        ? `+${formatClock(partTimer.overtimeSec)}`
        : formatClock(partTimer.remainingSec);
    }
    if (pLabel) {
      pLabel.textContent = partTimer.isLocked
        ? `พาร์ท: ${partTimer.sub_topic_label} (หมดโควตา)`
        : partTimer.isOvertime
        ? `เกินเวลาพาร์ท: ${partTimer.sub_topic_label}`
        : `พาร์ท: ${partTimer.sub_topic_label}`;
    }
    if (pBox) {
      pBox.classList.remove('is-warn', 'is-danger', 'is-locked');
      if (partTimer.severity === 'danger') pBox.classList.add('is-danger');
      else if (partTimer.severity === 'warning' || partTimer.severity === 'low') pBox.classList.add('is-warn');
      else if (partTimer.severity === 'locked') pBox.classList.add('is-locked');
    }

    const navClock = document.querySelector(`[data-nav-part-clock="${CSS.escape(partTimer.partKey)}"]`);
    if (navClock) {
      navClock.textContent = partTimer.isLocked
        ? 'ล็อกแล้ว'
        : partTimer.isOvertime
        ? `เกิน +${formatClock(partTimer.overtimeSec)}`
        : formatClock(partTimer.remainingSec);
    }
  }
}

function openSubmitConfirmModal() {
  const engine = state.engine;
  if (!engine) return;
  const stats = engine.getStats();

  openModal({
    title: 'ยืนยันการส่งข้อสอบ',
    bodyHtml: `
      <p>คุณทำข้อสอบไปแล้ว <strong>${stats.answeredCount} / ${stats.total} ข้อ</strong></p>
      <div class="meta-line" style="margin-top:10px;">
        <span>ยังไม่ทำ: ${stats.unansweredCount} ข้อ</span>
        <span class="meta-sep">·</span>
        <span>ปักธงทบทวน: ${stats.flaggedCount} ข้อ</span>
        <span class="meta-sep">·</span>
        <span class="tabular-nums">เวลาเหลือ: ${formatClock(engine.remainingSec, true)}</span>
      </div>
      <p style="margin-top:12px;">เมื่อส่งข้อสอบแล้ว ระบบจะคำนวณคะแนนถ่วงน้ำหนัก T-Score วิเคราะห์จังหวะรายพาร์ท และบันทึกผลสอบทันที</p>
    `,
    actionsHtml: `
      <button type="button" class="btn btn-secondary" id="modal-cancel-submit">กลับไปตรวจทาน</button>
      <button type="button" class="btn btn-primary" id="modal-confirm-submit">ยืนยันส่งข้อสอบ</button>
    `,
  });

  document.getElementById('modal-cancel-submit')?.addEventListener('click', closeModal);
  document.getElementById('modal-confirm-submit')?.addEventListener('click', () => {
    closeModal();
    engine.submit(false);
  });
}

// ============================================================================
// VIEW 3: RESULTS & DIAGNOSTIC ANALYTICS VIEW
// ============================================================================

function renderResultsView() {
  const attempt = state.activeAttempt || state.attempts[0];
  if (!attempt) {
    appRoot.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">ผลวิเคราะห์การสอบ</h1>
          <p class="page-subtitle">ยังไม่มีประวัติการทำข้อสอบในเครื่อง เริ่มทำชุดจำลองเพื่อดู T-Score และการวิเคราะห์จังหวะรายพาร์ท</p>
        </div>
      </div>
      <div class="surface" style="text-align:center;padding:48px 24px;">
        <h2 style="font-size:1.1rem;margin-bottom:8px;">ยังไม่มีผลสอบสำหรับแสดงรายงาน</h2>
        <p style="color:var(--ink-muted);margin-bottom:20px;">คุณสามารถเริ่มทำชุดตัวอย่าง 18 ข้อได้ทันทีโดยไม่ต้องตั้งค่าเพิ่มเติม</p>
        <button type="button" class="btn btn-primary" id="btn-empty-go-setup">ไปหน้าจัดชุดสอบ</button>
      </div>
    `;
    document.getElementById('btn-empty-go-setup')?.addEventListener('click', () => navigateTo('setup'));
    return;
  }

  const s = attempt.summary;
  const careless = s.carelessAnalysis;
  const syncClass =
    attempt.syncStatus === 'Synced' ? 'is-ok' : attempt.syncStatus === 'Error' ? 'is-danger' : 'is-warn';

  const subjectRowsHtml = s.subjectBreakdown
    .map(
      (row) => `
      <tr>
        <td>
          <strong>${escapeHtml(row.nameTh)}</strong>
          <div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(row.benchmarkSource)}</div>
        </td>
        <td class="num">${row.weightPercent}%</td>
        <td class="num">${row.correct}/${row.total}</td>
        <td class="num">${row.rawPercent.toFixed(1)}%</td>
        <td class="num">${row.weightedPoints.toFixed(2)} / ${row.maxWeightedPoints}</td>
        <td class="num">${row.benchmarkMean} ± ${row.benchmarkSD}</td>
        <td class="num"><strong>${row.tScore.toFixed(2)}</strong></td>
        <td class="num">${formatDurationShort(row.avgTimeSec)}</td>
      </tr>
    `
    )
    .join('');

  const partRowsHtml = s.partBreakdown
    .map((p) => {
      const barWidth = Math.min(100, Math.max(4, p.utilizationPercent));
      const barClass =
        p.pacingCode === 'over_red'
          ? 'is-over-red'
          : p.pacingCode === 'over_warn'
          ? 'is-over-warn'
          : p.pacingCode === 'tight'
          ? 'is-tight'
          : '';
      const statusClass =
        p.pacingCode === 'over_red'
          ? 'is-danger'
          : p.pacingCode === 'over_warn'
          ? 'is-warn'
          : 'is-ok';

      return `
        <tr>
          <td>
            <strong>${escapeHtml(p.subjectNameTh)}</strong>
            <div style="font-size:0.8rem;color:var(--ink-muted);">${escapeHtml(p.sub_topic_label)}</div>
          </td>
          <td class="num">${p.correct}/${p.total} (${p.accuracyPercent}%)</td>
          <td class="num">${p.quotaMinutes} น.</td>
          <td class="num">${formatDurationShort(p.actualSec)}</td>
          <td>
            <span class="pacing-bar-track">
              <span class="pacing-bar-fill ${barClass}" style="width:${barWidth}%;"></span>
            </span>
            <span class="status-text ${statusClass}">${escapeHtml(p.pacingStatus)}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  const filteredReviews = s.itemReviews.filter((item) => {
    if (state.reviewFilter === 'wrong') return !item.isCorrect;
    if (state.reviewFilter === 'flagged') return item.isFlagged;
    if (state.reviewFilter === 'wasted') return item.isWastedTime;
    if (state.reviewFilter === 'careless') return item.isRushedWrong || item.isRegressionWrong;
    return true;
  });

  const reviewCardsHtml = filteredReviews
    .map((item) => {
      const verdictText = item.isCorrect
        ? 'ตอบถูก'
        : item.selected === null
        ? 'ไม่ได้ตอบ'
        : `ตอบผิด (เลือก ${item.selected} · เฉลย ${item.answer})`;
      const verdictClass = item.isCorrect ? 'is-ok' : 'is-danger';

      const flags = [];
      if (item.isFlagged) flags.push('<span class="status-text is-warn">★ ปักธงทบทวน</span>');
      if (item.isWastedTime) flags.push('<span class="status-text is-danger">▲ เสียเวลาเปล่า</span>');
      if (item.isRushedWrong) flags.push('<span class="status-text is-warn">! ตอบเร็วผิดปกติ</span>');
      if (item.isRegressionWrong) flags.push('<span class="status-text is-danger">! เคยทำถูกแต่รอบนี้ผิด</span>');

      const choicesGrid = Object.entries(item.choices)
        .map(([k, v]) => {
          const isAnswer = k === item.answer;
          const isWrongPick = !item.isCorrect && k === item.selected;
          return `
            <div class="review-choice ${isAnswer ? 'is-correct' : isWrongPick ? 'is-wrong-pick' : ''}">
              <strong>${escapeHtml(k)}.</strong> ${renderRichText(v)}
              ${isAnswer ? ' <span class="status-text is-ok">(เฉลย)</span>' : ''}
              ${isWrongPick ? ' <span class="status-text is-danger">(คำตอบของคุณ)</span>' : ''}
            </div>
          `;
        })
        .join('');

      return `
        <article class="review-item">
          <div class="review-item-header">
            <div>
              <strong>ข้อ ${item.index} (${escapeHtml(item.id)})</strong>
              <span class="meta-sep"> · </span>
              <span style="font-size:0.86rem;color:var(--ink-muted);">${escapeHtml(item.subjectNameTh)} — ${escapeHtml(item.sub_topic_label)}</span>
            </div>
            <div class="review-flags">
              <span class="status-text ${verdictClass}">${escapeHtml(verdictText)}</span>
              <span class="meta-sep">·</span>
              <span class="tabular-nums" style="color:var(--ink-muted);">
                ใช้เวลา ${formatDurationShort(item.timeSpent)} (เฉลี่ยวิชา ${formatDurationShort(item.subjectAvgTimeSec)})
              </span>
              ${flags.length ? '<span class="meta-sep">·</span>' + flags.join(' ') : ''}
            </div>
          </div>

          <div style="font-size:0.96rem;line-height:1.7;white-space:pre-line;">
            ${renderRichText(item.question_text)}
          </div>

          <div class="review-choices">${choicesGrid}</div>

          <div class="explanation-box">
            <div class="explanation-title">เฉลยละเอียด</div>
            <div>${renderRichText(item.explanation || 'ยังไม่มีคำอธิบายเฉลยสำหรับข้อนี้')}</div>
          </div>
        </article>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">ผลวิเคราะห์การสอบ: ${escapeHtml(attempt.sessionLabel)}</h1>
        <div class="meta-line" style="margin-top:6px;">
          <span>ผู้เข้าสอบ: ${escapeHtml(attempt.studentName || 'ผู้เข้าสอบทั่วไป')}</span>
          <span class="meta-sep">·</span>
          <span>วันที่สอบ: ${escapeHtml(new Date(attempt.timestamp).toLocaleString('th-TH'))}</span>
          <span class="meta-sep">·</span>
          <span>สถานะซิงค์: <strong class="status-text ${syncClass}">${escapeHtml(attempt.syncStatus)}</strong></span>
          ${attempt.syncError ? `<span class="meta-sep">·</span><span style="color:var(--ink-muted);">${escapeHtml(attempt.syncError)}</span>` : ''}
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        ${
          attempt.syncStatus !== 'Synced'
            ? `<button type="button" class="btn btn-secondary" id="btn-retry-single-sync" ${state.isSyncing ? 'disabled' : ''}>
                 ${state.isSyncing ? 'กำลังซิงค์...' : 'Retry Sync ขึ้น Google Sheets'}
               </button>`
            : ''
        }
        ${
          s.mistakeBankIds.length > 0
            ? `<button type="button" class="btn btn-primary" id="btn-practice-attempt-mistakes">
                 สร้างชุดซ้อมใหม่จากข้อที่ผิด / ปักธง (${s.mistakeBankIds.length} ข้อ)
               </button>`
            : `<button type="button" class="btn btn-primary" id="btn-new-exam">ทำชุดสอบใหม่</button>`
        }
      </div>
    </div>

    <!-- Top KPI Strip -->
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="kpi-label">คะแนนดิบ (Raw Score)</div>
        <div class="kpi-value">${s.rawPercent.toFixed(1)}%</div>
        <div class="kpi-sub tabular-nums">ถูก ${s.totalCorrect} จาก ${s.totalQuestions} ข้อ</div>
      </div>

      <div class="kpi-card is-accent">
        <div class="kpi-label">คะแนนถ่วงน้ำหนัก (วิทย์–คณิต)</div>
        <div class="kpi-value">${s.weightedScore.toFixed(2)}</div>
        <div class="kpi-sub">เทียบฐาน 100 (น้ำหนักชุดนี้ ${s.activeWeightPercent}%)</div>
      </div>

      <div class="kpi-card is-sky">
        <div class="kpi-label">T-Score รวมประเมิน</div>
        <div class="kpi-value">${s.compositeTScore.toFixed(2)}</div>
        <div class="kpi-sub">T = 50 + 10 × (X − X̄) / SD</div>
      </div>

      <div class="kpi-card ${s.wastedTimeCount > 0 ? 'is-warn' : ''}">
        <div class="kpi-label">เวลาเฉลี่ยต่อข้อ</div>
        <div class="kpi-value">${formatDurationShort(s.avgTimePerQuestion)}</div>
        <div class="kpi-sub">พบข้อ "เสียเวลาเปล่า" ${s.wastedTimeCount} ข้อ</div>
      </div>

      <div class="kpi-card ${careless.tone === 'high' ? 'is-danger' : careless.tone === 'medium' ? 'is-warn' : 'is-ok'}">
        <div class="kpi-label">ดัชนีความประมาท (Careless Index)</div>
        <div class="kpi-value">${careless.index}/100</div>
        <div class="kpi-sub">${escapeHtml(careless.level)}</div>
      </div>
    </div>

    <!-- Subject Breakdown Table -->
    <section class="surface">
      <div class="section-heading">
        <div>
          <h2>คะแนนและ T-Score แยกรายวิชา</h2>
          <p>คำนวณน้ำหนักตามเกณฑ์แผนวิทย์–คณิต (คณิต 25%, วิทย์ 25%, อังกฤษ 25%, ไทย 12.5%, สังคม 12.5%)</p>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>วิชา</th>
              <th class="num">น้ำหนัก</th>
              <th class="num">ถูก/ทั้งหมด</th>
              <th class="num">คะแนนดิบ (%)</th>
              <th class="num">คะแนนถ่วงน้ำหนัก</th>
              <th class="num">เกณฑ์อ้างอิง (X̄ ± SD)</th>
              <th class="num">T-Score</th>
              <th class="num">เฉลี่ย/ข้อ</th>
            </tr>
          </thead>
          <tbody>${subjectRowsHtml}</tbody>
        </table>
      </div>
    </section>

    <!-- Sub-Topic / Part Pacing Breakdown -->
    <section class="surface section-block">
      <div class="section-heading">
        <div>
          <h2>วิเคราะห์ความแม่นยำและจังหวะเวลารายพาร์ท (Sub-Topic Pacing)</h2>
          <p>เปรียบเทียบเวลาที่ใช้จริงกับโควตาเวลาที่ตั้งไว้ในแต่ละหัวข้อย่อย เพื่อหาจุดคอขวดในการบริหารเวลา</p>
        </div>
        <div class="meta-line">
          <span>ตอบเร็วผิดปกติ: ${careless.rushedWrongCount} ข้อ</span>
          <span class="meta-sep">·</span>
          <span>เคยทำถูกแต่รอบนี้ผิด: ${careless.regressionWrongCount} ข้อ</span>
          <span class="meta-sep">·</span>
          <span>เสียเวลาเปล่า: ${s.wastedTimeCount} ข้อ</span>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>วิชา / พาร์ท</th>
              <th class="num">ความแม่นยำ</th>
              <th class="num">โควตาที่ตั้งไว้</th>
              <th class="num">เวลาที่ใช้จริง</th>
              <th>สรุปการคุมเวลา</th>
            </tr>
          </thead>
          <tbody>${partRowsHtml}</tbody>
        </table>
      </div>
    </section>

    <!-- Item-by-Item Explanations -->
    <section class="section-block">
      <div class="section-heading">
        <div>
          <h2>เฉลยละเอียดรายข้อและสัญญาณเตือนความเสี่ยง</h2>
          <p>แสดงเวลาที่ใช้เทียบค่าเฉลี่ยวิชา พร้อมตัวกรองเฉพาะข้อที่ผิด ปักธง เสียเวลาเปล่า หรือเสี่ยงประมาท</p>
        </div>
        <div class="segmented">
          <button type="button" class="segmented-btn ${state.reviewFilter === 'all' ? 'is-active' : ''}" data-review-filter="all">ทั้งหมด (${s.totalQuestions})</button>
          <button type="button" class="segmented-btn ${state.reviewFilter === 'wrong' ? 'is-active' : ''}" data-review-filter="wrong">ตอบผิด (${s.totalWrong})</button>
          <button type="button" class="segmented-btn ${state.reviewFilter === 'flagged' ? 'is-active' : ''}" data-review-filter="flagged">ปักธง (${s.flaggedIds.length})</button>
          <button type="button" class="segmented-btn ${state.reviewFilter === 'wasted' ? 'is-active' : ''}" data-review-filter="wasted">เสียเวลาเปล่า (${s.wastedTimeCount})</button>
          <button type="button" class="segmented-btn ${state.reviewFilter === 'careless' ? 'is-active' : ''}" data-review-filter="careless">เสี่ยงประมาท (${careless.carelessItemsCount})</button>
        </div>
      </div>

      <div class="review-list">
        ${reviewCardsHtml || '<div class="surface" style="text-align:center;color:var(--ink-muted);">ไม่พบข้อสอบที่ตรงกับตัวกรองนี้</div>'}
      </div>
    </section>
  `;

  document.querySelectorAll('[data-review-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.reviewFilter = btn.getAttribute('data-review-filter');
      renderResultsView();
    });
  });

  document.getElementById('btn-practice-attempt-mistakes')?.addEventListener('click', () => {
    launchMistakeBankExam('all', s.mistakeBankIds);
  });

  document.getElementById('btn-new-exam')?.addEventListener('click', () => navigateTo('setup'));

  document.getElementById('btn-retry-single-sync')?.addEventListener('click', async () => {
    state.isSyncing = true;
    renderResultsView();
    const updated = await syncAttemptToGAS(attempt);
    state.isSyncing = false;
    if (updated) state.activeAttempt = updated;
    await refreshDataStores();
    renderResultsView();
    showToast(
      updated?.syncStatus === 'Synced' ? 'ซิงค์ขึ้น Google Sheets สำเร็จ' : updated?.syncError || 'ซิงค์ไม่สำเร็จ',
      updated?.syncStatus === 'Synced' ? 'ok' : 'error'
    );
  });
}

// ============================================================================
// VIEW 4: MISTAKE BANK, HISTORY, SYNC QUEUE & JSON BACKUP
// ============================================================================

function renderHistoryView() {
  const pendingCount = state.attempts.filter((a) => a.syncStatus !== 'Synced').length;
  const mistakeQuestions = state.questionBank.filter((q) => state.mistakeBankIds.includes(q.id));
  const filteredMistakes =
    state.mistakeFilterSubject === 'all'
      ? mistakeQuestions
      : mistakeQuestions.filter((q) => q.subject === state.mistakeFilterSubject);

  const attemptRows = state.attempts
    .map((a) => {
      const statusClass =
        a.syncStatus === 'Synced' ? 'is-ok' : a.syncStatus === 'Error' ? 'is-danger' : 'is-warn';
      return `
        <tr>
          <td class="tabular-nums">${escapeHtml(new Date(a.timestamp).toLocaleString('th-TH'))}</td>
          <td>
            <strong>${escapeHtml(a.sessionLabel)}</strong>
            <div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(a.attemptId)}</div>
          </td>
          <td class="num">${a.summary.totalCorrect}/${a.summary.totalQuestions} (${a.summary.rawPercent.toFixed(1)}%)</td>
          <td class="num">${a.summary.weightedScore.toFixed(2)}</td>
          <td class="num"><strong>${a.summary.compositeTScore.toFixed(2)}</strong></td>
          <td class="num">${a.summary.carelessAnalysis.index}</td>
          <td>
            <span class="status-text ${statusClass}">${escapeHtml(a.syncStatus)}</span>
            ${a.syncError ? `<div style="font-size:0.75rem;color:var(--ink-muted);max-width:220px;">${escapeHtml(a.syncError)}</div>` : ''}
          </td>
          <td style="white-space:nowrap;text-align:right;">
            <button type="button" class="btn btn-secondary btn-sm" data-view-attempt="${escapeHtml(a.attemptId)}">ดูรายงาน</button>
            ${
              a.syncStatus !== 'Synced'
                ? `<button type="button" class="btn btn-ghost btn-sm" data-retry-attempt="${escapeHtml(a.attemptId)}">Retry Sync</button>`
                : ''
            }
          </td>
        </tr>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">คลังข้อผิดพลาด ประวัติการสอบ และคิวซิงค์</h1>
        <p class="page-subtitle">จัดเก็บข้อมูลแบบ 2 ชั้น (IndexedDB + LocalStorage) ซิงค์ขึ้น Google Sheets อัตโนมัติ และสำรองข้อมูลเป็นไฟล์ JSON ได้</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" class="btn btn-secondary" id="btn-export-json">Export JSON</button>
        <label class="btn btn-secondary" for="input-import-json" style="cursor:pointer;">
          Import JSON
          <input id="input-import-json" type="file" accept="application/json" class="hidden" />
        </label>
        ${
          pendingCount > 0
            ? `<button type="button" class="btn btn-primary" id="btn-retry-all-sync" ${state.isSyncing ? 'disabled' : ''}>
                 ${state.isSyncing ? 'กำลังซิงค์...' : `Retry Sync ทั้งหมด (${pendingCount})`}
               </button>`
            : ''
        }
      </div>
    </div>

    <!-- Mistake Bank Panel -->
    <section class="surface">
      <div class="section-heading">
        <div>
          <h2>Mistake Bank — คลังข้อที่ผิดและปักธง (${mistakeQuestions.length} ข้อ)</h2>
          <p>คัดกรองข้อที่ตอบผิดล่าสุดหรือเคยปักธงทบทวน เพื่อสร้างชุดสอบซ่อมเฉพาะจุด</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
          <select id="select-mistake-subject" class="select input-sm" style="width:auto;min-width:170px;">
            <option value="all" ${state.mistakeFilterSubject === 'all' ? 'selected' : ''}>ทุกวิชา (${mistakeQuestions.length} ข้อ)</option>
            ${DEFAULT_CONFIG.SUBJECT_ORDER.map((id) => {
              const cnt = mistakeQuestions.filter((q) => q.subject === id).length;
              return `<option value="${id}" ${state.mistakeFilterSubject === id ? 'selected' : ''}>${escapeHtml(DEFAULT_CONFIG.SUBJECTS[id].nameTh)} (${cnt} ข้อ)</option>`;
            }).join('')}
          </select>
          <button
            type="button"
            class="btn btn-primary"
            id="btn-launch-mistake-bank"
            ${filteredMistakes.length === 0 ? 'disabled' : ''}
          >เริ่มซ้อม Mistake Bank (${filteredMistakes.length} ข้อ)</button>
        </div>
      </div>

      ${
        filteredMistakes.length > 0
          ? `<div class="meta-line">
              ${filteredMistakes
                .slice(0, 12)
                .map((q) => `<span class="tabular-nums">${escapeHtml(q.id)}</span>`)
                .join('<span class="meta-sep">·</span>')}
              ${filteredMistakes.length > 12 ? `<span>และอีก ${filteredMistakes.length - 12} ข้อ</span>` : ''}
            </div>`
          : '<p style="font-size:0.9rem;color:var(--ink-muted);">ยังไม่มีข้อที่ผิดหรือปักธงในหมวดนี้</p>'
      }
    </section>

    <!-- Attempt History & Sync Queue -->
    <section class="surface section-block">
      <div class="section-heading">
        <div>
          <h2>ประวัติการสอบและสถานะคิวซิงค์ (${state.attempts.length} ครั้ง)</h2>
          <p>ผลสอบทุกครั้งจะบันทึกไว้ในเครื่องก่อนเสมอและแสดงสถานะ Synced / Pending / Error อย่างชัดเจน</p>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>วันเวลา</th>
              <th>ชุดสอบ</th>
              <th class="num">คะแนนดิบ</th>
              <th class="num">ถ่วงน้ำหนัก</th>
              <th class="num">T-Score</th>
              <th class="num">ประมาท</th>
              <th>สถานะซิงค์</th>
              <th class="num">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${attemptRows || '<tr><td colspan="8" style="text-align:center;color:var(--ink-muted);padding:24px;">ยังไม่มีประวัติการทำข้อสอบ</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('select-mistake-subject')?.addEventListener('change', (e) => {
    state.mistakeFilterSubject = e.target.value;
    renderHistoryView();
  });

  document.getElementById('btn-launch-mistake-bank')?.addEventListener('click', () => {
    launchMistakeBankExam(state.mistakeFilterSubject);
  });

  document.querySelectorAll('[data-view-attempt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-view-attempt');
      const found = state.attempts.find((a) => a.attemptId === id);
      if (found) {
        state.activeAttempt = found;
        state.reviewFilter = 'all';
        navigateTo('results');
      }
    });
  });

  document.querySelectorAll('[data-retry-attempt]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-retry-attempt');
      const found = state.attempts.find((a) => a.attemptId === id);
      if (!found) return;
      state.isSyncing = true;
      renderHistoryView();
      const updated = await syncAttemptToGAS(found);
      state.isSyncing = false;
      await refreshDataStores();
      renderHistoryView();
      showToast(
        updated?.syncStatus === 'Synced' ? 'ซิงค์สำเร็จ' : updated?.syncError || 'ซิงค์ไม่สำเร็จ',
        updated?.syncStatus === 'Synced' ? 'ok' : 'error'
      );
    });
  });

  document.getElementById('btn-retry-all-sync')?.addEventListener('click', async () => {
    state.isSyncing = true;
    renderHistoryView();
    const res = await retryAllPendingSyncs();
    state.isSyncing = false;
    await refreshDataStores();
    renderHistoryView();
    showToast(`ซิงค์สำเร็จ ${res.synced}/${res.total} รายการ`, res.failed === 0 ? 'ok' : 'error');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', async () => {
    const jsonStr = await exportAllDataJSON();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `triam-udom-mock-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('ส่งออกไฟล์สำรองข้อมูล JSON เรียบร้อย', 'ok');
  });

  document.getElementById('input-import-json')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const info = await importAllDataJSON(text);
      await refreshDataStores();
      renderHistoryView();
      showToast(`นำเข้าข้อมูลสำเร็จ (${info.importedAttempts} รายการ, รวม ${info.totalAttempts} รายการ)`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'นำเข้าไฟล์ไม่สำเร็จ', 'error');
    }
  });
}

// ============================================================================
// VIEW 5: GOOGLE SHEETS + GAS CONFIGURATION & SCHEMA VIEW
// ============================================================================

async function renderSheetsSetupView() {
  const cfg = getRuntimeConfig();
  const cachedQuestions = await getCachedQuestions();

  if (!state.gasScriptPreview) {
    try {
      const res = await fetch('./gas/Code.gs');
      if (res.ok) state.gasScriptPreview = await res.text();
    } catch {
      state.gasScriptPreview = '// เปิดไฟล์ gas/Code.gs ในโปรเจกต์เพื่อคัดลอกโค้ดไปวางใน Google Apps Script';
    }
  }

  appRoot.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">เชื่อมต่อ Google Sheets ผ่าน Apps Script (GAS)</h1>
        <p class="page-subtitle">ตั้งค่าปลายทาง Web App เพื่อดึงโจทย์จากชีต Questions, ค่าเฉลี่ย/SD จากชีต Benchmarks และบันทึกผลสอบลงชีต Results</p>
      </div>
    </div>

    <div class="setup-grid">
      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>ตั้งค่าปลายทาง Google Apps Script</h2>
            <p>ส่งคำขอแบบ text/plain;charset=utf-8 เพื่อหลีกเลี่ยง CORS Preflight บน GitHub Pages</p>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div>
            <label class="field-label" for="input-gas-url">GAS Web App URL (ลงท้ายด้วย /exec)</label>
            <input
              id="input-gas-url"
              type="url"
              class="input input-mono"
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              value="${escapeHtml(cfg.GAS_URL)}"
            />
          </div>

          <div>
            <label class="field-label" for="input-api-token">API Token (ต้องตรงกับ CONFIG.API_TOKEN ใน gas/Code.gs)</label>
            <input
              id="input-api-token"
              type="text"
              class="input input-mono"
              value="${escapeHtml(cfg.API_TOKEN)}"
            />
          </div>

          <label style="display:flex;align-items:center;gap:10px;font-size:0.9rem;cursor:pointer;">
            <input
              id="check-prefer-sheets"
              type="checkbox"
              ${cfg.preferSheetQuestions ? 'checked' : ''}
            />
            <span>ใช้ชุดข้อสอบที่ดึงมาจาก Google Sheets เป็นหลัก (แคชในเครื่อง: ${cachedQuestions.length} ข้อ)</span>
          </label>

          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;">
            <button type="button" class="btn btn-primary" id="btn-save-gas-config">บันทึกการตั้งค่า</button>
            <button type="button" class="btn btn-secondary" id="btn-fetch-gas">ดึงโจทย์และ Benchmarks จาก GAS</button>
          </div>
        </div>
      </section>

      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>โครงสร้าง 3 ชีตใน Google Sheets</h2>
            <p>รันฟังก์ชัน setupTemplateSheets() ใน Code.gs เพื่อสร้างคอลัมน์อัตโนมัติ</p>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;font-size:0.86rem;">
          <div>
            <strong>1. ชีต Questions</strong>
            <p style="color:var(--ink-muted);margin-top:3px;font-family:var(--font-mono);font-size:0.78rem;">
              id, subject, sub_topic, sub_topic_label, passage_group, passage_text, question_text, image, choice_a, choice_b, choice_c, choice_d, choice_e, answer, explanation, difficulty, expected_seconds, active
            </p>
          </div>
          <div>
            <strong>2. ชีต Benchmarks</strong>
            <p style="color:var(--ink-muted);margin-top:3px;font-family:var(--font-mono);font-size:0.78rem;">
              subject, mean, sd, sample_size, auto_calc_from_results, updated_at, notes
            </p>
          </div>
          <div>
            <strong>3. ชีต Results</strong>
            <p style="color:var(--ink-muted);margin-top:3px;font-family:var(--font-mono);font-size:0.78rem;">
              attempt_id, timestamp, student_name, exam_mode, session_label, timer_mode, total_correct, total_questions, raw_percent, weighted_score, composite_t_score, avg_time_per_q, careless_index, careless_level, wasted_time_count, math_pct, science_pct, english_pct, thai_pct, social_pct, subject_breakdown_json, part_pacing_json, question_times_json, wrong_ids_json, flagged_ids_json
            </p>
          </div>
        </div>
      </section>
    </div>

    <section class="surface section-block">
      <div class="section-heading">
        <div>
          <h2>โค้ด gas/Code.gs สำหรับคัดลอกไปวางใน Google Apps Script</h2>
          <p>รองรับ doGet (ดึงโจทย์ + Benchmarks) และ doPost (ตรวจสอบ token + บันทึกผลสอบพร้อมป้องกันข้อมูลซ้ำ)</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-copy-gas">คัดลอกโค้ด Code.gs</button>
      </div>
      <pre class="code-block"><code>${escapeHtml(state.gasScriptPreview)}</code></pre>
    </section>
  `;

  document.getElementById('btn-save-gas-config')?.addEventListener('click', async () => {
    const gasUrl = document.getElementById('input-gas-url').value.trim();
    const apiToken = document.getElementById('input-api-token').value.trim();
    const preferSheets = document.getElementById('check-prefer-sheets').checked;

    saveRuntimeSettings({
      GAS_URL: gasUrl,
      API_TOKEN: apiToken,
      preferSheetQuestions: preferSheets,
    });
    await refreshDataStores();
    showToast('บันทึกการตั้งค่า GAS เรียบร้อยแล้ว', 'ok');
    renderSheetsSetupView();
  });

  document.getElementById('btn-fetch-gas')?.addEventListener('click', async () => {
    const gasUrl = document.getElementById('input-gas-url').value.trim();
    const apiToken = document.getElementById('input-api-token').value.trim();
    saveRuntimeSettings({ GAS_URL: gasUrl, API_TOKEN: apiToken });

    try {
      showToast('กำลังดึงข้อมูลจาก Google Apps Script...');
      const res = await fetchFromGAS();
      if (res.questionCount > 0) {
        saveRuntimeSettings({ preferSheetQuestions: true });
      }
      await refreshDataStores();
      renderSheetsSetupView();
      showToast(
        `ดึงข้อมูลสำเร็จ: โจทย์ ${res.questionCount} ข้อ · Benchmarks ${res.benchmarkKeys.length} รายการ`,
        'ok'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ดึงข้อมูลไม่สำเร็จ', 'error');
    }
  });

  document.getElementById('btn-copy-gas')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(state.gasScriptPreview);
      showToast('คัดลอกโค้ด gas/Code.gs ไปยังคลิปบอร์ดแล้ว', 'ok');
    } catch {
      showToast('ไม่สามารถเข้าถึงคลิปบอร์ดได้ กรุณาลากคลุมและคัดลอกจากกล่องโค้ด', 'error');
    }
  });
}

// ============================================================================
// VIEW 6: DIRECT PDF-TO-EXAM IMPORTER
// ============================================================================

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ PDF ได้'));
    reader.readAsDataURL(file);
  });
}

function formatFileSizeMB(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function handleRunPdfExtraction() {
  const imp = state.pdfImport;
  if (!imp.file) {
    showToast('กรุณาเลือกไฟล์ PDF ก่อนเริ่มแปลงข้อสอบ', 'error');
    return;
  }
  if (imp.file.size > 16 * 1024 * 1024) {
    imp.errorMessage = 'ไฟล์ PDF มีขนาดเกิน 16 MB กรุณาแบ่งไฟล์เป็นชุดย่อยก่อนอัปโหลด';
    renderPdfImportView();
    return;
  }

  imp.isParsing = true;
  imp.errorMessage = '';
  imp.editingIndex = -1;
  renderPdfImportView();

  try {
    const pdfBase64 = await fileToBase64(imp.file);
    const response = await fetch('/api/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: imp.fileName,
        pdfBase64,
        defaultSubject: imp.defaultSubject,
        idPrefix: imp.idPrefix || 'TU-PDF',
        pageHint: imp.pageHint,
        autoExplain: imp.autoExplain,
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'ไม่พบเซิร์ฟเวอร์แปลง PDF (/api/parse-pdf) — ฟีเจอร์นี้ต้องรันผ่าน Node Server (เช่นใน AI Studio หรือเซิร์ฟเวอร์ Node.js)'
      );
    }

    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || `แปลงไฟล์ PDF ไม่สำเร็จ (HTTP ${response.status})`);
    }

    imp.extractedQuestions = Array.isArray(data.questions) ? data.questions : [];
    imp.lastSummary = data.summary || { totalExtracted: imp.extractedQuestions.length, diagramCount: 0 };
    showToast(`แปลงข้อสอบสำเร็จ ${imp.extractedQuestions.length} ข้อ พร้อมตรวจทานและนำเข้าใช้งาน`, 'ok');
  } catch (err) {
    imp.errorMessage = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการแปลงไฟล์ PDF';
    showToast(imp.errorMessage, 'error');
  } finally {
    imp.isParsing = false;
    renderPdfImportView();
  }
}

function renderPdfImportView() {
  const imp = state.pdfImport;
  const extracted = imp.extractedQuestions || [];
  const diagramCount = extracted.filter((q) => q.has_diagram_in_pdf).length;

  const extractedListHtml = extracted
    .map((q, idx) => {
      const subjName = DEFAULT_CONFIG.SUBJECTS[q.subject]?.nameTh || q.subject;
      const isEditing = imp.editingIndex === idx;

      if (isEditing) {
        return `
          <article class="review-item" data-edit-card="${idx}">
            <div class="review-item-header">
              <strong>แก้ไขข้อที่ ${idx + 1}</strong>
              <div style="display:flex;gap:8px;">
                <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit="${idx}">ยกเลิก</button>
                <button type="button" class="btn btn-primary btn-sm" data-save-edit="${idx}">บันทึกการแก้ไข</button>
              </div>
            </div>

            <div class="pdf-edit-grid">
              <div>
                <label class="field-label">รหัสข้อ (ID)</label>
                <input type="text" class="input input-sm input-mono" id="edit-q-id" value="${escapeHtml(q.id)}" />
              </div>
              <div>
                <label class="field-label">วิชา (subject)</label>
                <select class="select input-sm" id="edit-q-subject">
                  ${DEFAULT_CONFIG.SUBJECT_ORDER.map(
                    (sid) =>
                      `<option value="${sid}" ${q.subject === sid ? 'selected' : ''}>${escapeHtml(
                        DEFAULT_CONFIG.SUBJECTS[sid].nameTh
                      )}</option>`
                  ).join('')}
                </select>
              </div>
              <div>
                <label class="field-label">เฉลย (answer)</label>
                <select class="select input-sm" id="edit-q-answer">
                  ${['A', 'B', 'C', 'D', 'E']
                    .map((k) => `<option value="${k}" ${q.answer === k ? 'selected' : ''}>${k}</option>`)
                    .join('')}
                </select>
              </div>
            </div>

            <div class="pdf-edit-grid">
              <div>
                <label class="field-label">รหัสพาร์ท (sub_topic)</label>
                <input type="text" class="input input-sm input-mono" id="edit-q-subtopic" value="${escapeHtml(q.sub_topic)}" />
              </div>
              <div>
                <label class="field-label">ชื่อพาร์ทแสดงผล</label>
                <input type="text" class="input input-sm" id="edit-q-sublabel" value="${escapeHtml(q.sub_topic_label)}" />
              </div>
              <div>
                <label class="field-label">ชื่อไฟล์รูปภาพใน ./images/ (ถ้ามี)</label>
                <input type="text" class="input input-sm input-mono" id="edit-q-image" placeholder="เช่น math_q1.png" value="${escapeHtml(q.image || '')}" />
              </div>
            </div>

            <div style="margin-bottom:12px;">
              <label class="field-label">ข้อความโจทย์ (รองรับ KaTeX $...$ และ $$...$$)</label>
              <textarea class="textarea" id="edit-q-text">${escapeHtml(q.question_text)}</textarea>
            </div>

            <div class="form-row-2" style="margin-top:0;margin-bottom:12px;">
              <div>
                <label class="field-label">ตัวเลือก A</label>
                <input type="text" class="input input-sm" id="edit-q-a" value="${escapeHtml(q.choices?.A || '')}" />
              </div>
              <div>
                <label class="field-label">ตัวเลือก B</label>
                <input type="text" class="input input-sm" id="edit-q-b" value="${escapeHtml(q.choices?.B || '')}" />
              </div>
              <div>
                <label class="field-label">ตัวเลือก C</label>
                <input type="text" class="input input-sm" id="edit-q-c" value="${escapeHtml(q.choices?.C || '')}" />
              </div>
              <div>
                <label class="field-label">ตัวเลือก D</label>
                <input type="text" class="input input-sm" id="edit-q-d" value="${escapeHtml(q.choices?.D || '')}" />
              </div>
              <div>
                <label class="field-label">ตัวเลือก E (เว้นว่างได้หากมี 4 ตัวเลือก)</label>
                <input type="text" class="input input-sm" id="edit-q-e" value="${escapeHtml(q.choices?.E || '')}" />
              </div>
              <div>
                <label class="field-label">กลุ่มบทความ (passage_group)</label>
                <input type="text" class="input input-sm input-mono" id="edit-q-pgroup" value="${escapeHtml(q.passage_group || '')}" />
              </div>
            </div>

            ${
              q.passage_text
                ? `<div style="margin-bottom:12px;">
                     <label class="field-label">บทความประกอบ (passage_text)</label>
                     <textarea class="textarea" id="edit-q-ptext">${escapeHtml(q.passage_text)}</textarea>
                   </div>`
                : `<input type="hidden" id="edit-q-ptext" value="" />`
            }

            <div>
              <label class="field-label">เฉลยละเอียด (explanation)</label>
              <textarea class="textarea" id="edit-q-exp">${escapeHtml(q.explanation || '')}</textarea>
            </div>
          </article>
        `;
      }

      const choicesHtml = Object.entries(q.choices || {})
        .map(
          ([k, v]) => `
            <div class="review-choice ${k === q.answer ? 'is-correct' : ''}">
              <strong>${escapeHtml(k)}.</strong> ${renderRichText(v)}
              ${k === q.answer ? ' <span class="status-text is-ok">(เฉลย)</span>' : ''}
            </div>
          `
        )
        .join('');

      return `
        <article class="review-item">
          <div class="review-item-header">
            <div>
              <strong>ข้อ ${idx + 1} (${escapeHtml(q.id)})</strong>
              <span class="meta-sep"> · </span>
              <span style="font-size:0.86rem;color:var(--ink-muted);">
                ${escapeHtml(subjName)} — ${escapeHtml(q.sub_topic_label)}
              </span>
              ${
                q.passage_group
                  ? `<span class="meta-sep"> · </span><span style="font-size:0.82rem;color:var(--sky);">บทความชุด ${escapeHtml(q.passage_group)}</span>`
                  : ''
              }
              ${
                q.has_diagram_in_pdf
                  ? `<span class="meta-sep"> · </span><span class="status-text is-warn">ควรแนบภาพประกอบจาก PDF</span>`
                  : ''
              }
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-secondary btn-sm" data-start-edit="${idx}">แก้ไข</button>
              <button type="button" class="btn btn-ghost btn-sm" data-delete-extracted="${idx}" style="color:var(--danger);">ลบ</button>
            </div>
          </div>

          ${
            q.passage_text
              ? `<div class="explanation-box" style="margin-top:0;margin-bottom:14px;">
                   <div class="explanation-title">บทความประกอบ (${escapeHtml(q.passage_group || 'Passage')})</div>
                   <div style="white-space:pre-line;">${renderRichText(q.passage_text)}</div>
                 </div>`
              : ''
          }

          <div style="font-size:0.96rem;line-height:1.72;white-space:pre-line;">
            ${renderRichText(q.question_text)}
          </div>

          <div class="review-choices">${choicesHtml}</div>

          ${
            q.explanation
              ? `<div class="explanation-box">
                   <div class="explanation-title">เฉลยละเอียด</div>
                   <div>${renderRichText(q.explanation)}</div>
                 </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">แปลงไฟล์ PDF เป็นชุดข้อสอบโดยตรง</h1>
        <p class="page-subtitle">
          อัปโหลดไฟล์ PDF ข้อสอบ (รวมถึงสูตรคณิตศาสตร์/เคมี หรือไฟล์สแกน) เพื่อให้ระบบสกัดเป็นโจทย์พร้อมสมการ KaTeX เฉลยละเอียด และนำเข้าฝึกสอบหรือส่งขึ้น Google Sheets ได้ทันที
        </p>
      </div>
      <div class="meta-line">
        <span>รองรับไฟล์ .pdf ขนาดไม่เกิน 16 MB</span>
        <span class="meta-sep">·</span>
        <span>แนะนำ 10–30 ข้อต่อไฟล์เพื่อความแม่นยำสูงสุด</span>
      </div>
    </div>

    <div class="setup-grid">
      <!-- Left: Dropzone & Upload -->
      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>1. เลือกไฟล์ PDF ข้อสอบ</h2>
            <p>ลากไฟล์มาวางหรือคลิกเพื่อเลือกไฟล์ข้อสอบจากเครื่องของคุณ</p>
          </div>
        </div>

        <label class="pdf-dropzone" id="pdf-dropzone" for="input-pdf-file">
          <div class="pdf-dropzone-title">คลิกเลือกไฟล์ PDF หรือลากไฟล์มาวางที่นี่</div>
          <div class="pdf-dropzone-sub">รองรับทั้งข้อสอบภาษาไทย อังกฤษ สมการคณิต–วิทย์ และบทความอ่าน</div>
          <input id="input-pdf-file" type="file" accept="application/pdf,.pdf" class="hidden" />
        </label>

        ${
          imp.file
            ? `
              <div class="pdf-file-selected">
                <div>
                  <strong>${escapeHtml(imp.fileName)}</strong>
                  <span class="meta-sep"> · </span>
                  <span class="tabular-nums" style="color:var(--ink-muted);">${formatFileSizeMB(imp.fileSize)}</span>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-pdf-file" ${imp.isParsing ? 'disabled' : ''}>เปลี่ยนไฟล์</button>
              </div>
            `
            : ''
        }

        ${
          imp.isParsing
            ? `
              <div class="pdf-progress-box">
                <div><strong>กำลังวิเคราะห์ไฟล์ PDF และแปลงสูตรคณิตศาสตร์เป็น KaTeX...</strong></div>
                <div class="pdf-progress-bar"></div>
                <div style="font-size:0.82rem;color:var(--ink-muted);">อาจใช้เวลา 10–40 วินาทีขึ้นอยู่กับจำนวนหน้าและความซับซ้อนของโจทย์</div>
              </div>
            `
            : ''
        }

        ${
          imp.errorMessage
            ? `<div class="locked-notice" style="margin-top:16px;margin-bottom:0;">${escapeHtml(imp.errorMessage)}</div>`
            : ''
        }
      </section>

      <!-- Right: Extraction Settings -->
      <section class="surface">
        <div class="section-heading">
          <div>
            <h2>2. ตั้งค่าการสกัดข้อสอบ</h2>
            <p>กำหนดวิชา รหัสข้อ และขอบเขตหน้าที่ต้องการแปลง</p>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div>
            <label class="field-label" for="select-pdf-subject">วิชาของข้อสอบในไฟล์</label>
            <select id="select-pdf-subject" class="select" ${imp.isParsing ? 'disabled' : ''}>
              <option value="auto" ${imp.defaultSubject === 'auto' ? 'selected' : ''}>ตรวจจับวิชาและพาร์ทอัตโนมัติ (เหมาะกับชุดรวมหลายวิชา)</option>
              ${DEFAULT_CONFIG.SUBJECT_ORDER.map(
                (sid) =>
                  `<option value="${sid}" ${imp.defaultSubject === sid ? 'selected' : ''}>${escapeHtml(
                    DEFAULT_CONFIG.SUBJECTS[sid].nameTh
                  )} (${escapeHtml(DEFAULT_CONFIG.SUBJECTS[sid].nameEn)})</option>`
              ).join('')}
            </select>
          </div>

          <div class="form-row-2" style="margin-top:0;">
            <div>
              <label class="field-label" for="input-pdf-prefix">รหัสนำหน้าข้อสอบ (ID Prefix)</label>
              <input
                id="input-pdf-prefix"
                type="text"
                class="input input-mono"
                placeholder="เช่น TU68-MATH"
                value="${escapeHtml(imp.idPrefix)}"
                ${imp.isParsing ? 'disabled' : ''}
              />
            </div>
            <div>
              <label class="field-label" for="input-pdf-pages">ขอบเขตหน้า/ข้อ (ไม่บังคับ)</label>
              <input
                id="input-pdf-pages"
                type="text"
                class="input"
                placeholder="เช่น หน้า 1-5 หรือ ข้อ 1-20"
                value="${escapeHtml(imp.pageHint)}"
                ${imp.isParsing ? 'disabled' : ''}
              />
            </div>
          </div>

          <label style="display:flex;align-items:center;gap:10px;font-size:0.9rem;cursor:pointer;">
            <input
              id="check-pdf-auto-explain"
              type="checkbox"
              ${imp.autoExplain ? 'checked' : ''}
              ${imp.isParsing ? 'disabled' : ''}
            />
            <span>สร้างเฉลยละเอียดให้อัตโนมัติหากไฟล์ PDF ไม่มีเฉลยแนบ</span>
          </label>

          <button
            type="button"
            class="btn btn-primary"
            id="btn-run-pdf-parse"
            style="width:100%;min-height:46px;margin-top:4px;"
            ${!imp.file || imp.isParsing ? 'disabled' : ''}
          >
            ${imp.isParsing ? 'กำลังแปลงไฟล์ PDF...' : 'แปลง PDF เป็นข้อสอบ'}
          </button>
        </div>
      </section>
    </div>

    ${
      extracted.length > 0
        ? `
          <section class="section-block">
            <div class="import-action-bar">
              <div>
                <strong style="font-size:1.02rem;">ผลลัพธ์ที่แปลงได้: ${extracted.length} ข้อ</strong>
                <div class="meta-line" style="margin-top:3px;">
                  <span>พร้อมตรวจสอบสูตร KaTeX และแก้ไขรายข้อก่อนบันทึก</span>
                  ${
                    diagramCount > 0
                      ? `<span class="meta-sep">·</span><span class="status-text is-warn">มี ${diagramCount} ข้อที่ควรแนบรูปจาก PDF เพิ่ม</span>`
                      : ''
                  }
                </div>
              </div>

              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                <button type="button" class="btn btn-primary" id="btn-save-pdf-local">เพิ่มเข้าคลังสอบในเครื่อง</button>
                <button type="button" class="btn btn-secondary" id="btn-start-pdf-now">ทดลองสอบชุดนี้ทันที</button>
                <button type="button" class="btn btn-secondary" id="btn-push-pdf-sheets" ${imp.isPushingSheets ? 'disabled' : ''}>
                  ${imp.isPushingSheets ? 'กำลังส่ง...' : 'ส่งขึ้น Google Sheets'}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-copy-pdf-tsv">คัดลอกตาราง (Sheet)</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-download-pdf-csv">ดาวน์โหลด CSV</button>
              </div>
            </div>

            <div class="review-list">${extractedListHtml}</div>
          </section>
        `
        : ''
    }
  `;

  // Bind File Input & Drag-and-Drop
  const fileInput = document.getElementById('input-pdf-file');
  const dropzone = document.getElementById('pdf-dropzone');

  const acceptPdfFile = (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('กรุณาเลือกไฟล์นามสกุล .pdf เท่านั้น', 'error');
      return;
    }
    imp.file = file;
    imp.fileName = file.name;
    imp.fileSize = file.size;
    imp.errorMessage = '';
    renderPdfImportView();
  };

  fileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    acceptPdfFile(file);
  });

  if (dropzone) {
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      acceptPdfFile(file);
    });
  }

  document.getElementById('btn-clear-pdf-file')?.addEventListener('click', () => {
    imp.file = null;
    imp.fileName = '';
    imp.fileSize = 0;
    imp.errorMessage = '';
    renderPdfImportView();
  });

  document.getElementById('select-pdf-subject')?.addEventListener('change', (e) => {
    imp.defaultSubject = e.target.value;
  });

  document.getElementById('input-pdf-prefix')?.addEventListener('change', (e) => {
    imp.idPrefix = e.target.value.trim() || 'TU-PDF';
  });

  document.getElementById('input-pdf-pages')?.addEventListener('change', (e) => {
    imp.pageHint = e.target.value.trim();
  });

  document.getElementById('check-pdf-auto-explain')?.addEventListener('change', (e) => {
    imp.autoExplain = e.target.checked;
  });

  document.getElementById('btn-run-pdf-parse')?.addEventListener('click', handleRunPdfExtraction);

  // Extracted Questions Actions
  document.querySelectorAll('[data-start-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      imp.editingIndex = Number(btn.getAttribute('data-start-edit'));
      renderPdfImportView();
    });
  });

  document.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      imp.editingIndex = -1;
      renderPdfImportView();
    });
  });

  document.querySelectorAll('[data-save-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-save-edit'));
      const target = imp.extractedQuestions[idx];
      if (!target) return;

      const nextChoices = {};
      const cA = document.getElementById('edit-q-a')?.value.trim();
      const cB = document.getElementById('edit-q-b')?.value.trim();
      const cC = document.getElementById('edit-q-c')?.value.trim();
      const cD = document.getElementById('edit-q-d')?.value.trim();
      const cE = document.getElementById('edit-q-e')?.value.trim();
      if (cA) nextChoices.A = cA;
      if (cB) nextChoices.B = cB;
      if (cC) nextChoices.C = cC;
      if (cD) nextChoices.D = cD;
      if (cE) nextChoices.E = cE;

      target.id = document.getElementById('edit-q-id')?.value.trim() || target.id;
      target.subject = document.getElementById('edit-q-subject')?.value || target.subject;
      target.answer = document.getElementById('edit-q-answer')?.value || target.answer;
      target.sub_topic = document.getElementById('edit-q-subtopic')?.value.trim() || target.sub_topic;
      target.sub_topic_label = document.getElementById('edit-q-sublabel')?.value.trim() || target.sub_topic_label;
      target.image = document.getElementById('edit-q-image')?.value.trim() || '';
      target.question_text = document.getElementById('edit-q-text')?.value.trim() || target.question_text;
      target.passage_group = document.getElementById('edit-q-pgroup')?.value.trim() || '';
      target.passage_text = document.getElementById('edit-q-ptext')?.value.trim() || '';
      target.explanation = document.getElementById('edit-q-exp')?.value.trim() || '';
      target.choices = nextChoices;

      imp.editingIndex = -1;
      renderPdfImportView();
      showToast(`บันทึกการแก้ไขข้อ ${target.id} แล้ว`, 'ok');
    });
  });

  document.querySelectorAll('[data-delete-extracted]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-delete-extracted'));
      imp.extractedQuestions.splice(idx, 1);
      if (imp.editingIndex === idx) imp.editingIndex = -1;
      renderPdfImportView();
      showToast('ลบข้อสอบออกจากรายการแล้ว');
    });
  });

  document.getElementById('btn-save-pdf-local')?.addEventListener('click', async () => {
    if (extracted.length === 0) return;
    const res = await mergeImportedQuestionsLocal(extracted, 'append');
    await refreshDataStores();
    showToast(`เพิ่มเข้าคลังข้อสอบในเครื่องแล้ว ${res.addedCount} ข้อ (รวมทั้งหมด ${res.totalCount} ข้อ)`, 'ok');
  });

  document.getElementById('btn-start-pdf-now')?.addEventListener('click', async () => {
    if (extracted.length === 0) return;
    await mergeImportedQuestionsLocal(extracted, 'append');
    await refreshDataStores();
    const cleanPool = extracted.map(({ has_diagram_in_pdf, ...rest }) => rest);
    const ordered = orderExamQuestions(cleanPool);
    const estMinutes = Math.max(5, Math.ceil(ordered.length * 1.8));
    const cfg = getRuntimeConfig();

    startExamSession({
      examMode: 'pdf_imported',
      sessionLabel: `ชุดสอบจาก PDF (${imp.fileName || 'Imported'}) · ${ordered.length} ข้อ`,
      studentName: cfg.studentName || 'ผู้เข้าสอบทั่วไป',
      timerMode: state.timerMode,
      questions: ordered,
      durationMinutes: estMinutes,
      partQuotasMinutes: { ...state.partQuotas },
    });
  });

  document.getElementById('btn-push-pdf-sheets')?.addEventListener('click', async () => {
    if (extracted.length === 0) return;
    imp.isPushingSheets = true;
    renderPdfImportView();
    try {
      const res = await pushQuestionsToGAS(extracted);
      showToast(
        `ส่งขึ้น Google Sheets สำเร็จ ${res.insertedCount} ข้อ${res.skippedCount > 0 ? ` (ข้ามรหัสซ้ำ ${res.skippedCount} ข้อ)` : ''}`,
        'ok'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ส่งขึ้น Google Sheets ไม่สำเร็จ', 'error');
    } finally {
      imp.isPushingSheets = false;
      renderPdfImportView();
    }
  });

  document.getElementById('btn-copy-pdf-tsv')?.addEventListener('click', async () => {
    if (extracted.length === 0) return;
    try {
      await navigator.clipboard.writeText(questionsToTSV(extracted, false));
      showToast('คัดลอกตาราง 18 คอลัมน์แล้ว นำไปกด Paste ในชีต Questions ได้เลย', 'ok');
    } catch {
      showToast('ไม่สามารถคัดลอกลงคลิปบอร์ดได้ กรุณาใช้ปุ่มดาวน์โหลด CSV แทน', 'error');
    }
  });

  document.getElementById('btn-download-pdf-csv')?.addEventListener('click', () => {
    if (extracted.length === 0) return;
    const csvStr = questionsToCSV(extracted);
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `questions-${(imp.idPrefix || 'pdf').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว', 'ok');
  });
}

// ============================================================================
// BOOTSTRAP
// ============================================================================

async function init() {
  applyTheme(state.theme);
  await refreshDataStores();
  render();

  // Re-render once KaTeX script finishes loading if currently displaying math
  window.addEventListener('load', () => {
    if (window.katex && (state.view === 'exam' || state.view === 'results' || state.view === 'import')) {
      render();
    }
  });
}

init();

/**
 * ============================================================================
 * gas/Code.gs
 * Google Apps Script Backend for Triam Udom Suksa (Sci-Math) Mockup Test
 * ============================================================================
 *
 * วิธีติดตั้ง (Deployment Guide):
 * 1. สร้าง Google Sheet ใหม่ แล้วเปิดเมนู Extensions > Apps Script
 * 2. วางโค้ดไฟล์นี้ทั้งหมดลงใน Code.gs แล้วกดบันทึก
 * 3. รันฟังก์ชัน `setupTemplateSheets` 1 ครั้ง เพื่อสร้างชีต Questions, Benchmarks, Results พร้อมหัวคอลัมน์อัตโนมัติ
 * 4. แก้ไขค่า API_TOKEN ด้านล่างให้ตรงกับใน js/config.js (หรือหน้าตั้งค่าบนเว็บ)
 * 5. กด Deploy > New deployment > เลือกประเภท Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. คัดลอก Web App URL (.../exec) ไปวางใน js/config.js หรือหน้าตั้งค่า "Google Sheets" บนเว็บ
 *
 * โครงสร้าง 3 ชีตใน Google Sheets:
 * ----------------------------------------------------------------------------
 * 1) Sheet: Questions
 *    Columns:
 *    id | subject | sub_topic | sub_topic_label | passage_group | passage_text |
 *    question_text | image | choice_a | choice_b | choice_c | choice_d | choice_e |
 *    answer | explanation | difficulty | expected_seconds | active
 *
 * 2) Sheet: Benchmarks
 *    Columns:
 *    subject | mean | sd | sample_size | auto_calc_from_results | updated_at | notes
 *
 * 3) Sheet: Results
 *    Columns:
 *    attempt_id | timestamp | student_name | exam_mode | session_label | timer_mode |
 *    total_correct | total_questions | raw_percent | weighted_score | composite_t_score |
 *    avg_time_per_q | careless_index | careless_level | wasted_time_count |
 *    math_pct | science_pct | english_pct | thai_pct | social_pct |
 *    subject_breakdown_json | part_pacing_json | question_times_json |
 *    wrong_ids_json | flagged_ids_json
 */

var CONFIG = {
  API_TOKEN: 'TRIAM_MOCK_SECRET_2026',
  SHEET_QUESTIONS: 'Questions',
  SHEET_BENCHMARKS: 'Benchmarks',
  SHEET_RESULTS: 'Results',
  MIN_EMPIRICAL_SAMPLE: 5
};

var HEADERS = {
  Questions: [
    'id', 'subject', 'sub_topic', 'sub_topic_label',
    'passage_group', 'passage_text', 'question_text', 'image',
    'choice_a', 'choice_b', 'choice_c', 'choice_d', 'choice_e',
    'answer', 'explanation', 'difficulty', 'expected_seconds', 'active'
  ],
  Benchmarks: [
    'subject', 'mean', 'sd', 'sample_size', 'auto_calc_from_results', 'updated_at', 'notes'
  ],
  Results: [
    'attempt_id', 'timestamp', 'student_name', 'exam_mode', 'session_label', 'timer_mode',
    'total_correct', 'total_questions', 'raw_percent', 'weighted_score', 'composite_t_score',
    'avg_time_per_q', 'careless_index', 'careless_level', 'wasted_time_count',
    'math_pct', 'science_pct', 'english_pct', 'thai_pct', 'social_pct',
    'subject_breakdown_json', 'part_pacing_json', 'question_times_json',
    'wrong_ids_json', 'flagged_ids_json'
  ]
};

/**
 * One-click helper to create all 3 sheets with headers & default benchmark rows.
 * Run once from the Apps Script editor.
 */
function setupTemplateSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  ensureSheetWithHeaders_(ss, CONFIG.SHEET_QUESTIONS, HEADERS.Questions);
  var benchSheet = ensureSheetWithHeaders_(ss, CONFIG.SHEET_BENCHMARKS, HEADERS.Benchmarks);
  ensureSheetWithHeaders_(ss, CONFIG.SHEET_RESULTS, HEADERS.Results);

  if (benchSheet.getLastRow() === 1) {
    var now = new Date().toISOString();
    var defaults = [
      ['math', 48.5, 15.2, 0, true, now, 'ค่าอ้างอิงเริ่มต้น (คำนวณใหม่เมื่อมีผลสอบ >= 5 ชุด)'],
      ['science', 52.0, 14.0, 0, true, now, 'ค่าอ้างอิงเริ่มต้น'],
      ['english', 56.5, 15.8, 0, true, now, 'ค่าอ้างอิงเริ่มต้น'],
      ['thai', 61.0, 12.5, 0, true, now, 'ค่าอ้างอิงเริ่มต้น'],
      ['social', 54.0, 13.0, 0, true, now, 'ค่าอ้างอิงเริ่มต้น'],
      ['overall', 53.5, 11.8, 0, true, now, 'ค่าอ้างอิงคะแนนรวมถ่วงน้ำหนัก']
    ];
    benchSheet.getRange(2, 1, defaults.length, HEADERS.Benchmarks.length).setValues(defaults);
  }
}

/**
 * HTTP GET Handler
 * Supports:
 *   ?action=bootstrap (default) -> returns { ok, questions, benchmarks, benchmarkSource }
 *   ?action=questions           -> returns { ok, questions }
 *   ?action=benchmarks          -> returns { ok, benchmarks }
 */
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'bootstrap';
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'questions') {
      return jsonResponse_({
        ok: true,
        questions: readQuestions_(ss),
        timestamp: new Date().toISOString()
      });
    }

    if (action === 'benchmarks') {
      var benchInfo = readBenchmarksWithFallback_(ss);
      return jsonResponse_({
        ok: true,
        benchmarks: benchInfo.benchmarks,
        benchmarkSource: benchInfo.source,
        timestamp: new Date().toISOString()
      });
    }

    // Default: bootstrap (both Questions and Benchmarks)
    var questions = readQuestions_(ss);
    var benchBundle = readBenchmarksWithFallback_(ss);

    return jsonResponse_({
      ok: true,
      questions: questions,
      benchmarks: benchBundle.benchmarks,
      benchmarkSource: benchBundle.source,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * HTTP POST Handler
 * Expects Content-Type: text/plain;charset=utf-8 containing JSON:
 *   { "token": "...", "action": "saveResult", "result": { ... } }
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);

    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse_({ ok: false, error: 'Missing request body' });
    }

    var body = JSON.parse(e.postData.contents);
    var incomingToken = body && body.token ? String(body.token).trim() : '';

    if (!constantTimeEquals_(incomingToken, CONFIG.API_TOKEN)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: Invalid API_TOKEN' });
    }

    var action = body.action || 'saveResult';

    if (action === 'saveQuestions') {
      var list = Array.isArray(body.questions) ? body.questions : [];
      if (list.length === 0) {
        return jsonResponse_({ ok: false, error: 'No questions provided to save' });
      }

      var qss = SpreadsheetApp.getActiveSpreadsheet();
      var qSheet = ensureSheetWithHeaders_(qss, CONFIG.SHEET_QUESTIONS, HEADERS.Questions);
      var existingIds = getExistingIdsMap_(qSheet);

      var rowsToAppend = [];
      var skippedCount = 0;

      for (var qIdx = 0; qIdx < list.length; qIdx++) {
        var q = list[qIdx];
        if (!q || !q.id || !q.question_text) continue;
        var qId = String(q.id).trim();
        if (existingIds[qId]) {
          skippedCount++;
          continue;
        }
        existingIds[qId] = true;
        var ch = q.choices || {};
        rowsToAppend.push([
          qId,
          String(q.subject || 'math').trim().toLowerCase(),
          String(q.sub_topic || 'general').trim(),
          String(q.sub_topic_label || q.sub_topic || 'ทั่วไป').trim(),
          String(q.passage_group || '').trim(),
          String(q.passage_text || ''),
          String(q.question_text || ''),
          String(q.image || '').trim(),
          String(ch.A || ''),
          String(ch.B || ''),
          String(ch.C || ''),
          String(ch.D || ''),
          String(ch.E || ''),
          String(q.answer || 'A').trim().toUpperCase(),
          String(q.explanation || ''),
          String(q.difficulty || 'medium').trim(),
          Number(q.expected_seconds) || 90,
          true
        ]);
      }

      if (rowsToAppend.length > 0) {
        qSheet
          .getRange(qSheet.getLastRow() + 1, 1, rowsToAppend.length, HEADERS.Questions.length)
          .setValues(rowsToAppend);
      }

      return jsonResponse_({
        ok: true,
        status: 'Saved',
        insertedCount: rowsToAppend.length,
        skippedCount: skippedCount,
        savedAt: new Date().toISOString()
      });
    }

    if (action !== 'saveResult') {
      return jsonResponse_({ ok: false, error: 'Unsupported action: ' + action });
    }

    var res = body.result;
    if (!res || !res.attemptId) {
      return jsonResponse_({ ok: false, error: 'Invalid result payload (missing attemptId)' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ensureSheetWithHeaders_(ss, CONFIG.SHEET_RESULTS, HEADERS.Results);

    // Prevent duplicate rows if retry happens after a timeout
    if (isDuplicateAttemptId_(sheet, String(res.attemptId))) {
      return jsonResponse_({
        ok: true,
        status: 'Synced',
        duplicateSkipped: true,
        attemptId: res.attemptId
      });
    }

    // Extract per-subject raw percentages for empirical Benchmark aggregation
    var subjPct = { math: '', science: '', english: '', thai: '', social: '' };
    if (Array.isArray(res.subjectBreakdown)) {
      for (var i = 0; i < res.subjectBreakdown.length; i++) {
        var item = res.subjectBreakdown[i];
        if (item && subjPct.hasOwnProperty(item.subject)) {
          subjPct[item.subject] = Number(item.rawPercent);
        }
      }
    }

    var row = [
      String(res.attemptId),
      String(res.timestamp || new Date().toISOString()),
      String(res.studentName || 'ผู้เข้าสอบทั่วไป'),
      String(res.examMode || ''),
      String(res.sessionLabel || ''),
      String(res.timerMode || 'advisory'),
      Number(res.totalCorrect || 0),
      Number(res.totalQuestions || 0),
      Number(res.rawPercent || 0),
      Number(res.weightedScore || 0),
      Number(res.compositeTScore || 50),
      Number(res.avgTimePerQuestion || 0),
      Number(res.carelessIndex || 0),
      String(res.carelessLevel || ''),
      Number(res.wastedTimeCount || 0),
      subjPct.math,
      subjPct.science,
      subjPct.english,
      subjPct.thai,
      subjPct.social,
      JSON.stringify(res.subjectBreakdown || []),
      JSON.stringify(res.partBreakdown || []),
      JSON.stringify(res.questionTimes || {}),
      JSON.stringify(res.wrongIds || []),
      JSON.stringify(res.flaggedIds || [])
    ];

    sheet.appendRow(row);

    return jsonResponse_({
      ok: true,
      status: 'Synced',
      attemptId: res.attemptId,
      rowNumber: sheet.getLastRow(),
      savedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

// ============================================================================
// INTERNAL HELPERS
// ============================================================================

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readQuestions_(ss) {
  var sheet = ss.getSheetByName(CONFIG.SHEET_QUESTIONS);
  if (!sheet || sheet.getLastRow() < 2) return [];

  var values = sheet.getDataRange().getValues();
  var headerRow = values[0].map(function (h) { return String(h).trim(); });
  var questions = [];

  for (var r = 1; r < values.length; r++) {
    var obj = {};
    for (var c = 0; c < headerRow.length; c++) {
      obj[headerRow[c]] = values[r][c];
    }

    if (!obj.id || !obj.subject || !obj.question_text) continue;
    if (obj.active === false || String(obj.active).toLowerCase() === 'false') continue;

    var choices = {};
    if (obj.choice_a !== '' && obj.choice_a !== undefined) choices.A = String(obj.choice_a);
    if (obj.choice_b !== '' && obj.choice_b !== undefined) choices.B = String(obj.choice_b);
    if (obj.choice_c !== '' && obj.choice_c !== undefined) choices.C = String(obj.choice_c);
    if (obj.choice_d !== '' && obj.choice_d !== undefined) choices.D = String(obj.choice_d);
    if (obj.choice_e !== '' && obj.choice_e !== undefined) choices.E = String(obj.choice_e);

    questions.push({
      id: String(obj.id).trim(),
      subject: String(obj.subject).trim().toLowerCase(),
      sub_topic: String(obj.sub_topic || 'general').trim(),
      sub_topic_label: String(obj.sub_topic_label || obj.sub_topic || 'ทั่วไป').trim(),
      passage_group: String(obj.passage_group || '').trim(),
      passage_text: String(obj.passage_text || ''),
      question_text: String(obj.question_text || ''),
      image: String(obj.image || '').trim(),
      choices: choices,
      answer: String(obj.answer || '').trim().toUpperCase(),
      explanation: String(obj.explanation || ''),
      difficulty: String(obj.difficulty || 'medium').trim(),
      expected_seconds: Number(obj.expected_seconds) || 80
    });
  }

  return questions;
}

function readBenchmarksWithFallback_(ss) {
  var sheet = ss.getSheetByName(CONFIG.SHEET_BENCHMARKS);
  var empirical = computeEmpiricalBenchmarks_(ss);
  var benchmarks = {};
  var sourceLabel = 'Google Sheets Benchmarks';

  if (sheet && sheet.getLastRow() >= 2) {
    var values = sheet.getDataRange().getValues();
    var headerRow = values[0].map(function (h) { return String(h).trim(); });

    for (var r = 1; r < values.length; r++) {
      var rowObj = {};
      for (var c = 0; c < headerRow.length; c++) {
        rowObj[headerRow[c]] = values[r][c];
      }
      var key = String(rowObj.subject || '').trim().toLowerCase();
      if (!key) continue;

      var allowAuto = rowObj.auto_calc_from_results === true ||
        String(rowObj.auto_calc_from_results).toLowerCase() === 'true';

      if (allowAuto && empirical[key] && empirical[key].count >= CONFIG.MIN_EMPIRICAL_SAMPLE) {
        benchmarks[key] = {
          mean: empirical[key].mean,
          sd: empirical[key].sd,
          sampleSize: empirical[key].count,
          source: 'คำนวณจากฐานผลสอบจริง (n=' + empirical[key].count + ')'
        };
        sourceLabel = 'Empirical Results + Benchmarks Sheet';
      } else {
        var meanVal = Number(rowObj.mean);
        var sdVal = Number(rowObj.sd);
        if (!isNaN(meanVal) && !isNaN(sdVal) && sdVal > 0) {
          benchmarks[key] = {
            mean: meanVal,
            sd: sdVal,
            sampleSize: Number(rowObj.sample_size) || 0,
            source: 'ชีต Benchmarks'
          };
        }
      }
    }
  } else {
    // No Benchmarks sheet yet: fall back to empirical Results if enough samples exist
    for (var k in empirical) {
      if (empirical[k].count >= CONFIG.MIN_EMPIRICAL_SAMPLE) {
        benchmarks[k] = {
          mean: empirical[k].mean,
          sd: empirical[k].sd,
          sampleSize: empirical[k].count,
          source: 'คำนวณจากฐานผลสอบจริง (n=' + empirical[k].count + ')'
        };
      }
    }
  }

  return { benchmarks: benchmarks, source: sourceLabel };
}

function computeEmpiricalBenchmarks_(ss) {
  var sheet = ss.getSheetByName(CONFIG.SHEET_RESULTS);
  if (!sheet || sheet.getLastRow() < 2) return {};

  var values = sheet.getDataRange().getValues();
  var headerRow = values[0].map(function (h) { return String(h).trim(); });
  var colMap = {
    math: headerRow.indexOf('math_pct'),
    science: headerRow.indexOf('science_pct'),
    english: headerRow.indexOf('english_pct'),
    thai: headerRow.indexOf('thai_pct'),
    social: headerRow.indexOf('social_pct'),
    overall: headerRow.indexOf('weighted_score')
  };

  var buckets = { math: [], science: [], english: [], thai: [], social: [], overall: [] };

  for (var r = 1; r < values.length; r++) {
    for (var key in colMap) {
      var idx = colMap[key];
      if (idx >= 0 && values[r][idx] !== '' && values[r][idx] !== null) {
        var num = Number(values[r][idx]);
        if (!isNaN(num)) {
          buckets[key].push(num);
        }
      }
    }
  }

  var stats = {};
  for (var subj in buckets) {
    var arr = buckets[subj];
    if (arr.length < CONFIG.MIN_EMPIRICAL_SAMPLE) continue;
    var sum = arr.reduce(function (acc, v) { return acc + v; }, 0);
    var mean = sum / arr.length;
    var variance = arr.reduce(function (acc, v) { return acc + Math.pow(v - mean, 2); }, 0) / arr.length;
    var sd = Math.sqrt(variance);
    stats[subj] = {
      count: arr.length,
      mean: Math.round(mean * 100) / 100,
      sd: Math.round(Math.max(sd, 1.0) * 100) / 100
    };
  }
  return stats;
}

function isDuplicateAttemptId_(sheet, attemptId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  var colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < colA.length; i++) {
    if (String(colA[i][0]).trim() === attemptId) return true;
  }
  return false;
}

function getExistingIdsMap_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return map;
  var colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < colA.length; i++) {
    var id = String(colA[i][0]).trim();
    if (id) map[id] = true;
  }
  return map;
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

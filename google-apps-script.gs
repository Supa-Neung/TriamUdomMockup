/**
 * ============================================================================
 * 🌸 TU 8-BIT ACADEMY — Google Apps Script Backend (แยก Google Sheet ใหม่)
 * ============================================================================
 * วิธีติดตั้ง:
 * 1. สร้าง Google Sheet ใหม่ที่ https://sheets.new (ตั้งชื่อเช่น "TU 8-Bit Academy Scores")
 * 2. ไปที่เมนู ส่วนขยาย (Extensions) > Apps Script
 * 3. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดไฟล์นี้ลงไปทั้งหมด จากนั้นกด Save (Ctrl+S)
 * 4. กดปุ่ม "ทำให้ใช้งานได้" (Deploy) > "การทำให้ใช้งานได้รายการใหม่" (New deployment)
 * 5. เลือกประเภทเป็น "เว็บแอป" (Web app):
 *    - ดำเนินการในฐานะ (Execute as): ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง (Who has access): ทุกคน (Anyone)
 * 6. กด Deploy แล้วอนุญาตสิทธิ์ (Authorize access) -> คัดลอก "URL ของเว็บแอป" (ลงท้ายด้วย /exec)
 * 7. นำ URL ไปวางแทนค่า GOOGLE_SCRIPT_URL ในไฟล์ index.html
 * ============================================================================
 */

const RECORDS_SHEET_NAME = 'TU_Exam_Records';
const SUBJECTS_SHEET_NAME = 'Subject_Analytics';
const TIMEZONE = 'Asia/Bangkok';

/**
 * สร้าง/เตรียมชีตและหัวตารางให้อัตโนมัติเมื่อมีการเรียกใช้งานครั้งแรก
 */
function ensureSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let recordsSheet = ss.getSheetByName(RECORDS_SHEET_NAME);
  if (!recordsSheet) {
    // ถ้าเพิ่งสร้างไฟล์ใหม่และมีแค่ชีตเริ่มต้นว่างๆ ให้เปลี่ยนชื่อชีตแรกเลย
    const firstSheet = ss.getSheets()[0];
    if (firstSheet && firstSheet.getLastRow() === 0) {
      firstSheet.setName(RECORDS_SHEET_NAME);
      recordsSheet = firstSheet;
    } else {
      recordsSheet = ss.insertSheet(RECORDS_SHEET_NAME);
    }
  }

  if (recordsSheet.getLastRow() === 0) {
    const headers = [
      'Timestamp',
      'Name',
      'Track',
      'Mode',
      'Category',
      'Score',
      'Total',
      'Percent',
      'Breakdown'
    ];
    recordsSheet.appendRow(headers);
    recordsSheet.getRange(1, 1, 1, headers.length)
      .setBackground('#d61f69')
      .setFontColor('#ffffff')
      .setFontWeight('bold');
    recordsSheet.setFrozenRows(1);
  }

  let subjectSheet = ss.getSheetByName(SUBJECTS_SHEET_NAME);
  if (!subjectSheet) {
    subjectSheet = ss.insertSheet(SUBJECTS_SHEET_NAME);
  }

  if (subjectSheet.getLastRow() === 0) {
    const subHeaders = [
      'Timestamp',
      'Name',
      'Track',
      'Mode',
      'Category',
      'Subject',
      'Correct',
      'Total',
      'Percent'
    ];
    subjectSheet.appendRow(subHeaders);
    subjectSheet.getRange(1, 1, 1, subHeaders.length)
      .setBackground('#1b162d')
      .setFontColor('#ffd166')
      .setFontWeight('bold');
    subjectSheet.setFrozenRows(1);
  }

  return { recordsSheet, subjectSheet };
}

/**
 * สร้าง JSON Response
 */
function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * รับคะแนนจากหน้าเว็บ (POST) และบันทึกลงทั้งชีตหลัก + ชีตวิเคราะห์รายวิชา
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    const { recordsSheet, subjectSheet } = ensureSheets_();

    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(rawBody);

    const now = new Date();
    const timestamp = Utilities.formatDate(now, TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const name = String(data.name || 'TU CANDIDATE').trim().substring(0, 60);
    const track = String(data.track || 'ALL TRACKS').trim();
    const mode = String(data.mode || 'exam').trim();
    const category = String(data.category || 'TU Exam').trim();
    const score = Number(data.score) || 0;
    const total = Number(data.total) || 0;
    const percent = total > 0 ? Math.round((score / total) * 1000) / 10 : 0; // ทศนิยม 1 ตำแหน่ง เช่น 86.7
    const breakdown = String(data.breakdown || '').trim();

    recordsSheet.appendRow([
      timestamp,
      name,
      track,
      mode,
      category,
      score,
      total,
      percent,
      breakdown
    ]);

    // บันทึกสถิติแยกรายวิชาลงชีต Subject_Analytics
    if (Array.isArray(data.subjectDetails) && data.subjectDetails.length > 0) {
      const subRows = data.subjectDetails.map(function (st) {
        const stCorrect = Number(st.correct) || 0;
        const stTotal = Number(st.total) || 0;
        const stPercent = stTotal > 0 ? Math.round((stCorrect / stTotal) * 1000) / 10 : 0;
        return [
          timestamp,
          name,
          track,
          mode,
          category,
          String(st.subject || 'ทั่วไป'),
          stCorrect,
          stTotal,
          stPercent
        ];
      });
      subjectSheet
        .getRange(subjectSheet.getLastRow() + 1, 1, subRows.length, subRows[0].length)
        .setValues(subRows);
    }

    return jsonResponse_({
      status: 'success',
      timestamp: timestamp,
      percent: percent
    });
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      message: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

/**
 * ส่งข้อมูล Leaderboard และประวัติคะแนนกลับไปหน้าเว็บ (GET)
 * เรียงตาม Percent สูงสุด -> จำนวนข้อที่ทำมากกว่า -> ล่าสุดก่อน
 */
function doGet(e) {
  try {
    const { recordsSheet, subjectSheet } = ensureSheets_();
    const view = (e && e.parameter && e.parameter.view) ? e.parameter.view : 'records';

    if (view === 'subjects') {
      const subValues = subjectSheet.getDataRange().getValues();
      if (subValues.length <= 1) return jsonResponse_([]);
      const subItems = subValues.slice(1).map(function (row) {
        return {
          timestamp: String(row[0] || ''),
          name: String(row[1] || ''),
          track: String(row[2] || ''),
          mode: String(row[3] || ''),
          category: String(row[4] || ''),
          subject: String(row[5] || ''),
          correct: Number(row[6]) || 0,
          total: Number(row[7]) || 0,
          percent: Number(row[8]) || 0
        };
      });
      return jsonResponse_(subItems);
    }

    const values = recordsSheet.getDataRange().getValues();
    if (values.length <= 1) return jsonResponse_([]);

    const items = values.slice(1)
      .filter(function (row) { return row[1] !== '' && row[1] !== null; })
      .map(function (row) {
        const score = Number(row[5]) || 0;
        const total = Number(row[6]) || 0;
        const rawPct = row[7];
        const percent = (rawPct !== '' && rawPct !== null && !isNaN(Number(rawPct)))
          ? Number(rawPct)
          : (total > 0 ? Math.round((score / total) * 1000) / 10 : 0);

        return {
          timestamp: String(row[0] || ''),
          name: String(row[1] || ''),
          track: String(row[2] || ''),
          mode: String(row[3] || ''),
          category: String(row[4] || ''),
          score: score,
          total: total,
          percent: percent,
          breakdown: String(row[8] || '')
        };
      });

    // เรียงคะแนน % สูงสุดขึ้นก่อน (ถ้าเท่ากันให้คนที่ทำข้อสอบจำนวนข้อมากกว่าอยู่บน)
    items.sort(function (a, b) {
      if (b.percent !== a.percent) return b.percent - a.percent;
      if (b.total !== a.total) return b.total - a.total;
      return String(b.timestamp).localeCompare(String(a.timestamp));
    });

    return jsonResponse_(items);
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      message: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * ฟังก์ชันสำหรับทดสอบรันสร้างหัวตารางใน Apps Script Editor โดยตรง
 */
function setupSheetsManually() {
  ensureSheets_();
}

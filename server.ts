import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_PDF_BYTES = 16 * 1024 * 1024; // 16 MB binary limit

const VALID_SUBJECTS = new Set(['math', 'science', 'english', 'thai', 'social']);

const SUB_TOPIC_DEFAULTS: Record<string, { code: string; label: string }[]> = {
  math: [
    { code: 'algebra', label: 'พีชคณิตและสมการ' },
    { code: 'geometry', label: 'เรขาคณิตและตรีโกณมิติ' },
    { code: 'statistics', label: 'สถิติและความน่าจะเป็น' },
  ],
  science: [
    { code: 'physics', label: 'ฟิสิกส์' },
    { code: 'chemistry', label: 'เคมี' },
    { code: 'biology', label: 'ชีววิทยา' },
    { code: 'earth_space', label: 'โลก ดาราศาสตร์ และอวกาศ' },
  ],
  english: [
    { code: 'conversation', label: 'Conversation' },
    { code: 'grammar', label: 'Grammar & Structure' },
    { code: 'vocabulary', label: 'Vocabulary' },
    { code: 'reading', label: 'Reading Comprehension' },
  ],
  thai: [
    { code: 'reading_comp', label: 'การอ่านและวิเคราะห์สาร' },
    { code: 'grammar_usage', label: 'หลักภาษาและการใช้คำ' },
    { code: 'literature', label: 'วรรณคดีและโวหาร' },
  ],
  social: [
    { code: 'civics_econ', label: 'หน้าที่พลเมืองและเศรษฐศาสตร์' },
    { code: 'history_geo', label: 'ประวัติศาสตร์และภูมิศาสตร์' },
    { code: 'religion_culture', label: 'ศาสนาและวัฒนธรรม' },
  ],
};

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('ไม่พบ GEMINI_API_KEY ในระบบ กรุณาตั้งค่าใน Settings > Secrets');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = status === 429 || (typeof status === 'number' && status >= 500);
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

const PDF_QUESTIONS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      description: 'รายการข้อสอบปรนัยที่สกัดได้จากไฟล์ PDF เรียงตามลำดับข้อ',
      items: {
        type: Type.OBJECT,
        properties: {
          question_number: {
            type: Type.INTEGER,
            description: 'ลำดับข้อสอบในเอกสาร (เช่น 1, 2, 3)',
          },
          subject: {
            type: Type.STRING,
            description: 'รหัสวิชา ต้องเป็นหนึ่งใน: math, science, english, thai, social',
          },
          sub_topic: {
            type: Type.STRING,
            description:
              'รหัสหัวข้อย่อย เช่น algebra, geometry, statistics, physics, chemistry, biology, earth_space, conversation, grammar, vocabulary, reading, reading_comp, grammar_usage, literature, civics_econ, history_geo, religion_culture',
          },
          sub_topic_label: {
            type: Type.STRING,
            description: 'ชื่อพาร์ทหรือหัวข้อย่อยภาษาไทย/อังกฤษสำหรับแสดงผล',
          },
          passage_group: {
            type: Type.STRING,
            description: 'รหัสกลุ่มบทความเมื่อมีหลายข้อใช้บทความเดียวกัน (เช่น ENG_P1, THAI_P1) หากไม่มีให้ใส่ค่าว่าง',
          },
          passage_text: {
            type: Type.STRING,
            description: 'เนื้อหาบทความอ่านประกอบข้อสอบ (หากข้อนี้ใช้บทความร่วม ให้ใส่เนื้อหาบทความครบถ้วน) หากไม่มีให้ใส่ค่าว่าง',
          },
          question_text: {
            type: Type.STRING,
            description: 'ข้อความโจทย์ครบถ้วน ใช้ LaTeX $...$ หรือ $$...$$ สำหรับสมการคณิตศาสตร์/เคมี/ฟิสิกส์ทั้งหมด',
          },
          choice_a: { type: Type.STRING, description: 'ตัวเลือก A หรือ ข้อ 1 (ใช้ LaTeX $...$ หากมีสูตร)' },
          choice_b: { type: Type.STRING, description: 'ตัวเลือก B หรือ ข้อ 2' },
          choice_c: { type: Type.STRING, description: 'ตัวเลือก C หรือ ข้อ 3' },
          choice_d: { type: Type.STRING, description: 'ตัวเลือก D หรือ ข้อ 4' },
          choice_e: { type: Type.STRING, description: 'ตัวเลือก E หรือ ข้อ 5 (หากข้อสอบมี 4 ตัวเลือกให้ใส่ค่าว่าง)' },
          answer: {
            type: Type.STRING,
            description: 'เฉลยที่ถูกต้อง เป็นตัวอักษรพิมพ์ใหญ่ A, B, C, D หรือ E (หาก PDF ไม่มีเฉลยให้คำนวณ/วิเคราะห์คำตอบที่ถูกต้องที่สุด)',
          },
          explanation: {
            type: Type.STRING,
            description: 'เฉลยละเอียดอธิบายวิธีคิดเป็นภาษาไทย ใช้ LaTeX $...$ สำหรับสูตรคำนวณ',
          },
          difficulty: {
            type: Type.STRING,
            description: 'ระดับความยาก: easy, medium, หรือ hard',
          },
          expected_seconds: {
            type: Type.INTEGER,
            description: 'เวลาที่ควรใช้ทำข้อนี้ (วินาที) เช่น 60-150',
          },
          has_diagram_in_pdf: {
            type: Type.BOOLEAN,
            description: 'true หากข้อสอบใน PDF มีรูปภาพ แผนภาพ กราฟ หรือวงจรที่ผู้สอบควรแนบภาพประกอบเพิ่ม',
          },
        },
        required: [
          'subject',
          'sub_topic',
          'sub_topic_label',
          'question_text',
          'choice_a',
          'choice_b',
          'choice_c',
          'choice_d',
          'answer',
          'explanation',
        ],
      },
    },
  },
  required: ['questions'],
};

function sanitizePrefix(raw: unknown): string {
  const cleaned = String(raw || 'PDF')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 18);
  return cleaned || 'PDF';
}

function normalizeExtractedQuestions(
  rawList: Array<Record<string, unknown>>,
  defaultSubject: string,
  idPrefix: string
) {
  return rawList
    .filter((item) => item && typeof item.question_text === 'string' && item.question_text.trim().length > 0)
    .map((item, idx) => {
      const rawSubj = String(item.subject || '').trim().toLowerCase();
      const subject = VALID_SUBJECTS.has(rawSubj)
        ? rawSubj
        : VALID_SUBJECTS.has(defaultSubject)
        ? defaultSubject
        : 'math';

      const subjectTopics = SUB_TOPIC_DEFAULTS[subject] || SUB_TOPIC_DEFAULTS.math;
      const rawTopic = String(item.sub_topic || '').trim().toLowerCase();
      const matchedTopic = subjectTopics.find((t) => t.code === rawTopic) || subjectTopics[0];

      const choices: Record<string, string> = {};
      if (String(item.choice_a || '').trim()) choices.A = String(item.choice_a).trim();
      if (String(item.choice_b || '').trim()) choices.B = String(item.choice_b).trim();
      if (String(item.choice_c || '').trim()) choices.C = String(item.choice_c).trim();
      if (String(item.choice_d || '').trim()) choices.D = String(item.choice_d).trim();
      if (String(item.choice_e || '').trim()) choices.E = String(item.choice_e).trim();

      let answer = String(item.answer || 'A')
        .trim()
        .toUpperCase()
        .replace(/[^A-E]/g, '')
        .slice(0, 1);
      if (!answer || !choices[answer]) {
        answer = Object.keys(choices)[0] || 'A';
      }

      const rawDiff = String(item.difficulty || 'medium').trim().toLowerCase();
      const difficulty = ['easy', 'medium', 'hard'].includes(rawDiff) ? rawDiff : 'medium';

      const expectedSec = Number(item.expected_seconds);
      const qNum = Number(item.question_number) || idx + 1;
      const paddedNum = String(qNum).padStart(3, '0');

      return {
        id: `${idPrefix}-${paddedNum}`,
        subject,
        sub_topic: rawTopic || matchedTopic.code,
        sub_topic_label: String(item.sub_topic_label || '').trim() || matchedTopic.label,
        passage_group: String(item.passage_group || '').trim(),
        passage_text: String(item.passage_text || '').trim(),
        question_text: String(item.question_text || '').trim(),
        image: '',
        choices,
        answer,
        explanation: String(item.explanation || '').trim(),
        difficulty,
        expected_seconds: Number.isFinite(expectedSec) && expectedSec >= 20 && expectedSec <= 600 ? Math.round(expectedSec) : 90,
        has_diagram_in_pdf: Boolean(item.has_diagram_in_pdf),
      };
    });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, pdfParserAvailable: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/parse-pdf', async (req, res) => {
    try {
      const {
        fileName = 'exam.pdf',
        pdfBase64 = '',
        defaultSubject = 'auto',
        idPrefix = 'PDF',
        pageHint = '',
        autoExplain = true,
      } = req.body || {};

      if (typeof pdfBase64 !== 'string' || !pdfBase64.trim()) {
        return res.status(400).json({ ok: false, error: 'ไม่พบข้อมูลไฟล์ PDF กรุณาเลือกไฟล์ใหม่อีกครั้ง' });
      }

      const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim();
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
      if (approxBytes > MAX_PDF_BYTES) {
        return res.status(413).json({
          ok: false,
          error: 'ไฟล์ PDF มีขนาดใหญ่เกิน 16 MB กรุณาแบ่งไฟล์เป็นชุดย่อยก่อนอัปโหลด',
        });
      }

      const ai = createGeminiClient();

      const subjectInstruction =
        defaultSubject && defaultSubject !== 'auto' && VALID_SUBJECTS.has(defaultSubject)
          ? `ข้อสอบในไฟล์นี้เป็นวิชา "${defaultSubject}" เป็นหลัก ให้จัดหมวดหมู่ sub_topic ให้ตรงกับหัวข้อย่อยของวิชานี้`
          : 'ให้ตรวจจับวิชา (math, science, english, thai, social) และหัวข้อย่อย (sub_topic) ของแต่ละข้อโดยอัตโนมัติ';

      const rangeInstruction =
        typeof pageHint === 'string' && pageHint.trim()
          ? `ขอบเขตที่ผู้ใช้ต้องการสกัด: ${pageHint.trim()}`
          : 'สกัดข้อสอบปรนัยทุกข้อที่ปรากฏในไฟล์ PDF นี้เรียงตามลำดับ';

      const explainInstruction = autoExplain
        ? 'หากในไฟล์ PDF ไม่มีเฉลยหรือวิธีทำ ให้คำนวณและวิเคราะห์คำตอบที่ถูกต้องพร้อมเขียนเฉลยละเอียดเป็นภาษาไทยให้ครบทุกข้อ'
        : 'ดึงเฉลยตามที่ปรากฏในเอกสาร หากไม่มีเฉลยให้ระบุคำตอบที่ถูกต้องที่สุดพร้อมคำอธิบายสั้นกระชับ';

      const systemInstruction = [
        'คุณคือผู้เชี่ยวชาญด้านการแปลงข้อสอบเข้าโรงเรียนเตรียมอุดมศึกษา (แผนวิทย์–คณิต) จากเอกสาร PDF เป็นข้อมูล JSON ที่มีโครงสร้างแม่นยำสำหรับเว็บสอบออนไลน์ที่แสดงผลสมการด้วย KaTeX',
        'กฎสำคัญ:',
        '1. แปลงสัญลักษณ์และสมการคณิตศาสตร์ ฟิสิกส์ เคมี ทุกจุดเป็นรูปแบบ LaTeX ที่รองรับ KaTeX โดยครอบสูตรในบรรทัดด้วย $...$ และสูตรขึ้นบรรทัดใหม่ด้วย $$...$$ (เช่น $\\frac{a}{b}$, $x^2$, $\\text{H}_2\\text{SO}_4$, $30^\\circ$)',
        '2. หากเอกสารใช้ตัวเลือก ก. ข. ค. ง. หรือ 1. 2. 3. 4. 5. ให้แมปเป็น choice_a, choice_b, choice_c, choice_d (และ choice_e ถ้ามี 5 ตัวเลือก) และตัดเลข/ตัวอักษรหน้าตัวเลือกออกให้เหลือเฉพาะเนื้อหาตัวเลือก',
        '3. หากมีบทความอ่าน (Reading Passage) ที่ใช้ร่วมกันหลายข้อ ให้ใส่ passage_group เหมือนกัน (เช่น ENG_P1, THAI_P1) และใส่เนื้อหาบทความครบถ้วนใน passage_text ของทุกข้อในกลุ่มนั้น',
        '4. ห้ามใส่ตัวเลขข้อ (เช่น "1.", "ข้อ 1") ซ้ำหน้าข้อความโจทย์หากไม่จำเป็น ให้ดึงเฉพาะเนื้อหาโจทย์ให้สะอาดอ่านง่าย',
        '5. หากข้อใดมีรูปภาพ แผนภาพ กราฟ หรือวงจรไฟฟ้าประกอบใน PDF ให้ตั้งค่า has_diagram_in_pdf เป็น true',
      ].join('\n');

      const promptText = [
        `ชื่อไฟล์: ${String(fileName).slice(0, 120)}`,
        subjectInstruction,
        rangeInstruction,
        explainInstruction,
        'ตอบกลับเป็น JSON ตามสคีมาที่กำหนดเท่านั้น',
      ].join('\n');

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: cleanBase64,
                },
              },
              {
                text: promptText,
              },
            ],
          },
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: PDF_QUESTIONS_SCHEMA,
          },
        })
      );

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({
          ok: false,
          error: 'ไม่สามารถอ่านข้อความข้อสอบจากไฟล์ PDF นี้ได้ กรุณาลองไฟล์ที่คมชัดขึ้นหรือแบ่งหน้าให้น้อยลง',
        });
      }

      let parsed: { questions?: Array<Record<string, unknown>> };
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({
          ok: false,
          error: 'ข้อมูลที่สกัดได้ไม่สมบูรณ์ (อาจมีจำนวนข้อมากเกินไปในไฟล์เดียว) แนะนำแบ่ง PDF ทีละ 10–25 ข้อแล้วลองใหม่',
        });
      }

      const prefix = sanitizePrefix(idPrefix);
      const questions = normalizeExtractedQuestions(
        Array.isArray(parsed.questions) ? parsed.questions : [],
        defaultSubject,
        prefix
      );

      if (questions.length === 0) {
        return res.status(422).json({
          ok: false,
          error: 'ไม่พบข้อสอบปรนัยในไฟล์ PDF ที่อัปโหลด กรุณาตรวจสอบไฟล์หรือขอบเขตหน้าที่ระบุ',
        });
      }

      const diagramCount = questions.filter((q) => q.has_diagram_in_pdf).length;
      return res.json({
        ok: true,
        questions,
        summary: {
          totalExtracted: questions.length,
          diagramCount,
          fileName: String(fileName),
        },
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการแปลงไฟล์ PDF';
      const status = (err as { status?: number })?.status;

      if (status === 400 || status === 403) {
        return res.status(status).json({
          ok: false,
          error: 'การเชื่อมต่อ Gemini API ไม่สำเร็จ กรุณาตรวจสอบ API Key ใน Settings > Secrets',
        });
      }
      if (status === 429) {
        return res.status(429).json({
          ok: false,
          error: 'ใช้งานเกินโควตาชั่วคราว กรุณารอสักครู่แล้วลองใหม่อีกครั้ง',
        });
      }

      return res.status(500).json({ ok: false, error: message });
    }
  });

  // Serve static folders directly (images, gas) in both dev and prod
  app.use('/images', express.static(path.resolve(__dirname, 'images')));
  app.use('/gas', express.static(path.resolve(__dirname, 'gas')));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Triam Udom Mockup Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

/**
 * js/mockData.js
 * 18 Sample Entrance Exam Questions for Triam Udom Suksa (Sci-Math Track)
 * Covers all 5 subjects, multiple sub_topics, KaTeX math, SVG diagrams,
 * 4- and 5-choice items, and grouped reading passages.
 */

export const MOCK_QUESTIONS = [
  // =========================================================================
  // MATHEMATICS (4 questions across algebra, geometry, statistics)
  // =========================================================================
  {
    id: 'MATH-001',
    subject: 'math',
    sub_topic: 'algebra',
    sub_topic_label: 'พีชคณิตและสมการ',
    passage_group: '',
    passage_text: '',
    question_text:
      'กำหนดให้ $\\alpha$ และ $\\beta$ เป็นรากของสมการพหุนาม $2x^2 - 7x + 4 = 0$ จงหาค่าของ $$\\frac{\\alpha}{\\beta} + \\frac{\\beta}{\\alpha}$$',
    image: '',
    choices: {
      A: '$\\frac{25}{8}$',
      B: '$\\frac{33}{8}$',
      C: '$\\frac{41}{8}$',
      D: '$\\frac{49}{8}$',
    },
    answer: 'B',
    explanation:
      'จากความสัมพันธ์ของรากและสัมประสิทธิ์ (Vieta\'s Formulas) จะได้ $\\alpha + \\beta = \\frac{7}{2}$ และ $\\alpha\\beta = \\frac{4}{2} = 2$ ดังนั้น $$\\frac{\\alpha}{\\beta} + \\frac{\\beta}{\\alpha} = \\frac{\\alpha^2 + \\beta^2}{\\alpha\\beta} = \\frac{(\\alpha + \\beta)^2 - 2\\alpha\\beta}{\\alpha\\beta} = \\frac{\\left(\\frac{7}{2}\\right)^2 - 2(2)}{2} = \\frac{\\frac{49}{4} - 4}{2} = \\frac{33}{8}$$',
    difficulty: 'medium',
    expected_seconds: 110,
  },
  {
    id: 'MATH-002',
    subject: 'math',
    sub_topic: 'algebra',
    sub_topic_label: 'พีชคณิตและสมการ',
    passage_group: '',
    passage_text: '',
    question_text:
      'ผลบวกของคำตอบทั้งหมดที่เป็นจำนวนจริงของสมการ $$2^{x+1} + 2^{1-x} = 5$$ เท่ากับข้อใด',
    image: '',
    choices: {
      A: '$-1$',
      B: '$0$',
      C: '$1$',
      D: '$2$',
      E: '$\\log_2 5$',
    },
    answer: 'B',
    explanation:
      'ให้ $u = 2^x > 0$ สมการจะเปลี่ยนเป็น $2u + \\frac{2}{u} = 5 \\Rightarrow 2u^2 - 5u + 2 = 0 \\Rightarrow (2u - 1)(u - 2) = 0$ ได้ $u = \\frac{1}{2}$ หรือ $u = 2$ นั่นคือ $2^x = 2^{-1} \\Rightarrow x = -1$ และ $2^x = 2^1 \\Rightarrow x = 1$ ดังนั้นผลบวกของคำตอบคือ $(-1) + 1 = 0$',
    difficulty: 'medium',
    expected_seconds: 100,
  },
  {
    id: 'MATH-003',
    subject: 'math',
    sub_topic: 'geometry',
    sub_topic_label: 'เรขาคณิตและตรีโกณมิติ',
    passage_group: '',
    passage_text: '',
    question_text:
      'จากรูป วงกลมจุดศูนย์กลาง $O$ มีคอร์ด $AB$ และคอร์ด $CD$ ตัดกันภายในวงกลมที่จุด $P$ โดยกำหนด $PA = 6$ หน่วย, $PB = 10$ หน่วย และ $PC = 4$ หน่วย จงหาความยาวของคอร์ด $CD$ ทั้งหมด ($PC + PD$)',
    image: 'math_geo_circle.svg',
    choices: {
      A: '$15$ หน่วย',
      B: '$17$ หน่วย',
      C: '$19$ หน่วย',
      D: '$21$ หน่วย',
    },
    answer: 'C',
    explanation:
      'โดยทฤษฎีบทกำลังของจุด (Intersecting Chords Theorem) จะได้ $PA \\cdot PB = PC \\cdot PD$ แทนค่า $6 \\times 10 = 4 \\times x \\Rightarrow x = 15$ หน่วย แต่โจทย์ถามความยาวคอร์ด $CD$ ทั้งหมด (จุดที่มักประมาท!) ดังนั้น $CD = PC + PD = 4 + 15 = 19$ หน่วย',
    difficulty: 'easy',
    expected_seconds: 85,
  },
  {
    id: 'MATH-004',
    subject: 'math',
    sub_topic: 'statistics',
    sub_topic_label: 'สถิติและความน่าจะเป็น',
    passage_group: '',
    passage_text: '',
    question_text:
      'ข้อมูลชุดหนึ่งประกอบด้วยจำนวน $n$ จำนวน มีค่าเฉลี่ยเลขคณิต $\\bar{x} = 24$ และส่วนเบี่ยงเบนมาตรฐาน $s = 5$ หากนำข้อมูลทุกตัวมาแปลงเป็น $y_i = 2x_i - 10$ แล้วค่าเฉลี่ยเลขคณิตและความแปรปรวนของข้อมูลชุดใหม่ $y_i$ จะเท่ากับข้อใดตามลำดับ',
    image: '',
    choices: {
      A: '$38$ และ $10$',
      B: '$38$ และ $100$',
      C: '$48$ และ $50$',
      D: '$38$ และ $50$',
    },
    answer: 'B',
    explanation:
      'สมบัติของการแปลงเชิงเส้น $y_i = ax_i + b$: ค่าเฉลี่ยใหม่คือ $\\bar{y} = 2\\bar{x} - 10 = 2(24) - 10 = 38$ ส่วนเบี่ยงเบนมาตรฐานใหม่คือ $s_y = |a| s_x = 2(5) = 10$ ดังนั้นความแปรปรวนใหม่คือ $s_y^2 = 10^2 = 100$',
    difficulty: 'medium',
    expected_seconds: 90,
  },

  // =========================================================================
  // THAI LANGUAGE (3 questions across reading_comp, grammar_usage, literature)
  // =========================================================================
  {
    id: 'THAI-001',
    subject: 'thai',
    sub_topic: 'reading_comp',
    sub_topic_label: 'การอ่านและวิเคราะห์สาร',
    passage_group: 'THAI_P1',
    passage_text:
      'บทความเพื่อตอบคำถาม 2 ข้อ:\n\n“ความเงียบในห้องสมุดโบราณมิใช่ความว่างเปล่า หากแต่เป็นพื้นที่ซึ่งเสียงแห่งยุคสมัยก่อนหน้าถูกเก็บรักษาไว้ในรูปของตัวอักษร เมื่อผู้อ่านเปิดหน้ากระดาษเหลืองกรอบ บทสนทนาข้ามกาลเวลาก็เริ่มต้นขึ้นโดยไม่ต้องเอ่ยถ้อยคำใด ยิ่งสังคมร่วมสมัยเร่งความเร็วในการบริโภคข่าวสารสั้น ๆ มากเพียงใด การอ่านอย่างพินิจพิเคราะห์ยิ่งกลายเป็นทักษะที่ทวนกระแส แต่กลับจำเป็นอย่างยิ่งต่อการตั้งคำถามและกลั่นกรองความจริง”',
    question_text: 'จากบทความข้างต้น ข้อใดสรุปใจความสำคัญได้ตรงประเด็นที่สุด',
    image: '',
    choices: {
      A: 'ห้องสมุดโบราณกำลังเสื่อมความนิยมเพราะคนรุ่นใหม่ไม่ชอบความเงียบ',
      B: 'การอ่านอย่างไตร่ตรองยังคงเป็นทักษะสำคัญในการคัดกรองความจริงท่ามกลางยุคข่าวสารเร่งรีบ',
      C: 'หนังสือกระดาษมีความน่าเชื่อถือมากกว่าข่าวสารในสื่อออนไลน์ทุกประเภท',
      D: 'การสนทนาที่ดีควรเกิดขึ้นในที่เงียบสงบมากกว่าพื้นที่สาธารณะ',
    },
    answer: 'B',
    explanation:
      'ผู้เขียนเปรียบเทียบความเงียบของห้องสมุดกับการสนทนาข้ามกาลเวลา เพื่อชูประเด็นหลักในประโยคสุดท้ายว่า แม้ยุคปัจจุบันจะเร่งรีบในการบริโภคข้อมูลสั้น ๆ แต่การอ่านอย่างพินิจพิเคราะห์ยิ่งจำเป็นต่อการตั้งคำถามและกลั่นกรองความจริง',
    difficulty: 'easy',
    expected_seconds: 65,
  },
  {
    id: 'THAI-002',
    subject: 'thai',
    sub_topic: 'reading_comp',
    sub_topic_label: 'การอ่านและวิเคราะห์สาร',
    passage_group: 'THAI_P1',
    passage_text:
      'บทความเพื่อตอบคำถาม 2 ข้อ:\n\n“ความเงียบในห้องสมุดโบราณมิใช่ความว่างเปล่า หากแต่เป็นพื้นที่ซึ่งเสียงแห่งยุคสมัยก่อนหน้าถูกเก็บรักษาไว้ในรูปของตัวอักษร เมื่อผู้อ่านเปิดหน้ากระดาษเหลืองกรอบ บทสนทนาข้ามกาลเวลาก็เริ่มต้นขึ้นโดยไม่ต้องเอ่ยถ้อยคำใด ยิ่งสังคมร่วมสมัยเร่งความเร็วในการบริโภคข่าวสารสั้น ๆ มากเพียงใด การอ่านอย่างพินิจพิเคราะห์ยิ่งกลายเป็นทักษะที่ทวนกระแส แต่กลับจำเป็นอย่างยิ่งต่อการตั้งคำถามและกลั่นกรองความจริง”',
    question_text: 'ข้อความว่า “เสียงแห่งยุคสมัยก่อนหน้าถูกเก็บรักษาไว้ในรูปของตัวอักษร” ปรากฏโวหารภาพพจน์ใดชัดเจนที่สุด',
    image: '',
    choices: {
      A: 'อุปมา (Simile)',
      B: 'อุปลักษณ์ (Metaphor)',
      C: 'สัทพจน์ (Onomatopoeia)',
      D: 'ปฏิพากย์ (Paradox)',
    },
    answer: 'B',
    explanation:
      'เป็นการเปรียบเทียบความคิดและบันทึกของผู้คนในอดีตว่าเป็น “เสียงแห่งยุคสมัยก่อนหน้า” โดยไม่ใช้คำเชื่อมเปรียบเทียบ (เช่น ดุจ เหมือน ราวกับ) จึงเป็นอุปลักษณ์ ส่วน “บทสนทนาข้ามกาลเวลา” ก็สอดคล้องกับการเปรียบเทียบเชิงอุปลักษณ์เช่นกัน',
    difficulty: 'medium',
    expected_seconds: 60,
  },
  {
    id: 'THAI-003',
    subject: 'thai',
    sub_topic: 'grammar_usage',
    sub_topic_label: 'หลักภาษาและการใช้คำ',
    passage_group: '',
    passage_text: '',
    question_text: 'ข้อใดทุกคำเป็น “คำสมาสแบบมีสนธิ” (คำสนธิ) ทั้งหมด',
    image: '',
    choices: {
      A: 'ราชการ, วิทยาเขต, มหาวิทยาลัย',
      B: 'ธันวาคม, นโยบาย, มหัศจรรย์',
      C: 'พลศึกษา, พิพิธภัณฑ์, รัฐศาสตร์',
      D: 'ภูมิศาสตร์, เกษตรกรรม, ประวัติศาสตร์',
    },
    answer: 'B',
    explanation:
      'ธันวาคม (ธนุ + อาคม → สระสนธิ), นโยบาย (นย + อุบาย → สระสนธิ), มหัศจรรย์ (มหา + อัศจรรย์ → สระสนธิ) ทั้งสามคำเกิดการกลมกลืนเสียงที่รอยต่อ ส่วนตัวเลือกอื่นมีคำสมาสที่ไม่สนธิ เช่น ราชการ วิทยาเขต พลศึกษา รัฐศาสตร์ ภูมิศาสตร์ เกษตรกรรม',
    difficulty: 'hard',
    expected_seconds: 75,
  },

  // =========================================================================
  // SOCIAL STUDIES (2 questions across civics_econ, history_geo)
  // =========================================================================
  {
    id: 'SOC-001',
    subject: 'social',
    sub_topic: 'civics_econ',
    sub_topic_label: 'หน้าที่พลเมืองและเศรษฐศาสตร์',
    passage_group: '',
    passage_text: '',
    question_text:
      'หากประเทศเผชิญภาวะเงินเฟ้อรุนแรงจากอุปสงค์ดึง (Demand-Pull Inflation) ธนาคารแห่งประเทศไทยควรดำเนินนโยบายการเงินแบบใดเพื่อชะลอความร้อนแรงทางเศรษฐกิจ',
    image: '',
    choices: {
      A: 'ปรับลดอัตราดอกเบี้ยนโยบาย และรับซื้อพันธบัตรรัฐบาลจากธนาคารพาณิชย์',
      B: 'ปรับขึ้นอัตราดอกเบี้ยนโยบาย และเพิ่มอัตราเงินสดสำรองตามกฎหมาย',
      C: 'ปรับลดอัตราภาษีมูลค่าเพิ่ม และเพิ่มงบประมาณขาดดุลภาครัฐ',
      D: 'ปรับลดอัตราเงินสดสำรองตามกฎหมาย เพื่อเพิ่มสภาพคล่องในระบบ',
    },
    answer: 'B',
    explanation:
      'การแก้ไขภาวะเงินเฟ้อจากอุปสงค์ดึงต้องใช้ “นโยบายการเงินแบบหดตัว (Contractionary Monetary Policy)” ได้แก่ การปรับขึ้นอัตราดอกเบี้ยนโยบาย ขายพันธบัตรรัฐบาล หรือเพิ่มอัตราเงินสดสำรองตามกฎหมาย เพื่อลดปริมาณเงินหมุนเวียนในระบบ ส่วนข้อ C เป็นนโยบายการคลังแบบขยายตัวซึ่งยิ่งกระตุ้นเงินเฟ้อ',
    difficulty: 'medium',
    expected_seconds: 65,
  },
  {
    id: 'SOC-002',
    subject: 'social',
    sub_topic: 'history_geo',
    sub_topic_label: 'ประวัติศาสตร์และภูมิศาสตร์',
    passage_group: '',
    passage_text: '',
    question_text:
      'การปฏิรูปการปกครองในสมัยรัชกาลที่ 5 ที่จัดตั้ง “มณฑลเทศาภิบาล” ขึ้นในปี พ.ศ. 2435 ส่งผลสำคัญที่สุดต่อโครงสร้างรัฐไทยในข้อใด',
    image: '',
    choices: {
      A: 'กระจายอำนาจการเก็บภาษีให้เจ้าเมืองประเทศราชบริหารอย่างอิสระเต็มที่',
      B: 'รวมศูนย์อำนาจการปกครองส่วนภูมิภาคเข้าสู่กระทรวงมหาดไทยเพื่อความเป็นเอกภาพของรัฐชาติ',
      C: 'ยกเลิกระบบศาลยุติธรรมแบบเดิมและโอนคดีทั้งหมดให้สภาที่ปรึกษาราชการแผ่นดิน',
      D: 'เปลี่ยนระบบการปกครองจากสมบูรณาญาสิทธิราชย์เป็นประชาธิปไตยแบบรัฐสภาทันที',
    },
    answer: 'B',
    explanation:
      'ระบบเทศาภิบาล (นำโดยสมเด็จฯ กรมพระยาดำรงราชานุภาพ) เป็นการรวบหัวเมืองต่าง ๆ จัดตั้งเป็นมณฑล มีข้าหลวงเทศาภิบาลจากส่วนกลางไปกำกับดูแล เพื่อลดระบบกินเมืองและรวมศูนย์อำนาจเข้าสู่ส่วนกลางรับมือภัยคุกคามจากลัทธิจักรวรรดินิยมตะวันตก',
    difficulty: 'easy',
    expected_seconds: 60,
  },

  // =========================================================================
  // SCIENCE (4 questions across physics, chemistry, biology, earth_space)
  // =========================================================================
  {
    id: 'SCI-001',
    subject: 'science',
    sub_topic: 'physics',
    sub_topic_label: 'ฟิสิกส์',
    passage_group: '',
    passage_text: '',
    question_text:
      'จากวงจรไฟฟ้ากระแสตรงในรูป แหล่งกำเนิดไฟฟ้ามีแรงเคลื่อนไฟฟ้า $E = 12\\text{ V}$ ความต้านทานภายในเป็นศูนย์ ต่อกับตัวต้านทาน $R_1 = 4\\,\\Omega$, $R_2 = 6\\,\\Omega$ และ $R_3 = 3\\,\\Omega$ จงหากำลังไฟฟ้าที่สูญเสียบนตัวต้านทาน $R_3$',
    image: 'sci_physics_circuit.svg',
    choices: {
      A: '$2.67\\text{ W}$',
      B: '$4.00\\text{ W}$',
      C: '$5.33\\text{ W}$',
      D: '$8.00\\text{ W}$',
    },
    answer: 'C',
    explanation:
      'ความต้านทานขนาน $R_{23} = \\frac{6 \\times 3}{6 + 3} = 2\\,\\Omega$ ดังนั้นความต้านทานรวม $R_{eq} = R_1 + R_{23} = 4 + 2 = 6\\,\\Omega$ กระแสไฟฟ้ารวม $I = \\frac{12}{6} = 2\\text{ A}$ ความต่างศักย์คร่อมช่วงขนาน $AB$ คือ $V_{AB} = I \\cdot R_{23} = 2 \\times 2 = 4\\text{ V}$ ดังนั้นกำลังไฟฟ้าบน $R_3$ คือ $$P_3 = \\frac{V_{AB}^2}{R_3} = \\frac{4^2}{3} = \\frac{16}{3} \\approx 5.33\\text{ W}$$',
    difficulty: 'medium',
    expected_seconds: 105,
  },
  {
    id: 'SCI-002',
    subject: 'science',
    sub_topic: 'chemistry',
    sub_topic_label: 'เคมี',
    passage_group: '',
    passage_text: '',
    question_text:
      'ในการไทเทรตสารละลายกรดซัลฟิวริก ($\\text{H}_2\\text{SO}_4$) ปริมาตร $25.0\\text{ mL}$ ด้วยสารละลายโซเดียมไฮดรอกไซด์ ($\\text{NaOH}$) เข้มข้น $0.20\\text{ mol/L}$ พบว่าถึงจุดยุติเมื่อใช้ $\\text{NaOH}$ ปริมาตร $40.0\\text{ mL}$ ตามสมการ $$\\text{H}_2\\text{SO}_4 + 2\\text{NaOH} \\rightarrow \\text{Na}_2\\text{SO}_4 + 2\\text{H}_2\\text{O}$$ ความเข้มข้นของสารละลาย $\\text{H}_2\\text{SO}_4$ เท่ากับกี่ $\\text{mol/L}$',
    image: '',
    choices: {
      A: '$0.08\\text{ mol/L}$',
      B: '$0.16\\text{ mol/L}$',
      C: '$0.32\\text{ mol/L}$',
      D: '$0.64\\text{ mol/L}$',
    },
    answer: 'B',
    explanation:
      'จำนวนโมลของ $\\text{NaOH} = C \\times V = 0.20 \\times 0.040 = 0.0080\\text{ mol}$ จากอัตราส่วนสมการ $1:2$ จะได้โมลของ $\\text{H}_2\\text{SO}_4 = \\frac{0.0080}{2} = 0.0040\\text{ mol}$ ดังนั้นความเข้มข้นของ $\\text{H}_2\\text{SO}_4 = \\frac{0.0040}{0.025} = 0.16\\text{ mol/L}$',
    difficulty: 'medium',
    expected_seconds: 95,
  },
  {
    id: 'SCI-003',
    subject: 'science',
    sub_topic: 'biology',
    sub_topic_label: 'ชีววิทยา',
    passage_group: '',
    passage_text: '',
    question_text:
      'จากแผนภาพโครงสร้างคลอโรพลาสต์ที่กำหนด ข้อใดจับคู่บริเวณ **X** และ **Y** กับปฏิกิริยาและผลิตภัณฑ์หลักในกระบวนการสังเคราะห์ด้วยแสงได้ถูกต้องที่สุด',
    image: 'sci_bio_chloroplast.svg',
    choices: {
      A: 'X เกิด Calvin cycle ได้น้ำตาล G3P; Y เกิดปฏิกิริยาแสงได้ $\\text{O}_2$',
      B: 'X เกิดปฏิกิริยาแสง (Light reactions) ได้ $\\text{ATP}, \\text{NADPH}, \\text{O}_2$; Y เกิดวัฏจักรคัลวิน (Calvin cycle) ตรึง $\\text{CO}_2$',
      C: 'X เกิดไกลโคไลซิสได้ไพรูเวต; Y เกิดวัฏจักรเครบส์ได้ $\\text{CO}_2$',
      D: 'X เก็บเอนไซม์ RuBisCO เพื่อตรึงคาร์บอน; Y เป็นเยื่อหุ้มที่เกิดโฟโตลิซิสของน้ำ',
      E: 'ทั้ง X และ Y เกิดเฉพาะการตรึงคาร์บอนในเวลากลางคืนเหมือนกัน',
    },
    answer: 'B',
    explanation:
      'บริเวณ X คือเยื่อหุ้มไทลาคอยด์ที่ซ้อนกันเป็นกรานัม (Grana) ซึ่งเป็นแหล่งของรงควัตถุคลอโรฟิลล์ เกิดปฏิกิริยาแสง (Light-dependent reactions) ได้ $\\text{ATP}, \\text{NADPH}$ และก๊าซ $\\text{O}_2$ จากการแตกตัวของน้ำ ส่วนบริเวณ Y คือของเหลวสโตรมา (Stroma) ที่มีเอนไซม์ RuBisCO เกิดวัฏจักรคัลวินเพื่อตรึง $\\text{CO}_2$ สร้างน้ำตาล',
    difficulty: 'easy',
    expected_seconds: 75,
  },
  {
    id: 'SCI-004',
    subject: 'science',
    sub_topic: 'earth_space',
    sub_topic_label: 'โลก ดาราศาสตร์ และอวกาศ',
    passage_group: '',
    passage_text: '',
    question_text:
      'เหตุใดสถานีตรวจวัดแผ่นดินไหวที่อยู่ห่างจากจุดเหนือศูนย์เกิดแผ่นดินไหวเป็นมุมศูนย์กลางโลกมากกว่า $105^\\circ$ จึงไม่สามารถตรวจจับคลื่นทุติยภูมิ (S-wave) ได้เลย',
    image: '',
    choices: {
      A: 'คลื่น S-wave เดินทางได้เฉพาะบนผิวโลก จึงสลายพลังงานหมดก่อนถึงระยะ $105^\\circ$',
      B: 'แก่นโลกชั้นนอกมีสถานะเป็นของเหลว และคลื่น S-wave ซึ่งเป็นคลื่นตามขวางไม่สามารถเคลื่อนที่ผ่านของเหลวได้',
      C: 'ชั้นเนื้อโลกมีความหนาแน่นสูงเกินไปจนสะท้อนคลื่น S-wave กลับสู่เปลือกโลกทั้งหมด',
      D: 'คลื่น S-wave เคลื่อนที่ช้ากว่าคลื่น P-wave มากจนถูกคลื่นพื้นผิวหักล้างหมด',
    },
    answer: 'B',
    explanation:
      'คลื่น S-wave (Secondary / Shear wave) เป็นคลื่นตามขวางที่ต้องอาศัยแรงเฉือนในตัวกลาง จึงเคลื่อนที่ผ่านได้เฉพาะของแข็ง เมื่อคลื่นเดินทางมาชนรอยต่อระหว่างเนื้อโลกกับแก่นโลกชั้นนอกที่เป็นเหล็กและนิกเกิลหลอมเหลว คลื่น S-wave จึงไม่สามารถผ่านเข้าไปได้ เกิดเป็น S-wave Shadow Zone ตั้งแต่ $105^\\circ$ เป็นต้นไป',
    difficulty: 'medium',
    expected_seconds: 70,
  },

  // =========================================================================
  // ENGLISH (5 questions: conversation, grammar, vocabulary, 2x reading passage)
  // =========================================================================
  {
    id: 'ENG-001',
    subject: 'english',
    sub_topic: 'conversation',
    sub_topic_label: 'Conversation',
    passage_group: '',
    passage_text: '',
    question_text:
      'Situation: Two students are discussing their science fair prototype after a minor circuit failure.\n\n**Mint:** "I\'m sorry we have to rewire the sensor board tonight. I should have double-checked the voltage regulator."\n**Poom:** "__________. We caught the issue before tomorrow\'s judging, and fixing it will only take half an hour."',
    image: '',
    choices: {
      A: 'You really dropped the ball this time',
      B: 'No use crying over spilt milk',
      C: 'Suit yourself if you think so',
      D: 'That is easier said than done',
    },
    answer: 'B',
    explanation:
      'บริบทแสดงให้เห็นว่า Poom พยายามปลอบใจ Mint และมองในแง่ดีว่าเจอปัญหาก่อนวันตัดสินจริง สำนวน "No use crying over spilt milk" หมายถึง ไม่ต้องเสียใจกับความผิดพลาดที่ผ่านไปแล้ว เดินหน้าแก้ไขกันดีกว่า ซึ่งเข้ากับประโยคถัดไปที่สุด',
    difficulty: 'easy',
    expected_seconds: 55,
  },
  {
    id: 'ENG-002',
    subject: 'english',
    sub_topic: 'grammar',
    sub_topic_label: 'Grammar & Structure',
    passage_group: '',
    passage_text: '',
    question_text:
      'Not only __________ the accuracy of the spectrometer, but the engineering team also reduced its power consumption by nearly forty percent.',
    image: '',
    choices: {
      A: 'they improved',
      B: 'did they improve',
      C: 'they had improved',
      D: 'were they improving',
    },
    answer: 'B',
    explanation:
      'เมื่อประโยคขึ้นต้นด้วยคำวิเศษณ์ปฏิเสธ/จำกัดความ เช่น "Not only" ต้องใช้โครงสร้าง Negative Inversion (กริยาช่วย + ประธาน + กริยาแท้) และเนื่องจากประโยคหลังใช้ Past Simple ("reduced") จึงต้องใช้ "did they improve"',
    difficulty: 'medium',
    expected_seconds: 60,
  },
  {
    id: 'ENG-003',
    subject: 'english',
    sub_topic: 'vocabulary',
    sub_topic_label: 'Vocabulary',
    passage_group: '',
    passage_text: '',
    question_text:
      'Although the initial clinical trials appeared promising, subsequent peer-reviewed studies revealed several __________ flaws in the control group design that invalidated the original conclusion.',
    image: '',
    choices: {
      A: 'negligible',
      B: 'benevolent',
      C: 'fundamental',
      D: 'transient',
      E: 'redundant',
    },
    answer: 'C',
    explanation:
      'คำเชื่อม "Although ... promising" แสดงความขัดแย้ง และวลี "invalidated the original conclusion" (ทำให้ข้อสรุปเดิมใช้ไม่ได้) ชี้ว่าข้อบกพร่องต้องร้ายแรงหรือเป็นระดับรากฐาน คำว่า "fundamental" (ที่เป็นพื้นฐานสำคัญ/รากฐาน) จึงเหมาะสมที่สุด (negligible = เล็กน้อยจนละเลยได้)',
    difficulty: 'medium',
    expected_seconds: 65,
  },
  {
    id: 'ENG-004',
    subject: 'english',
    sub_topic: 'reading',
    sub_topic_label: 'Reading Comprehension',
    passage_group: 'ENG_P1',
    passage_text:
      'Passage: Urban Heat Islands & Passive Cooling Materials (Questions 1–2)\n\nAcross rapidly densifying Asian megacities, night-time air temperatures in commercial districts routinely remain $3^\\circ\\text{C}$ to $5^\\circ\\text{C}$ warmer than in surrounding rural floodplains—a phenomenon known as the Urban Heat Island (UHI) effect. Conventional asphalt roads and dark concrete facades absorb short-wave solar radiation throughout the afternoon and slowly re-emit it as long-wave infrared heat long after sunset. This thermal inertia forces residential air-conditioning units to run at peak loads well past midnight, creating a self-reinforcing loop in which waste heat from condensers warms the street canyon even further.\n\nIn response, materials scientists have developed daytime radiative-cooling coatings engineered from porous barium sulfate polymers. Unlike standard white paint, which still absorbs a small fraction of ultraviolet sunlight, these micro-structured coatings reflect over $97\\%$ of incoming solar energy while simultaneously emitting internal heat through the Earth\'s atmospheric infrared window ($8\\text{–}13\\,\\mu\\text{m}$) directly into outer space. Field trials on rooftop laboratories demonstrated surface temperatures up to $4.5^\\circ\\text{C}$ below the ambient air temperature even under direct midday sun, offering a passive cooling strategy that requires zero electricity.',
    question_text:
      'According to the passage, what creates the "self-reinforcing loop" described in the first paragraph?',
    image: '',
    choices: {
      A: 'Rural floodplains blocking cool evening winds from entering commercial districts',
      B: 'Barium sulfate coatings reflecting heat down onto neighboring asphalt roads',
      C: 'Stored building heat driving higher air-conditioning use, whose exhaust warms streets further',
      D: 'Short-wave ultraviolet light escaping directly through the atmospheric window at night',
    },
    answer: 'C',
    explanation:
      'ย่อหน้าแรกอธิบายชัดเจนว่า ความร้อนที่สะสมในถนนและคอนกรีตทำให้เครื่องปรับอากาศต้องทำงานหนักจนเกินเที่ยงคืน และความร้อนทิ้ง (waste heat) จากคอมเพรสเซอร์แอร์ก็ยิ่งทำให้ถนนร้อนขึ้นอีก เกิดเป็นวงจรเสริมแรง (self-reinforcing loop)',
    difficulty: 'medium',
    expected_seconds: 85,
  },
  {
    id: 'ENG-005',
    subject: 'english',
    sub_topic: 'reading',
    sub_topic_label: 'Reading Comprehension',
    passage_group: 'ENG_P1',
    passage_text:
      'Passage: Urban Heat Islands & Passive Cooling Materials (Questions 1–2)\n\nAcross rapidly densifying Asian megacities, night-time air temperatures in commercial districts routinely remain $3^\\circ\\text{C}$ to $5^\\circ\\text{C}$ warmer than in surrounding rural floodplains—a phenomenon known as the Urban Heat Island (UHI) effect. Conventional asphalt roads and dark concrete facades absorb short-wave solar radiation throughout the afternoon and slowly re-emit it as long-wave infrared heat long after sunset. This thermal inertia forces residential air-conditioning units to run at peak loads well past midnight, creating a self-reinforcing loop in which waste heat from condensers warms the street canyon even further.\n\nIn response, materials scientists have developed daytime radiative-cooling coatings engineered from porous barium sulfate polymers. Unlike standard white paint, which still absorbs a small fraction of ultraviolet sunlight, these micro-structured coatings reflect over $97\\%$ of incoming solar energy while simultaneously emitting internal heat through the Earth\'s atmospheric infrared window ($8\\text{–}13\\,\\mu\\text{m}$) directly into outer space. Field trials on rooftop laboratories demonstrated surface temperatures up to $4.5^\\circ\\text{C}$ below the ambient air temperature even under direct midday sun, offering a passive cooling strategy that requires zero electricity.',
    question_text:
      'How do the porous barium sulfate coatings differ from standard white paint as described in paragraph 2?',
    image: '',
    choices: {
      A: 'They require a low-voltage electric current to activate infrared emission.',
      B: 'They reflect over 97% of solar energy and radiate heat into space, cooling surfaces below ambient air temperature.',
      C: 'They absorb ultraviolet radiation to store energy for night-time heating.',
      D: 'They can only reduce surface temperatures after sunset when air conditioners are switched off.',
    },
    answer: 'B',
    explanation:
      'ย่อหน้าที่ 2 ระบุว่าสารเคลือบแบเรียมซัลเฟตสะท้อนพลังงานแสงอาทิตย์ได้มากกว่า 97% พร้อมแผ่รังสีความร้อนผ่านหน้าต่างอินฟราเรดของชั้นบรรยากาศออกสู่อวกาศ จนทำให้อุณหภูมิพื้นผิวต่ำกว่าอากาศรอบข้างได้ถึง $4.5^\\circ\\text{C}$ แม้อยู่กลางแดดเที่ยงวันโดยไม่ใช้ไฟฟ้า',
    difficulty: 'medium',
    expected_seconds: 80,
  },
];

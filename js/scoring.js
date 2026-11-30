/**
 * js/scoring.js
 * Triam Udom Suksa (Sci-Math Track) Scoring & Diagnostic Analytics Engine
 * Computes Raw Score, Weighted Score (25/25/25/12.5/12.5), T-Score,
 * Part/Sub-topic Pacing vs Quota, Wasted Time flags, and Careless Mistake Index.
 */

import { DEFAULT_CONFIG, getPartLabel } from './config.js';

/**
 * Calculate T-Score: T = 50 + 10 * ((X - mean) / SD)
 */
export function calculateTScore(scorePercent, mean, sd) {
  const safeSD = typeof sd === 'number' && sd > 0.001 ? sd : 12;
  const safeMean = typeof mean === 'number' ? mean : 50;
  const rawT = 50 + 10 * ((scorePercent - safeMean) / safeSD);
  return Math.round(Math.max(10, Math.min(90, rawT)) * 100) / 100;
}

/**
 * Format seconds into compact Thai readable duration (e.g. "2 น. 15 วิ." or "42 วิ.")
 */
export function formatDurationShort(totalSeconds) {
  const sec = Math.max(0, Math.round(totalSeconds || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return `${rem} วิ.`;
  if (rem === 0) return `${mins} น.`;
  return `${mins} น. ${rem} วิ.`;
}

/**
 * Evaluate a finished exam session and return complete analytics summary
 */
export function evaluateExamAttempt({
  questions,
  answers,
  flaggedIds,
  questionTimes,
  partElapsedSeconds,
  partQuotaSeconds,
  benchmarks,
  previousHistory = {},
  totalElapsedSeconds = 0,
}) {
  const flaggedSet = new Set(flaggedIds || []);
  const subjectGroups = {};
  const partGroups = {};

  // Step 1: Group questions by subject and by (subject::sub_topic)
  for (const q of questions) {
    const subj = q.subject;
    const partKey = `${subj}::${q.sub_topic}`;
    const selected = answers[q.id] || null;
    const isCorrect = selected !== null && selected === q.answer;
    const timeSpent = Math.max(0, Math.round(questionTimes[q.id] || 0));

    if (!subjectGroups[subj]) {
      subjectGroups[subj] = {
        subject: subj,
        meta: DEFAULT_CONFIG.SUBJECTS[subj] || {
          nameTh: subj,
          weight: 0.2,
          weightPercent: 20,
        },
        total: 0,
        answered: 0,
        correct: 0,
        totalTimeSec: 0,
        items: [],
      };
    }

    if (!partGroups[partKey]) {
      partGroups[partKey] = {
        partKey,
        subject: subj,
        subjectNameTh: DEFAULT_CONFIG.SUBJECTS[subj]?.nameTh || subj,
        sub_topic: q.sub_topic,
        sub_topic_label: getPartLabel(subj, q.sub_topic, q.sub_topic_label),
        total: 0,
        correct: 0,
        quotaSec: partQuotaSeconds[partKey] || 900,
        actualSec: Math.round(partElapsedSeconds[partKey] || 0),
        sumQuestionSec: 0,
      };
    }

    subjectGroups[subj].total += 1;
    if (selected !== null) subjectGroups[subj].answered += 1;
    if (isCorrect) subjectGroups[subj].correct += 1;
    subjectGroups[subj].totalTimeSec += timeSpent;
    subjectGroups[subj].items.push({ q, selected, isCorrect, timeSpent });

    partGroups[partKey].total += 1;
    if (isCorrect) partGroups[partKey].correct += 1;
    partGroups[partKey].sumQuestionSec += timeSpent;
  }

  // Step 2: Compute subject averages, raw %, weighted score, and T-Score
  const subjectBreakdown = [];
  let totalQuestions = questions.length;
  let totalCorrect = 0;
  let totalAnswered = 0;
  let totalQuestionTimeSec = 0;

  let weightedEarned = 0;
  let activeWeightSum = 0;
  let weightedTScoreSum = 0;

  const orderedSubjects = DEFAULT_CONFIG.SUBJECT_ORDER.filter((s) => subjectGroups[s]);
  // Include any non-standard subject codes if imported from custom Google Sheets
  for (const subjKey of Object.keys(subjectGroups)) {
    if (!orderedSubjects.includes(subjKey)) orderedSubjects.push(subjKey);
  }

  const subjectAvgTimeMap = {};

  for (const subjKey of orderedSubjects) {
    const grp = subjectGroups[subjKey];
    const weight = DEFAULT_CONFIG.SUBJECT_WEIGHTS[subjKey] ?? grp.meta.weight ?? 0.2;
    const rawPercent = grp.total > 0 ? (grp.correct / grp.total) * 100 : 0;
    const weightedPoints = rawPercent * weight; // Out of (weight * 100), e.g., out of 25 or 12.5
    const bench =
      benchmarks?.[subjKey] ||
      DEFAULT_CONFIG.DEFAULT_BENCHMARKS[subjKey] ||
      { mean: 50, sd: 15, source: 'ค่าอ้างอิงเริ่มต้น' };
    const tScore = calculateTScore(rawPercent, bench.mean, bench.sd);
    const avgTimeSec = grp.total > 0 ? grp.totalTimeSec / grp.total : 0;

    subjectAvgTimeMap[subjKey] = avgTimeSec;
    totalCorrect += grp.correct;
    totalAnswered += grp.answered;
    totalQuestionTimeSec += grp.totalTimeSec;

    weightedEarned += weightedPoints;
    activeWeightSum += weight;
    weightedTScoreSum += tScore * weight;

    subjectBreakdown.push({
      subject: subjKey,
      nameTh: grp.meta.nameTh,
      nameEn: grp.meta.nameEn,
      weight,
      weightPercent: Math.round(weight * 1000) / 10,
      correct: grp.correct,
      answered: grp.answered,
      total: grp.total,
      rawPercent: Math.round(rawPercent * 100) / 100,
      weightedPoints: Math.round(weightedPoints * 100) / 100,
      maxWeightedPoints: Math.round(weight * 1000) / 10,
      benchmarkMean: bench.mean,
      benchmarkSD: bench.sd,
      benchmarkSource: bench.source || 'Google Sheets Benchmarks',
      tScore,
      totalTimeSec: grp.totalTimeSec,
      avgTimeSec: Math.round(avgTimeSec * 10) / 10,
    });
  }

  // Normalized weighted score out of 100 (for partial-session exams, scales proportionally;
  // for full 5-subject exams activeWeightSum === 1.0 so weightedScore === weightedEarned)
  const rawPercentOverall = totalQuestions > 0 ? (totalCorrect / totalQuestions) * 100 : 0;
  const weightedScoreNormalized = activeWeightSum > 0 ? weightedEarned / activeWeightSum : 0;
  const compositeTScore =
    activeWeightSum > 0
      ? Math.round((weightedTScoreSum / activeWeightSum) * 100) / 100
      : calculateTScore(
          rawPercentOverall,
          benchmarks?.overall?.mean ?? 53.5,
          benchmarks?.overall?.sd ?? 11.8
        );

  // Step 3: Part / Sub-topic Pacing & Accuracy Analysis
  const partBreakdown = Object.values(partGroups).map((p) => {
    // Use tracked part elapsed timer (fallback to sum of question times if part timer was 0)
    const actualSec = p.actualSec > 0 ? p.actualSec : p.sumQuestionSec;
    const deltaSec = actualSec - p.quotaSec; // positive = overtime, negative = under quota
    const accuracyPercent = p.total > 0 ? Math.round((p.correct / p.total) * 1000) / 10 : 0;
    const utilizationPercent = p.quotaSec > 0 ? Math.round((actualSec / p.quotaSec) * 100) : 0;

    let pacingStatus = 'ตามแผน';
    let pacingCode = 'on_track';
    if (deltaSec > 120) {
      pacingStatus = `เกินโควตา +${formatDurationShort(deltaSec)}`;
      pacingCode = 'over_red';
    } else if (deltaSec > 0) {
      pacingStatus = `เกินโควตา +${formatDurationShort(deltaSec)}`;
      pacingCode = 'over_warn';
    } else if (utilizationPercent >= 85) {
      pacingStatus = `พอดีโควตา (เหลือ ${formatDurationShort(Math.abs(deltaSec))})`;
      pacingCode = 'tight';
    } else {
      pacingStatus = `คุมเวลาดี (เหลือ ${formatDurationShort(Math.abs(deltaSec))})`;
      pacingCode = 'on_track';
    }

    return {
      partKey: p.partKey,
      subject: p.subject,
      subjectNameTh: p.subjectNameTh,
      sub_topic: p.sub_topic,
      sub_topic_label: p.sub_topic_label,
      correct: p.correct,
      total: p.total,
      accuracyPercent,
      quotaSec: p.quotaSec,
      quotaMinutes: Math.round((p.quotaSec / 60) * 10) / 10,
      actualSec,
      actualMinutes: Math.round((actualSec / 60) * 100) / 100,
      deltaSec,
      utilizationPercent,
      pacingStatus,
      pacingCode,
    };
  });

  // Step 4: Item-by-Item Review, Wasted Time Detection & Careless Mistake Index
  const wrongIds = [];
  let wastedTimeCount = 0;
  let rushedWrongCount = 0;
  let regressionWrongCount = 0;
  let unansweredWrongCount = 0;

  const itemReviews = questions.map((q, index) => {
    const selected = answers[q.id] || null;
    const isCorrect = selected !== null && selected === q.answer;
    const isFlagged = flaggedSet.has(q.id);
    const timeSpent = Math.max(0, Math.round(questionTimes[q.id] || 0));

    const subjAvg = subjectAvgTimeMap[q.subject] || q.expected_seconds || 75;
    // Benchmark reference time for this item blends subject average and item expected time
    const referenceAvg =
      subjectGroups[q.subject]?.total >= 3
        ? subjAvg
        : Math.max(subjAvg, q.expected_seconds || DEFAULT_CONFIG.SUBJECTS[q.subject]?.defaultExpectedSec || 75);

    const wastedThreshold = Math.max(
      DEFAULT_CONFIG.ANALYTICS.WASTED_TIME_MIN_SEC,
      referenceAvg * DEFAULT_CONFIG.ANALYTICS.WASTED_TIME_RATIO
    );
    const fastThreshold = Math.max(
      DEFAULT_CONFIG.ANALYTICS.CARELESS_FAST_FLOOR_SEC,
      referenceAvg * DEFAULT_CONFIG.ANALYTICS.CARELESS_FAST_RATIO
    );

    const isWastedTime = !isCorrect && timeSpent >= wastedThreshold;
    const isRushedWrong = !isCorrect && selected !== null && timeSpent > 0 && timeSpent <= fastThreshold;
    const prevRecord = previousHistory[q.id];
    const isRegressionWrong = !isCorrect && Boolean(prevRecord && prevRecord.everCorrect);

    if (!isCorrect) {
      wrongIds.push(q.id);
      if (selected === null) unansweredWrongCount += 1;
    }
    if (isWastedTime) wastedTimeCount += 1;
    if (isRushedWrong) rushedWrongCount += 1;
    if (isRegressionWrong) regressionWrongCount += 1;

    return {
      index: index + 1,
      id: q.id,
      subject: q.subject,
      subjectNameTh: DEFAULT_CONFIG.SUBJECTS[q.subject]?.nameTh || q.subject,
      sub_topic: q.sub_topic,
      sub_topic_label: getPartLabel(q.subject, q.sub_topic, q.sub_topic_label),
      question_text: q.question_text,
      passage_group: q.passage_group || '',
      passage_text: q.passage_text || '',
      image: q.image || '',
      choices: q.choices,
      answer: q.answer,
      selected,
      isCorrect,
      isFlagged,
      timeSpent,
      subjectAvgTimeSec: Math.round(referenceAvg),
      isWastedTime,
      isRushedWrong,
      isRegressionWrong,
      explanation: q.explanation || '',
    };
  });

  // Compute Careless Mistake Index (0 - 100)
  // Combines rushed wrong answers (weight 1.0) and regression mistakes (weight 1.35)
  // normalized against total wrong answers (with mild damping for tiny samples)
  const wrongCount = wrongIds.length;
  const carelessItemsCount = itemReviews.filter((r) => r.isRushedWrong || r.isRegressionWrong).length;
  let carelessIndex = 0;
  if (wrongCount > 0) {
    const weightedCarelessSignals = rushedWrongCount * 1.0 + regressionWrongCount * 1.35;
    carelessIndex = Math.min(100, Math.round((weightedCarelessSignals / Math.max(wrongCount, 1)) * 100));
  }

  let carelessLevel = 'ต่ำ (รอบคอบดี)';
  let carelessTone = 'low';
  if (carelessIndex >= 55) {
    carelessLevel = 'สูง (เสี่ยงพลาดจากความประมาท)';
    carelessTone = 'high';
  } else if (carelessIndex >= 25) {
    carelessLevel = 'ปานกลาง (ควรตรวจทานก่อนข้ามข้อ)';
    carelessTone = 'medium';
  }

  const avgTimePerQuestion =
    totalQuestions > 0 ? Math.round((totalQuestionTimeSec / totalQuestions) * 10) / 10 : 0;

  // Unique Mistake Bank IDs for this attempt (Wrong OR Flagged)
  const mistakeBankSet = new Set([...wrongIds, ...Array.from(flaggedSet)]);

  return {
    totalQuestions,
    totalAnswered,
    totalCorrect,
    totalWrong: wrongCount,
    rawPercent: Math.round(rawPercentOverall * 100) / 100,
    weightedEarned: Math.round(weightedEarned * 100) / 100,
    activeWeightPercent: Math.round(activeWeightSum * 1000) / 10,
    weightedScore: Math.round(weightedScoreNormalized * 100) / 100,
    compositeTScore,
    totalElapsedSeconds: Math.round(totalElapsedSeconds || totalQuestionTimeSec),
    avgTimePerQuestion,
    wastedTimeCount,
    carelessAnalysis: {
      index: carelessIndex,
      level: carelessLevel,
      tone: carelessTone,
      carelessItemsCount,
      rushedWrongCount,
      regressionWrongCount,
      unansweredWrongCount,
    },
    subjectBreakdown,
    partBreakdown,
    itemReviews,
    wrongIds,
    flaggedIds: Array.from(flaggedSet),
    mistakeBankIds: Array.from(mistakeBankSet),
  };
}

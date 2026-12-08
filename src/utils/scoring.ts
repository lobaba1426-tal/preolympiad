import type {
  Attempt,
  Exam,
  ExamKey,
  IndividualMeritEntry,
  OptionKey,
  OverallMeritEntry,
} from '../types';
import { normalizeExamGroup } from './examFilter';

export interface GradeSummary {
  score: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
}

export function roundTwo(val: number): number {
  return Math.round(val * 100) / 100;
}

export function calculateAttemptGrade(params: {
  answers: Record<string, OptionKey>;
  examKey: ExamKey;
  exam: Pick<Exam, 'marksPerQuestion' | 'negativeMarking' | 'negativeMarkValue'>;
}): GradeSummary {
  const { answers, examKey, exam } = params;
  const entries = Object.entries(examKey.items);

  let score = 0;
  let totalMarks = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const [qId, keyItem] of entries) {
    const qMarks = keyItem.marks > 0 ? keyItem.marks : exam.marksPerQuestion;
    totalMarks += qMarks;
    const chosen = answers[qId];

    if (!chosen) {
      unansweredCount += 1;
    } else if (chosen === keyItem.correctAnswer) {
      correctCount += 1;
      score += qMarks;
    } else {
      wrongCount += 1;
      if (exam.negativeMarking && exam.negativeMarkValue > 0) {
        score -= exam.negativeMarkValue;
      }
    }
  }

  const roundedScore = roundTwo(score);
  const roundedTotal = roundTwo(totalMarks);
  const percentage =
    roundedTotal > 0 ? roundTwo(Math.max(-100, Math.min(100, (roundedScore / roundedTotal) * 100))) : 0;

  return {
    score: roundedScore,
    totalMarks: roundedTotal,
    percentage,
    correctCount,
    wrongCount,
    unansweredCount,
  };
}

/**
 * Competition ranking (1, 2, 2, 4) with tie-breakers:
 * 1. Higher total score
 * 2. Higher correct answers count
 * 3. Lower examination duration in seconds
 */
export function buildIndividualMeritList(
  attempts: Attempt[],
  examGroup?: string
): IndividualMeritEntry[] {
  const eligible = attempts.filter((a) => a.status === 'finalized');

  const sorted = [...eligible].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.durationSeconds - b.durationSeconds;
  });

  const ranked: IndividualMeritEntry[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const item = sorted[i];
    const prev = sorted[i - 1];
    const isTiedWithPrev =
      prev !== undefined &&
      prev.score === item.score &&
      prev.correctCount === item.correctCount &&
      prev.durationSeconds === item.durationSeconds;

    const rank = isTiedWithPrev ? ranked[i - 1].rank : i + 1;

    ranked.push({
      rank,
      attemptId: item.attemptId,
      studentId: item.studentId,
      studentName: item.studentName,
      institution: item.institution || '',
      group: normalizeExamGroup(examGroup || item.examGroup),
      score: roundTwo(item.score),
      totalMarks: roundTwo(item.totalMarks),
      percentage: roundTwo(item.percentage),
      correctCount: item.correctCount,
      wrongCount: item.wrongCount,
      durationSeconds: item.durationSeconds,
    });
  }

  return ranked;
}

/**
 * Overall merit list based on weighted average percentage across finalized attempts
 * of published/eligible exams. Unattempted exams are NOT treated as zero.
 * Students completing fewer than minExamsForOverall remain unranked (rank: null).
 */
export function buildOverallMeritList(params: {
  attempts: Attempt[];
  exams: Exam[];
  minExamsForOverall: number;
  groupFilter?: string;
}): OverallMeritEntry[] {
  const { attempts, exams, minExamsForOverall, groupFilter } = params;
  const threshold = Math.max(1, minExamsForOverall);
  const targetGroup = (groupFilter || '').trim();
  const normalizedFilter =
    targetGroup && targetGroup !== 'ALL' ? normalizeExamGroup(targetGroup) : '';
  const examMap = new Map<string, Exam>();
  for (const exam of exams) {
    if (exam.status !== 'published' && exam.status !== 'archived') continue;
    if (normalizedFilter && normalizeExamGroup(exam.group) !== normalizedFilter) {
      continue;
    }
    examMap.set(exam.examId, exam);
  }

  const byStudent = new Map<
    string,
    {
      studentId: string;
      studentName: string;
      institution: string;
      group: string;
      weightedSum: number;
      weightTotal: number;
      examsCompleted: number;
      totalDurationSeconds: number;
      examBreakdown: OverallMeritEntry['examBreakdown'];
    }
  >();

  for (const attempt of attempts) {
    if (attempt.status !== 'finalized') continue;
    const exam = examMap.get(attempt.examId);
    if (!exam) continue;
    const weight = exam.weight > 0 ? exam.weight : 1;

    const existing = byStudent.get(attempt.studentId);
    const breakdownItem = {
      examId: exam.examId,
      examTitle: exam.title,
      percentage: roundTwo(attempt.percentage),
      weight,
    };

    if (!existing) {
      byStudent.set(attempt.studentId, {
        studentId: attempt.studentId,
        studentName: attempt.studentName,
        institution: attempt.institution || '',
        group: normalizeExamGroup(exam.group),
        weightedSum: attempt.percentage * weight,
        weightTotal: weight,
        examsCompleted: 1,
        totalDurationSeconds: attempt.durationSeconds,
        examBreakdown: [breakdownItem],
      });
    } else {
      existing.weightedSum += attempt.percentage * weight;
      existing.weightTotal += weight;
      existing.examsCompleted += 1;
      existing.totalDurationSeconds += attempt.durationSeconds;
      if (!existing.institution && attempt.institution) {
        existing.institution = attempt.institution;
      }
      existing.examBreakdown.push(breakdownItem);
    }
  }

  const allEntries: OverallMeritEntry[] = [];
  for (const s of byStudent.values()) {
    const overallScore = s.weightTotal > 0 ? roundTwo(s.weightedSum / s.weightTotal) : 0;
    allEntries.push({
      rank: null,
      eligible: s.examsCompleted >= threshold,
      studentId: s.studentId,
      studentName: s.studentName,
      institution: s.institution,
      group: normalizedFilter || s.group,
      examsCompleted: s.examsCompleted,
      overallScore,
      totalDurationSeconds: s.totalDurationSeconds,
      examBreakdown: s.examBreakdown,
    });
  }

  const rankedEligible = allEntries
    .filter((e) => e.eligible)
    .sort((a, b) => {
      if (b.overallScore !== a.overallScore) return b.overallScore - a.overallScore;
      if (b.examsCompleted !== a.examsCompleted) return b.examsCompleted - a.examsCompleted;
      return a.totalDurationSeconds - b.totalDurationSeconds;
    });

  for (let i = 0; i < rankedEligible.length; i += 1) {
    const current = rankedEligible[i];
    const prev = rankedEligible[i - 1];
    const isTied =
      prev !== undefined &&
      prev.overallScore === current.overallScore &&
      prev.examsCompleted === current.examsCompleted &&
      prev.totalDurationSeconds === current.totalDurationSeconds;

    current.rank = isTied ? prev.rank : i + 1;
  }

  const unranked = allEntries
    .filter((e) => !e.eligible)
    .sort((a, b) => {
      if (b.examsCompleted !== a.examsCompleted) return b.examsCompleted - a.examsCompleted;
      return b.overallScore - a.overallScore;
    });

  return [...rankedEligible, ...unranked];
}

export function seededShuffle<T>(items: T[], seedString: string): T[] {
  const copy = [...items];
  let seed = 0;
  for (let i = 0; i < seedString.length; i += 1) {
    seed = (seed * 31 + seedString.charCodeAt(i)) >>> 0;
  }
  for (let i = copy.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function formatDurationBengali(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} সেকেন্ড`;
  return `${mins} মি. ${secs} সে.`;
}

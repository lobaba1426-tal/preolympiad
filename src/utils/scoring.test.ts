import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIndividualMeritList,
  buildOverallMeritList,
  calculateAttemptGrade,
  seededShuffle,
} from './scoring';
import { parseQuestionRows } from './excelImport';
import { deriveStudentCredential } from './authCredential';
import {
  computeCountdown,
  dhakaDatetimeLocalToIso,
  isoToDhakaDatetimeLocal,
} from './countdown';
import {
  ALL_GROUPS_FILTER,
  extractQuizGroups,
  filterExamsByGroup,
  groupExamsByGroup,
} from './examFilter';
import type { Attempt, Exam, ExamKey } from '../types';

test('calculateAttemptGrade handles correct, wrong with negative marking, and unanswered', () => {
  const examKey: ExamKey = {
    examId: 'exam1',
    items: {
      q1: { correctAnswer: 'A', marks: 2 },
      q2: { correctAnswer: 'B', marks: 2 },
      q3: { correctAnswer: 'C', marks: 2 },
      q4: { correctAnswer: 'D', marks: 2 },
    },
  };

  const result = calculateAttemptGrade({
    answers: { q1: 'A', q2: 'A', q3: 'C' },
    examKey,
    exam: { marksPerQuestion: 2, negativeMarking: true, negativeMarkValue: 0.5 },
  });

  assert.equal(result.correctCount, 2);
  assert.equal(result.wrongCount, 1);
  assert.equal(result.unansweredCount, 1);
  assert.equal(result.score, 3.5);
  assert.equal(result.totalMarks, 8);
  assert.equal(result.percentage, 43.75);
});

test('buildIndividualMeritList applies tie-breakers and competition ranking 1, 2, 2, 4', () => {
  const base: Omit<Attempt, 'attemptId' | 'studentId' | 'studentName' | 'score' | 'correctCount' | 'durationSeconds'> = {
    examId: 'exam1',
    examTitle: 'Test Exam',
    institution: 'Madrasa A',
    answers: {},
    totalMarks: 20,
    percentage: 80,
    wrongCount: 2,
    unansweredCount: 0,
    status: 'finalized',
  };

  const list = buildIndividualMeritList([
    { ...base, attemptId: 's1_exam1', studentId: 's1', studentName: 'Tariq', score: 18, correctCount: 18, durationSeconds: 300 },
    { ...base, attemptId: 's2_exam1', studentId: 's2', studentName: 'Zayd', score: 16, correctCount: 16, durationSeconds: 250 },
    { ...base, attemptId: 's3_exam1', studentId: 's3', studentName: 'Bilal', score: 16, correctCount: 16, durationSeconds: 250 },
    { ...base, attemptId: 's4_exam1', studentId: 's4', studentName: 'Saad', score: 16, correctCount: 16, durationSeconds: 400 },
    { ...base, attemptId: 's5_exam1', studentId: 's5', studentName: 'Draft', score: 20, correctCount: 20, durationSeconds: 100, status: 'in_progress' },
  ]);

  assert.equal(list.length, 4);
  assert.deepEqual(
    list.map((r) => ({ name: r.studentName, rank: r.rank })),
    [
      { name: 'Tariq', rank: 1 },
      { name: 'Zayd', rank: 2 },
      { name: 'Bilal', rank: 2 },
      { name: 'Saad', rank: 4 },
    ]
  );
});

test('buildOverallMeritList computes weighted average and keeps below-threshold students unranked', () => {
  const exams: Exam[] = [
    {
      examId: 'e1',
      title: 'Exam 1',
      group: 'Open',
      duration: 20,
      totalQuestions: 10,
      totalMarks: 10,
      marksPerQuestion: 1,
      negativeMarking: false,
      negativeMarkValue: 0,
      shuffleQuestions: false,
      shuffleOptions: false,
      startAt: '',
      endAt: '',
      status: 'published',
      weight: 1,
      createdBy: 'admin',
    },
    {
      examId: 'e2',
      title: 'Exam 2',
      group: 'Open',
      duration: 30,
      totalQuestions: 20,
      totalMarks: 40,
      marksPerQuestion: 2,
      negativeMarking: false,
      negativeMarkValue: 0,
      shuffleQuestions: false,
      shuffleOptions: false,
      startAt: '',
      endAt: '',
      status: 'published',
      weight: 2,
      createdBy: 'admin',
    },
  ];

  const attempts: Attempt[] = [
    {
      attemptId: 's1_e1', examId: 'e1', examTitle: 'Exam 1', studentId: 's1', studentName: 'Amina',
      answers: {}, score: 8, totalMarks: 10, percentage: 80, correctCount: 8, wrongCount: 2, unansweredCount: 0,
      durationSeconds: 200, status: 'finalized',
    },
    {
      attemptId: 's1_e2', examId: 'e2', examTitle: 'Exam 2', studentId: 's1', studentName: 'Amina',
      answers: {}, score: 38, totalMarks: 40, percentage: 95, correctCount: 19, wrongCount: 1, unansweredCount: 0,
      durationSeconds: 300, status: 'finalized',
    },
    {
      attemptId: 's2_e1', examId: 'e1', examTitle: 'Exam 1', studentId: 's2', studentName: 'Khadija',
      answers: {}, score: 10, totalMarks: 10, percentage: 100, correctCount: 10, wrongCount: 0, unansweredCount: 0,
      durationSeconds: 180, status: 'finalized',
    },
  ];

  const overall = buildOverallMeritList({ attempts, exams, minExamsForOverall: 2 });
  assert.equal(overall.length, 2);
  assert.equal(overall[0].studentId, 's1');
  assert.equal(overall[0].rank, 1);
  assert.equal(overall[0].eligible, true);
  assert.equal(overall[0].overallScore, 90); // (80*1 + 95*2) / 3 = 90
  assert.equal(overall[1].studentId, 's2');
  assert.equal(overall[1].eligible, false);
  assert.equal(overall[1].rank, null);
});

test('parseQuestionRows validates Bengali/Arabic fields, detects duplicates, and reports exact row numbers', () => {
  const res = parseQuestionRows(
    [
      {
        question: 'সহীহ বুখারীর সংকলক কে?',
        question_ar: 'صحيح البخاري',
        option_a: 'ইমাম বুখারী (রহ.)',
        option_b: 'ইমাম মুসলিম (রহ.)',
        option_c: 'ইমাম তিরমিযী (রহ.)',
        option_d: 'ইমাম নাসাঈ (রহ.)',
        correct_answer: 'a',
        marks: '2',
      },
      {
        question: 'সহীহ বুখারীর সংকলক কে?',
        option_a: 'ক',
        option_b: 'খ',
        option_c: 'গ',
        option_d: 'ঘ',
        correct_answer: 'A',
      },
      {
        question: '',
        option_a: 'ক',
        option_b: '',
        option_c: 'গ',
        option_d: 'ঘ',
        correct_answer: 'Z',
      },
    ],
    1
  );

  assert.equal(res.validQuestions.length, 1);
  assert.equal(res.validQuestions[0].correctAnswer, 'A');
  assert.equal(res.validQuestions[0].marks, 2);
  assert.equal(res.errors.length, 2);
  assert.equal(res.errors[0].rowNumber, 3);
  assert.equal(res.errors[1].rowNumber, 4);
  assert.deepEqual(res.duplicateRows, [3]);
});

test('computeCountdown handles future and past dates properly', () => {
  const future = computeCountdown('2027-01-10T12:00:00Z', Date.parse('2027-01-09T10:30:15Z'));
  assert.equal(future.isExpired, false);
  assert.equal(future.days, 1);
  assert.equal(future.hours, 1);
  assert.equal(future.minutes, 29);
  assert.equal(future.seconds, 45);

  const past = computeCountdown('2025-01-01T00:00:00Z', Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(past.isExpired, true);
  assert.equal(past.days, 0);
});

test('seededShuffle is deterministic for the same seed', () => {
  const a = seededShuffle([1, 2, 3, 4, 5], 'uid1_exam1');
  const b = seededShuffle([1, 2, 3, 4, 5], 'uid1_exam1');
  assert.deepEqual(a, b);
});

test('Dhaka datetime-local helpers preserve Bangladesh time (UTC+6)', () => {
  assert.equal(isoToDhakaDatetimeLocal('2027-01-02T10:00:00+06:00'), '2027-01-02T10:00');
  assert.equal(isoToDhakaDatetimeLocal('2027-01-02T04:00:00.000Z'), '2027-01-02T10:00');
  assert.equal(dhakaDatetimeLocalToIso('2027-01-02T10:00'), '2027-01-02T10:00:00+06:00');
});

test('extractQuizGroups and filterExamsByGroup group and filter published quizzes accurately', () => {
  const mkExam = (examId: string, group: string): Exam => ({
    examId,
    title: examId,
    group,
    duration: 15,
    totalQuestions: 5,
    totalMarks: 5,
    marksPerQuestion: 1,
    negativeMarking: false,
    negativeMarkValue: 0,
    shuffleQuestions: false,
    shuffleOptions: false,
    startAt: '',
    endAt: '',
    status: 'published',
    weight: 1,
    createdBy: 'admin',
  });

  const sample = [
    mkExam('e1', 'খ গ্রুপ (কলেজ-বিশ্ববিদ্যালয়)'),
    mkExam('e2', 'গ্রুপ-ক (মাদরাসা)'),
    mkExam('e3', 'সবার জন্য উন্মুক্ত'),
    mkExam('e4', 'গ্রুপ-খ (মাদরাসা)'),
  ];

  const groups = extractQuizGroups(sample);
  assert.deepEqual(
    groups.map((g) => ({ group: g.group, count: g.count })),
    [
      { group: 'গ্রুপ-ক (মাদরাসা)', count: 2 },
      { group: 'গ্রুপ-খ (মাদরাসা)', count: 2 },
    ]
  );

  assert.equal(filterExamsByGroup(sample, ALL_GROUPS_FILTER).length, 4);
  assert.deepEqual(
    filterExamsByGroup(sample, 'গ্রুপ-ক (মাদরাসা)').map((e) => e.examId),
    ['e2', 'e3']
  );
  assert.deepEqual(
    groupExamsByGroup(sample).map((s) => ({
      group: s.group,
      ids: s.exams.map((e) => e.examId),
    })),
    [
      { group: 'গ্রুপ-ক (মাদরাসা)', ids: ['e2', 'e3'] },
      { group: 'গ্রুপ-খ (মাদরাসা)', ids: ['e1', 'e4'] },
    ]
  );

  // Even if Group B has 0 exams, extractQuizGroups still returns only the 2 canonical groups
  assert.deepEqual(
    extractQuizGroups([mkExam('onlyA', 'গ্রুপ-ক (মাদরাসা)')]).map((g) => ({
      group: g.group,
      count: g.count,
    })),
    [
      { group: 'গ্রুপ-ক (মাদরাসা)', count: 1 },
      { group: 'গ্রুপ-খ (মাদরাসা)', count: 0 },
    ]
  );

  // Group-isolated merit lists never mix Group A and Group B attempts
  const attempts: Attempt[] = [
    {
      attemptId: 's1_e4', examId: 'e4', examTitle: 'e4', examGroup: 'গ্রুপ-খ (মাদরাসা)',
      studentId: 's1', studentName: 'Tariq', answers: {}, score: 5, totalMarks: 5, percentage: 100,
      correctCount: 5, wrongCount: 0, unansweredCount: 0, durationSeconds: 120, status: 'finalized',
    },
    {
      attemptId: 's2_e2', examId: 'e2', examTitle: 'e2', examGroup: 'গ্রুপ-ক (মাদরাসা)',
      studentId: 's2', studentName: 'Zayd', answers: {}, score: 4, totalMarks: 5, percentage: 80,
      correctCount: 4, wrongCount: 1, unansweredCount: 0, durationSeconds: 100, status: 'finalized',
    },
  ];
  const groupAMerit = buildOverallMeritList({
    attempts,
    exams: sample,
    minExamsForOverall: 1,
    groupFilter: 'গ্রুপ-ক (মাদরাসা)',
  });
  const groupBMerit = buildOverallMeritList({
    attempts,
    exams: sample,
    minExamsForOverall: 1,
    groupFilter: 'গ্রুপ-খ (মাদরাসা)',
  });
  assert.deepEqual(groupAMerit.map((r) => ({ id: r.studentId, rank: r.rank })), [
    { id: 's2', rank: 1 },
  ]);
  assert.deepEqual(groupBMerit.map((r) => ({ id: r.studentId, rank: r.rank })), [
    { id: 's1', rank: 1 },
  ]);
});

test('deriveStudentCredential generates deterministic strong credentials across case/whitespace', async () => {
  const c1 = await deriveStudentCredential('  Student@Example.COM ', 'project-123');
  const c2 = await deriveStudentCredential('student@example.com', 'project-123');
  const c3 = await deriveStudentCredential('other@example.com', 'project-123');
  assert.equal(c1, c2);
  assert.notEqual(c1, c3);
  assert.ok(c1.length >= 24);
});




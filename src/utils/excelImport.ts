import * as XLSX from 'xlsx';
import type { OptionKey } from '../types';
import { SCHEMA_LIMITS } from '../types';

export interface ParsedExcelQuestion {
  rowNumber: number;
  question: string;
  questionBn: string;
  questionAr: string;
  options: Record<OptionKey, string>;
  correctAnswer: OptionKey;
  explanation: string;
  reference: string;
  marks: number;
}

export interface ExcelRowError {
  rowNumber: number;
  messages: string[];
}

export interface ExcelParseResult {
  totalRows: number;
  validQuestions: ParsedExcelQuestion[];
  errors: ExcelRowError[];
  duplicateRows: number[];
}

function normalizeHeader(key: string): string {
  return key.trim().toLowerCase().replace(/\s+/g, '_');
}

function strCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

export function parseQuestionRows(
  rawRows: Record<string, unknown>[],
  defaultMarks: number,
  existingQuestionTexts: string[] = []
): ExcelParseResult {
  const validQuestions: ParsedExcelQuestion[] = [];
  const errors: ExcelRowError[] = [];
  const duplicateRows: number[] = [];

  const seenNormalized = new Set(
    existingQuestionTexts.map((t) => t.trim().toLowerCase()).filter(Boolean)
  );

  rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // Excel row 1 is header
    const row: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      row[normalizeHeader(k)] = v;
    }

    const questionMain = strCell(row.question);
    const questionBn = strCell(row.question_bn);
    const questionAr = strCell(row.question_ar);
    const primaryQuestion = questionMain || questionBn;

    const optA = strCell(row.option_a);
    const optB = strCell(row.option_b);
    const optC = strCell(row.option_c);
    const optD = strCell(row.option_d);

    const rawAnswer = strCell(row.correct_answer).toUpperCase();
    const explanation = strCell(row.explanation);
    const reference = strCell(row.reference);

    const rawMarks = row.marks;
    let marks = defaultMarks;
    const rowErrors: string[] = [];

    if (!primaryQuestion) {
      rowErrors.push('প্রশ্ন (question বা question_bn) খালি রয়েছে');
    } else if (primaryQuestion.length > SCHEMA_LIMITS.QUESTION_TEXT_MAX) {
      rowErrors.push(`প্রশ্নের দৈর্ঘ্য ${SCHEMA_LIMITS.QUESTION_TEXT_MAX} অক্ষরের বেশি`);
    }

    if (!optA || !optB || !optC || !optD) {
      rowErrors.push('চারটি অপশন (option_a, option_b, option_c, option_d) আবশ্যক');
    }

    if (
      optA.length > SCHEMA_LIMITS.OPTION_TEXT_MAX ||
      optB.length > SCHEMA_LIMITS.OPTION_TEXT_MAX ||
      optC.length > SCHEMA_LIMITS.OPTION_TEXT_MAX ||
      optD.length > SCHEMA_LIMITS.OPTION_TEXT_MAX
    ) {
      rowErrors.push(`অপশনের দৈর্ঘ্য ${SCHEMA_LIMITS.OPTION_TEXT_MAX} অক্ষরের বেশি`);
    }

    if (!['A', 'B', 'C', 'D'].includes(rawAnswer)) {
      rowErrors.push('correct_answer অবশ্যই A, B, C অথবা D হতে হবে');
    }

    if (rawMarks !== undefined && rawMarks !== null && String(rawMarks).trim() !== '') {
      const parsed = Number(rawMarks);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
        rowErrors.push('marks অবশ্যই ১ থেকে ১০০-এর মধ্যে বৈধ সংখ্যা হতে হবে');
      } else {
        marks = parsed;
      }
    }

    const dedupKey = primaryQuestion.toLowerCase();
    if (primaryQuestion && seenNormalized.has(dedupKey)) {
      duplicateRows.push(rowNumber);
      rowErrors.push('ডুপ্লিকেট প্রশ্ন শনাক্ত হয়েছে');
    }

    if (rowErrors.length > 0) {
      errors.push({ rowNumber, messages: rowErrors });
      return;
    }

    seenNormalized.add(dedupKey);

    validQuestions.push({
      rowNumber,
      question: primaryQuestion,
      questionBn: questionBn || primaryQuestion,
      questionAr,
      options: {
        A: optA,
        B: optB,
        C: optC,
        D: optD,
      },
      correctAnswer: rawAnswer as OptionKey,
      explanation,
      reference,
      marks,
    });
  });

  return {
    totalRows: rawRows.length,
    validQuestions,
    errors,
    duplicateRows,
  };
}

export async function parseExcelQuestionFile(
  file: File,
  defaultMarks: number,
  existingQuestionTexts: string[] = []
): Promise<ExcelParseResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 });
  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    return {
      totalRows: 0,
      validQuestions: [],
      errors: [{ rowNumber: 1, messages: ['এক্সেল ফাইলে কোনো শিট পাওয়া যায়নি'] }],
      duplicateRows: [],
    };
  }
  const worksheet = workbook.Sheets[firstSheet];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
  });
  return parseQuestionRows(rows, defaultMarks, existingQuestionTexts);
}

export function downloadSampleExcelTemplate(): void {
  const sampleRows = [
    {
      question: 'সমস্ত আমল কিসের ওপর নির্ভরশীল?',
      question_bn: 'সমস্ত আমল কিসের ওপর নির্ভরশীল?',
      question_ar: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ',
      option_a: 'নিয়তের ওপর',
      option_b: 'সম্পদের ওপর',
      option_c: 'সময়ের ওপর',
      option_d: 'বংশের ওপর',
      correct_answer: 'A',
      explanation: 'রাসূলুল্লাহ (সা.) বলেছেন, সকল কাজ নিয়তের ওপর নির্ভরশীল।',
      reference: 'সহীহ বুখারী, হাদিস ১',
      marks: 1,
    },
    {
      question: 'কোন কিতাবকে কুরআনের পর সবচেয়ে বিশুদ্ধ গ্রন্থ বলা হয়?',
      question_bn: 'কোন কিতাবকে কুরআনের পর সবচেয়ে বিশুদ্ধ গ্রন্থ বলা হয়?',
      question_ar: '',
      option_a: 'সুনানে আবু দাউদ',
      option_b: 'সহীহ বুখারী',
      option_c: 'মুসনাদে আহমাদ',
      option_d: 'জামে তিরমিযী',
      correct_answer: 'B',
      explanation: 'ইমাম বুখারী (রহ.) সংকলিত সহীহ বুখারী।',
      reference: 'উসূলুল হাদিস',
      marks: 1,
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Questions');
  XLSX.writeFile(workbook, 'hadith_olympiad_questions_template.xlsx');
}

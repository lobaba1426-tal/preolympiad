export type UserRole = 'student' | 'admin';

export type ExamStatus = 'draft' | 'published' | 'archived';

export type OptionKey = 'A' | 'B' | 'C' | 'D';

export type AttemptStatus = 'in_progress' | 'submitted' | 'finalized';

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  NAME_MAX: 120,
  EMAIL_MAX: 200,
  INSTITUTION_MAX: 160,
  TITLE_MAX: 180,
  DESCRIPTION_MAX: 2000,
  GROUP_MAX: 80,
  QUESTION_TEXT_MAX: 2000,
  OPTION_TEXT_MAX: 600,
  ABOUT_TEXT_MAX: 3000,
} as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'lobaba1426@gmail.com';

export const GROUP_A = 'গ্রুপ-ক (মাদরাসা)' as const;
export const GROUP_B = 'গ্রুপ-খ (মাদরাসা)' as const;

export const OLYMPIAD_GROUPS = [GROUP_A, GROUP_B] as const;

export type OlympiadGroup = (typeof OLYMPIAD_GROUPS)[number];

export const OLYMPIAD_GROUP_INFO: Record<
  OlympiadGroup,
  { label: OlympiadGroup; eligibility: string }
> = {
  [GROUP_A]: {
    label: GROUP_A,
    eligibility: 'দাখিল/শরহে বেকায়া (আলিয়া ও কওমি) সমপর্যায় পর্যন্ত',
  },
  [GROUP_B]: {
    label: GROUP_B,
    eligibility: 'আলিম/হেদায়া (আলিয়া ও কওমি) থেকে কামিল/দাওরা ও তাখাসসুস সমপর্যায় পর্যন্ত',
  },
};

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  institution?: string;
  group?: string;
  role: UserRole;
  createdAt?: unknown;
}

export interface StudentPublicProfile {
  uid: string;
  name: string;
  institution?: string;
  group?: string;
  createdAt?: unknown;
}

export interface Exam {
  examId: string;
  title: string;
  description?: string;
  group: string;
  duration: number; // minutes
  totalQuestions: number;
  totalMarks: number;
  marksPerQuestion: number;
  negativeMarking: boolean;
  negativeMarkValue: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  startAt: string;
  endAt: string;
  status: ExamStatus;
  weight: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Question {
  questionId: string;
  examId: string;
  order: number;
  question: string;
  questionBn?: string;
  questionAr?: string;
  options: Record<OptionKey, string>;
  marks: number;
}

export interface QuestionAnswerKeyItem {
  correctAnswer: OptionKey;
  explanation?: string;
  reference?: string;
  marks: number;
}

export interface ExamKey {
  examId: string;
  items: Record<string, QuestionAnswerKeyItem>;
  updatedAt?: unknown;
}

export interface Attempt {
  attemptId: string;
  examId: string;
  examTitle: string;
  examGroup?: string;
  studentId: string;
  studentName: string;
  institution?: string;
  answers: Record<string, OptionKey>;
  score: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  startedAt?: unknown;
  submittedAt?: unknown;
  durationSeconds: number;
  status: AttemptStatus;
}

export interface PlatformSettings {
  countdownTitle: string;
  countdownDate: string; // ISO string
  minExamsForOverall: number;
  aboutText?: string;
  updatedAt?: unknown;
}

export interface IndividualMeritEntry {
  rank: number;
  attemptId: string;
  studentId: string;
  studentName: string;
  institution: string;
  group?: string;
  score: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  durationSeconds: number;
}

export interface OverallMeritEntry {
  rank: number | null; // null if below minimum exam participation threshold
  eligible: boolean;
  studentId: string;
  studentName: string;
  institution: string;
  group?: string;
  examsCompleted: number;
  overallScore: number; // weighted average percentage (0..100)
  totalDurationSeconds: number;
  examBreakdown: Array<{
    examId: string;
    examTitle: string;
    percentage: number;
    weight: number;
  }>;
}

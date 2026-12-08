import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Attempt,
  Exam,
  ExamKey,
  OptionKey,
  PlatformSettings,
  Question,
  QuestionAnswerKeyItem,
  StudentPublicProfile,
  UserProfile,
} from '../types';
import { BOOTSTRAPPED_ADMIN_EMAIL, GROUP_A, GROUP_B, SCHEMA_LIMITS } from '../types';
import { normalizeExamGroup } from '../utils/examFilter';
import { calculateAttemptGrade } from '../utils/scoring';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  countdownTitle: 'হাসানাহ হাদিস অলিম্পিয়াড ২০২৭ — জাতীয় অনলাইন বাছাই পর্ব',
  countdownDate: '2027-01-02T10:00:00+06:00',
  minExamsForOverall: 1,
  aboutText:
    'হাসানাহ হাদিস অলিম্পিয়াড ২০২৭-এর শিক্ষার্থীদের জন্য নির্মিত এটি একটি স্বাধীন ও অলাভজনক অনলাইন প্রস্তুতি প্ল্যাটফর্ম। নিয়মিত এমসিকিউ অনুশীলন, সহীহ হাদিসের রেফারেন্স পর্যালোচনা এবং স্বচ্ছ মেরিট র‍্যাঙ্কিংয়ের মাধ্যমে শিক্ষার্থীরা নিজেদের প্রস্তুতি যাচাই করতে পারেন। (অফিসিয়াল ওয়েবসাইট: hasanaholympiad.com)',
};

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, SCHEMA_LIMITS.ID_MAX);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

const inFlightUserEnsure = new Map<
  string,
  Promise<{ profile: UserProfile; isAdmin: boolean }>
>();

export function ensureUserRecords(
  fbUser: FirebaseUser,
  extra?: { name?: string; institution?: string; group?: string }
): Promise<{ profile: UserProfile; isAdmin: boolean }> {
  const existingPromise = inFlightUserEnsure.get(fbUser.uid);
  if (existingPromise) return existingPromise;

  const task = ensureUserRecordsInternal(fbUser, extra).finally(() => {
    inFlightUserEnsure.delete(fbUser.uid);
  });
  inFlightUserEnsure.set(fbUser.uid, task);
  return task;
}

function readPendingRegistrationMeta(email: string): { institution?: string; group?: string } {
  try {
    if (typeof window === 'undefined' || !email) return {};
    const raw = window.localStorage.getItem(`hho_reg_meta_${email.trim().toLowerCase()}`);
    if (!raw) return {};
    return JSON.parse(raw) as { institution?: string; group?: string };
  } catch {
    return {};
  }
}

function clearPendingRegistrationMeta(email: string): void {
  try {
    if (typeof window === 'undefined' || !email) return;
    window.localStorage.removeItem(`hho_reg_meta_${email.trim().toLowerCase()}`);
  } catch {
    // ignore storage errors
  }
}

async function ensureUserRecordsInternal(
  fbUser: FirebaseUser,
  extra?: { name?: string; institution?: string; group?: string }
): Promise<{ profile: UserProfile; isAdmin: boolean }> {
  const userPath = `users/${fbUser.uid}`;
  const isBootstrappedAdmin =
    fbUser.emailVerified &&
    (fbUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;

  let existingProfile: UserProfile | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', fbUser.uid));
    if (snap.exists()) {
      existingProfile = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let isAdmin = isBootstrappedAdmin;
  let adminDocExists = false;
  if (fbUser.emailVerified) {
    try {
      const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
      adminDocExists = adminSnap.exists();
      if (adminDocExists) isAdmin = true;
    } catch {
      adminDocExists = false;
    }
  }

  const pendingMeta = fbUser.email ? readPendingRegistrationMeta(fbUser.email) : {};

  const displayName = (
    extra?.name ||
    existingProfile?.name ||
    fbUser.displayName ||
    fbUser.email?.split('@')[0] ||
    'শিক্ষার্থী'
  )
    .trim()
    .slice(0, SCHEMA_LIMITS.NAME_MAX);
  const email = (existingProfile?.email || fbUser.email || '')
    .trim()
    .slice(0, SCHEMA_LIMITS.EMAIL_MAX);
  const institution = (
    extra?.institution ??
    existingProfile?.institution ??
    pendingMeta.institution ??
    ''
  )
    .trim()
    .slice(0, SCHEMA_LIMITS.INSTITUTION_MAX);
  const group = (
    extra?.group ??
    existingProfile?.group ??
    pendingMeta.group ??
    ''
  )
    .trim()
    .slice(0, SCHEMA_LIMITS.GROUP_MAX);

  if (!fbUser.emailVerified) {
    return {
      profile: existingProfile || {
        uid: fbUser.uid,
        name: displayName,
        email,
        institution,
        group,
        role: 'student',
      },
      isAdmin: false,
    };
  }

  if (!existingProfile) {
    const newProfile: UserProfile = {
      uid: fbUser.uid,
      name: displayName,
      email,
      institution,
      ...(group ? { group } : {}),
      role: isBootstrappedAdmin ? 'admin' : 'student',
      createdAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'users', fbUser.uid), newProfile);
      existingProfile = newProfile;
      if (fbUser.email) clearPendingRegistrationMeta(fbUser.email);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  // Ensure public non-PII profile exists without overwriting createdAt
  try {
    const pubSnap = await getDoc(doc(db, 'student_profiles', fbUser.uid));
    if (!pubSnap.exists()) {
      const publicProfile: StudentPublicProfile = {
        uid: fbUser.uid,
        name: displayName,
        institution,
        ...(group ? { group } : {}),
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'student_profiles', fbUser.uid), publicProfile);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `student_profiles/${fbUser.uid}`);
  }

  // Ensure bootstrapped admin record exists without overwriting createdAt
  if (isBootstrappedAdmin && !adminDocExists) {
    try {
      await setDoc(doc(db, 'admins', fbUser.uid), {
        uid: fbUser.uid,
        email,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${fbUser.uid}`);
    }
  }

  return {
    profile: {
      ...existingProfile,
      role: isAdmin ? 'admin' : existingProfile.role,
    },
    isAdmin,
  };
}

export async function updateOwnStudentProfile(
  uid: string,
  name: string,
  institution: string,
  group?: string
): Promise<void> {
  const cleanName = name.trim().slice(0, SCHEMA_LIMITS.NAME_MAX);
  const cleanInst = institution.trim().slice(0, SCHEMA_LIMITS.INSTITUTION_MAX);
  const cleanGroup = (group || '').trim().slice(0, SCHEMA_LIMITS.GROUP_MAX);
  if (!cleanName) throw new Error('নাম খালি রাখা যাবে না।');

  const updates: Record<string, string> = {
    name: cleanName,
    institution: cleanInst,
  };
  if (cleanGroup) {
    updates.group = cleanGroup;
  }

  try {
    await updateDoc(doc(db, 'users', uid), updates);
    await updateDoc(doc(db, 'student_profiles', uid), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (snap.exists()) {
      const data = snap.data() as PlatformSettings;
      return {
        ...DEFAULT_PLATFORM_SETTINGS,
        ...data,
      };
    }
    return DEFAULT_PLATFORM_SETTINGS;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/platform');
  }
}

export async function savePlatformSettingsAdmin(settings: Omit<PlatformSettings, 'updatedAt'>): Promise<void> {
  const payload = {
    countdownTitle: settings.countdownTitle.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX),
    countdownDate: settings.countdownDate.trim().slice(0, 40),
    minExamsForOverall: Math.max(1, Math.min(50, Number(settings.minExamsForOverall) || 1)),
    aboutText: (settings.aboutText || '').trim().slice(0, SCHEMA_LIMITS.ABOUT_TEXT_MAX),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'settings', 'platform'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/platform');
  }
}

export async function fetchPublishedExams(): Promise<Exam[]> {
  try {
    const q = query(
      collection(db, 'exams'),
      where('status', '==', 'published'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Exam);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'exams');
  }
}

export async function fetchAllExamsAdmin(): Promise<Exam[]> {
  try {
    const q = query(collection(db, 'exams'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Exam);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'exams');
  }
}

export async function fetchQuestionsForExam(examId: string): Promise<Question[]> {
  try {
    const q = query(collection(db, 'exams', examId, 'questions'), limit(300));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Question);
    return list.sort((a, b) => a.order - b.order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `exams/${examId}/questions`);
  }
}

export async function fetchExamKey(examId: string): Promise<ExamKey | null> {
  try {
    const snap = await getDoc(doc(db, 'exam_keys', examId));
    return snap.exists() ? (snap.data() as ExamKey) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `exam_keys/${examId}`);
  }
}

export async function fetchFinalizedAttempts(examId?: string): Promise<Attempt[]> {
  try {
    const q = examId
      ? query(
          collection(db, 'attempts'),
          where('examId', '==', examId),
          where('status', '==', 'finalized'),
          limit(500)
        )
      : query(
          collection(db, 'attempts'),
          where('status', '==', 'finalized'),
          limit(500)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Attempt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attempts');
  }
}

export async function fetchStudentAttempts(studentId: string): Promise<Attempt[]> {
  try {
    const q = query(
      collection(db, 'attempts'),
      where('studentId', '==', studentId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Attempt);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attempts');
  }
}

export async function fetchHomepageStats(finalizedAttempts: Attempt[], publishedExamsCount: number) {
  let registeredStudents = 0;
  try {
    const countSnap = await getCountFromServer(
      query(collection(db, 'student_profiles'), where('uid', '>', ''))
    );
    registeredStudents = countSnap.data().count;
  } catch {
    registeredStudents = 0;
  }

  const uniqueParticipants = new Set(finalizedAttempts.map((a) => a.studentId)).size;

  return {
    registeredStudents,
    publishedQuizzes: publishedExamsCount,
    completedExams: finalizedAttempts.length,
    participatingStudents: uniqueParticipants,
  };
}

export async function startOrResumeAttempt(params: {
  exam: Exam;
  user: UserProfile;
}): Promise<Attempt> {
  const { exam, user } = params;
  const attemptId = `${user.uid}_${exam.examId}`;
  const ref = doc(db, 'attempts', attemptId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return existing.data() as Attempt;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `attempts/${attemptId}`);
  }

  const newAttempt: Attempt = {
    attemptId,
    examId: exam.examId,
    examTitle: exam.title.slice(0, SCHEMA_LIMITS.TITLE_MAX),
    examGroup: normalizeExamGroup(exam.group).slice(0, SCHEMA_LIMITS.GROUP_MAX),
    studentId: user.uid,
    studentName: user.name.slice(0, SCHEMA_LIMITS.NAME_MAX),
    institution: (user.institution || '').slice(0, SCHEMA_LIMITS.INSTITUTION_MAX),
    answers: {},
    score: 0,
    totalMarks: exam.totalMarks,
    percentage: 0,
    correctCount: 0,
    wrongCount: 0,
    unansweredCount: 0,
    startedAt: serverTimestamp(),
    durationSeconds: 0,
    status: 'in_progress',
  };

  try {
    await setDoc(ref, newAttempt);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `attempts/${attemptId}`);
  }

  return newAttempt;
}

export async function submitAndFinalizeAttempt(params: {
  attemptId: string;
  exam: Exam;
  answers: Record<string, OptionKey>;
  durationSeconds: number;
}): Promise<{ gradeAttempt: Attempt; examKey: ExamKey }> {
  const { attemptId, exam, answers, durationSeconds } = params;
  const attemptRef = doc(db, 'attempts', attemptId);
  const clampedDuration = Math.max(0, Math.min(86400, Math.round(durationSeconds)));

  // Step 1: Lock answers and mark submitted
  try {
    await updateDoc(attemptRef, {
      answers,
      submittedAt: serverTimestamp(),
      durationSeconds: clampedDuration,
      status: 'submitted',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attempts/${attemptId}`);
  }

  // Step 2: Fetch answer key (unlocked by firestore.rules ONLY after status === 'submitted')
  const examKey = await fetchExamKey(exam.examId);
  if (!examKey) {
    throw new Error('এই পরীক্ষার উত্তরপত্র এখনো যুক্ত করা হয়নি।');
  }

  // Step 3: Compute verified score
  const grade = calculateAttemptGrade({
    answers,
    examKey,
    exam,
  });

  // Step 4: Finalize attempt terminally
  try {
    await updateDoc(attemptRef, {
      score: grade.score,
      percentage: grade.percentage,
      correctCount: grade.correctCount,
      wrongCount: grade.wrongCount,
      unansweredCount: grade.unansweredCount,
      status: 'finalized',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attempts/${attemptId}`);
  }

  const snap = await getDoc(attemptRef);
  return {
    gradeAttempt: snap.data() as Attempt,
    examKey,
  };
}

// --- Admin CRUD ---

export async function saveExamAdmin(params: {
  exam: Omit<Exam, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
}): Promise<void> {
  const { exam, isNew } = params;
  const payload = {
    examId: sanitizeId(exam.examId),
    title: exam.title.trim().slice(0, SCHEMA_LIMITS.TITLE_MAX),
    description: (exam.description || '').trim().slice(0, SCHEMA_LIMITS.DESCRIPTION_MAX),
    group: exam.group.trim().slice(0, SCHEMA_LIMITS.GROUP_MAX),
    duration: Math.max(1, Math.min(300, Number(exam.duration) || 20)),
    totalQuestions: Math.max(0, Number(exam.totalQuestions) || 0),
    totalMarks: Math.max(0, Number(exam.totalMarks) || 0),
    marksPerQuestion: Math.max(0.25, Number(exam.marksPerQuestion) || 1),
    negativeMarking: Boolean(exam.negativeMarking),
    negativeMarkValue: Math.max(0, Number(exam.negativeMarkValue) || 0),
    shuffleQuestions: Boolean(exam.shuffleQuestions),
    shuffleOptions: Boolean(exam.shuffleOptions),
    startAt: (exam.startAt || '').slice(0, 40),
    endAt: (exam.endAt || '').slice(0, 40),
    status: exam.status,
    weight: Math.max(0.1, Math.min(10, Number(exam.weight) || 1)),
    createdBy: exam.createdBy,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isNew) {
      await setDoc(doc(db, 'exams', payload.examId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'exam_keys', payload.examId), {
        examId: payload.examId,
        items: {},
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'exams', payload.examId), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exams/${payload.examId}`);
  }
}

export async function deleteExamAdmin(examId: string): Promise<void> {
  try {
    const questionsSnap = await getDocs(collection(db, 'exams', examId, 'questions'));
    const batch = writeBatch(db);
    questionsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'exam_keys', examId));
    batch.delete(doc(db, 'exams', examId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `exams/${examId}`);
  }
}

export async function saveQuestionAdmin(params: {
  exam: Exam;
  question: Question;
  keyItem: QuestionAnswerKeyItem;
}): Promise<void> {
  const { exam, question, keyItem } = params;
  const qId = sanitizeId(question.questionId);
  const existingKey = await fetchExamKey(exam.examId);
  const updatedItems: Record<string, QuestionAnswerKeyItem> = {
    ...(existingKey?.items || {}),
    [qId]: {
      correctAnswer: keyItem.correctAnswer,
      explanation: (keyItem.explanation || '').trim(),
      reference: (keyItem.reference || '').trim(),
      marks: question.marks,
    },
  };

  const qPayload: Question = {
    questionId: qId,
    examId: exam.examId,
    order: question.order,
    question: question.question.trim().slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
    questionBn: (question.questionBn || question.question).trim().slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
    questionAr: (question.questionAr || '').trim().slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
    options: {
      A: question.options.A.trim().slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
      B: question.options.B.trim().slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
      C: question.options.C.trim().slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
      D: question.options.D.trim().slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
    },
    marks: question.marks,
  };

  const allItems = Object.values(updatedItems);
  const totalQuestions = allItems.length;
  const totalMarks = allItems.reduce((sum, item) => sum + (item.marks || exam.marksPerQuestion), 0);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'exams', exam.examId, 'questions', qId), qPayload);
    batch.set(doc(db, 'exam_keys', exam.examId), {
      examId: exam.examId,
      items: updatedItems,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'exams', exam.examId), {
      totalQuestions,
      totalMarks,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exams/${exam.examId}/questions/${qId}`);
  }
}

export async function deleteQuestionAdmin(exam: Exam, questionId: string): Promise<void> {
  const existingKey = await fetchExamKey(exam.examId);
  const updatedItems = { ...(existingKey?.items || {}) };
  delete updatedItems[questionId];

  const allItems = Object.values(updatedItems);
  const totalQuestions = allItems.length;
  const totalMarks = allItems.reduce((sum, item) => sum + (item.marks || exam.marksPerQuestion), 0);

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'exams', exam.examId, 'questions', questionId));
    batch.set(doc(db, 'exam_keys', exam.examId), {
      examId: exam.examId,
      items: updatedItems,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'exams', exam.examId), {
      totalQuestions,
      totalMarks,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `exams/${exam.examId}/questions/${questionId}`);
  }
}

export async function batchImportQuestionsAdmin(params: {
  exam: Exam;
  rows: Array<{
    question: string;
    questionBn: string;
    questionAr: string;
    options: Record<OptionKey, string>;
    correctAnswer: OptionKey;
    explanation: string;
    reference: string;
    marks: number;
  }>;
  startingOrder: number;
}): Promise<number> {
  const { exam, rows, startingOrder } = params;
  const existingKey = await fetchExamKey(exam.examId);
  const mergedItems: Record<string, QuestionAnswerKeyItem> = {
    ...(existingKey?.items || {}),
  };

  // Chunk into batches of 350 to stay safely within Firestore 500-op batch limit
  const CHUNK_SIZE = 350;
  for (let offset = 0; offset < rows.length; offset += CHUNK_SIZE) {
    const chunk = rows.slice(offset, offset + CHUNK_SIZE);
    const batch = writeBatch(db);

    chunk.forEach((row, idx) => {
      const qId = generateId(`q${startingOrder + offset + idx + 1}`);
      const qDoc: Question = {
        questionId: qId,
        examId: exam.examId,
        order: startingOrder + offset + idx + 1,
        question: row.question.slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
        questionBn: row.questionBn.slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
        questionAr: row.questionAr.slice(0, SCHEMA_LIMITS.QUESTION_TEXT_MAX),
        options: {
          A: row.options.A.slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
          B: row.options.B.slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
          C: row.options.C.slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
          D: row.options.D.slice(0, SCHEMA_LIMITS.OPTION_TEXT_MAX),
        },
        marks: row.marks,
      };
      batch.set(doc(db, 'exams', exam.examId, 'questions', qId), qDoc);

      mergedItems[qId] = {
        correctAnswer: row.correctAnswer,
        explanation: row.explanation,
        reference: row.reference,
        marks: row.marks,
      };
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `exams/${exam.examId}/questions`);
    }
  }

  const allItems = Object.values(mergedItems);
  const totalQuestions = allItems.length;
  const totalMarks = allItems.reduce((sum, item) => sum + (item.marks || exam.marksPerQuestion), 0);

  try {
    await setDoc(doc(db, 'exam_keys', exam.examId), {
      examId: exam.examId,
      items: mergedItems,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'exams', exam.examId), {
      totalQuestions,
      totalMarks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `exam_keys/${exam.examId}`);
  }

  return rows.length;
}

export async function fetchAllUsersAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function deleteAttemptAdmin(attemptId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'attempts', attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `attempts/${attemptId}`);
  }
}

export async function seedSampleOlympiadDataAdmin(adminUid: string): Promise<void> {
  const exam1Id = 'hadith_olympiad_mock_1';
  const exam2Id = 'sahih_bukhari_kitab_iman';

  const nowIso = new Date().toISOString();
  const nextMonthIso = new Date(Date.now() + 45 * 86400 * 1000).toISOString();

  await saveExamAdmin({
    isNew: true,
    exam: {
      examId: exam1Id,
      title: 'মডেল টেস্ট ০১: নিয়ত ও ঈমানের অধ্যায়',
      description: 'সহীহ বুখারী ও মুসলিম থেকে বাছাইকৃত গুরুত্বপূর্ণ হাদিসসমূহের ওপর প্রস্তুতিমূলক এমসিকিউ পরীক্ষা।',
      group: GROUP_A,
      duration: 15,
      totalQuestions: 5,
      totalMarks: 5,
      marksPerQuestion: 1,
      negativeMarking: true,
      negativeMarkValue: 0.25,
      shuffleQuestions: false,
      shuffleOptions: false,
      startAt: nowIso,
      endAt: nextMonthIso,
      status: 'published',
      weight: 1,
      createdBy: adminUid,
    },
  });

  await batchImportQuestionsAdmin({
    exam: {
      examId: exam1Id,
      title: 'মডেল টেস্ট ০১: নিয়ত ও ঈমানের অধ্যায়',
      group: GROUP_A,
      duration: 15,
      totalQuestions: 0,
      totalMarks: 0,
      marksPerQuestion: 1,
      negativeMarking: true,
      negativeMarkValue: 0.25,
      shuffleQuestions: false,
      shuffleOptions: false,
      startAt: nowIso,
      endAt: nextMonthIso,
      status: 'published',
      weight: 1,
      createdBy: adminUid,
    },
    startingOrder: 0,
    rows: [
      {
        question: 'সহীহ বুখারীর প্রথম হাদিসটি কোন বিষয়ের ওপর ভিত্তি করে বর্ণিত হয়েছে?',
        questionBn: 'সহীহ বুখারীর প্রথম হাদিসটি কোন বিষয়ের ওপর ভিত্তি করে বর্ণিত হয়েছে?',
        questionAr: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى',
        options: {
          A: 'সকল আমল নিয়তের ওপর নির্ভরশীল',
          B: 'নামাজের সময়সূচি',
          C: 'যাকাতের নিসাব',
          D: 'হজের ফরজসমূহ',
        },
        correctAnswer: 'A',
        explanation: 'ইমাম বুখারী (রহ.) কিতাবুল ওহীর সূচনায় নিয়তের হাদিসটি এনেছেন।',
        reference: 'সহীহ বুখারী, হাদিস: ১',
        marks: 1,
      },
      {
        question: 'নিচের কোন সাহাবী সবচেয়ে বেশি হাদিস বর্ণনা করেছেন?',
        questionBn: 'নিচের কোন সাহাবী সবচেয়ে বেশি হাদিস বর্ণনা করেছেন?',
        questionAr: '',
        options: {
          A: 'আবদুল্লাহ ইবনে উমর (রা.)',
          B: 'আবু হুরাইরা (রা.)',
          C: 'আনাস ইবনে মালিক (রা.)',
          D: 'আয়েশা সিদ্দিকা (রা.)',
        },
        correctAnswer: 'B',
        explanation: 'আবু হুরাইরা (রা.) ৫,৩৭৪টি হাদিস বর্ণনা করেছেন।',
        reference: 'আল-ইসাবাহ ফি তাময়ীযিস সাহাবাহ',
        marks: 1,
      },
      {
        question: 'হাদিসের পরিভাষায় "মুত্তাফাকুন আলাইহি" বলতে কী বোঝায়?',
        questionBn: 'হাদিসের পরিভাষায় "মুত্তাফাকুন আলাইহি" বলতে কী বোঝায়?',
        questionAr: '',
        options: {
          A: 'শুধু তিরমিযী ও নাসাঈতে বর্ণিত হাদিস',
          B: 'সহীহ বুখারী ও সহীহ মুসলিম উভয় গ্রন্থে সংকলিত হাদিস',
          C: 'কেবল মুসনাদে আহমাদে বর্ণিত হাদিস',
          D: 'মওদূ বা জাল হাদিস',
        },
        correctAnswer: 'B',
        explanation: 'ইমাম বুখারী ও ইমাম মুসলিম উভয়ে যে হাদিস একই সাহাবী থেকে সংকলন করেছেন।',
        reference: 'উলূমুল হাদিস',
        marks: 1,
      },
      {
        question: 'হাদিসে জিবরীলে ঈমানের কয়টি রুকন বা মৌলিক স্তম্ভ উল্লেখ করা হয়েছে?',
        questionBn: 'হাদিসে জিবরীলে ঈমানের কয়টি রুকন বা মৌলিক স্তম্ভ উল্লেখ করা হয়েছে?',
        questionAr: 'أَنْ تُؤْمِنَ بِاللَّهِ وَمَلاَئِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ وَالْيَوْمِ الآخِرِ وَتُؤْمِنَ بِالْقَدَرِ خَيْرِهِ وَشَرِّهِ',
        options: {
          A: '৪টি',
          B: '৫টি',
          C: '৬টি',
          D: '৭টি',
        },
        correctAnswer: 'C',
        explanation: 'আল্লাহ, ফেরেশতা, আসমানী কিতাব, রাসূলগণ, আখিরাত ও তাকদীরের প্রতি বিশ্বাস।',
        reference: 'সহীহ মুসলিম, হাদিস: ৮',
        marks: 1,
      },
      {
        question: '"প্রকৃত মুসলিম সে-ই যার জিহ্বা ও হাত থেকে অন্য মুসলিম নিরাপদ থাকে"—হাদিসটি কোন গ্রন্থে রয়েছে?',
        questionBn: '"প্রকৃত মুসলিম সে-ই যার জিহ্বা ও হাত থেকে অন্য মুসলিম নিরাপদ থাকে"—হাদিসটি কোন গ্রন্থে রয়েছে?',
        questionAr: 'الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ',
        options: {
          A: 'সহীহ বুখারী',
          B: 'সুনানে ইবনে মাজাহ মাত্র',
          C: 'তাফসীরে তাবারী',
          D: 'মুয়াত্তা মাত্র',
        },
        correctAnswer: 'A',
        explanation: 'আবদুল্লাহ ইবনে আমর (রা.) থেকে সহীহ বুখারীর কিতাবুল ঈমানে বর্ণিত।',
        reference: 'সহীহ বুখারী, হাদিস: ১০',
        marks: 1,
      },
    ],
  });

  await saveExamAdmin({
    isNew: true,
    exam: {
      examId: exam2Id,
      title: 'মডেল টেস্ট ০২: হাদিস সংকলন ও উসূলুল হাদিস',
      description: 'সিহাহ সিত্তাহ ও হাদিসশাস্ত্রের মৌলিক পরিভাষা বিষয়ক অনুশীলন পরীক্ষা।',
      group: GROUP_B,
      duration: 10,
      totalQuestions: 3,
      totalMarks: 6,
      marksPerQuestion: 2,
      negativeMarking: false,
      negativeMarkValue: 0,
      shuffleQuestions: true,
      shuffleOptions: false,
      startAt: nowIso,
      endAt: nextMonthIso,
      status: 'published',
      weight: 1.5,
      createdBy: adminUid,
    },
  });

  await batchImportQuestionsAdmin({
    exam: {
      examId: exam2Id,
      title: 'মডেল টেস্ট ০২: হাদিস সংকলন ও উসূলুল হাদিস',
      group: GROUP_B,
      duration: 10,
      totalQuestions: 0,
      totalMarks: 0,
      marksPerQuestion: 2,
      negativeMarking: false,
      negativeMarkValue: 0,
      shuffleQuestions: true,
      shuffleOptions: false,
      startAt: nowIso,
      endAt: nextMonthIso,
      status: 'published',
      weight: 1.5,
      createdBy: adminUid,
    },
    startingOrder: 0,
    rows: [
      {
        question: 'সিহাহ সিত্তাহ বলতে কতটি বিশুদ্ধ হাদিস গ্রন্থকে বোঝানো হয়?',
        questionBn: 'সিহাহ সিত্তাহ বলতে কতটি বিশুদ্ধ হাদিস গ্রন্থকে বোঝানো হয়?',
        questionAr: '',
        options: {
          A: '৪টি',
          B: '৫টি',
          C: '৬টি',
          D: '৭টি',
        },
        correctAnswer: 'C',
        explanation: 'বুখারী, মুসলিম, আবু দাউদ, তিরমিযী, নাসাঈ এবং ইবনে মাজাহ।',
        reference: 'তারীখুল হাদিস',
        marks: 2,
      },
      {
        question: 'হাদিসের বর্ণনাকারীদের ধারাবাহিক শৃঙ্খলাকে কী বলা হয়?',
        questionBn: 'হাদিসের বর্ণনাকারীদের ধারাবাহিক শৃঙ্খলাকে কী বলা হয়?',
        questionAr: '',
        options: {
          A: 'মতন (متن)',
          B: 'সনদ (سند)',
          C: 'মুরসাল',
          D: 'মুদাল্লাস',
        },
        correctAnswer: 'B',
        explanation: 'রাবীদের সূত্র-শৃঙ্খলাকে সনদ এবং মূল বক্তব্যকে মতন বলা হয়।',
        reference: 'নুখবাতুল ফিকার',
        marks: 2,
      },
      {
        question: 'রাষ্ট্রীয় পর্যায়ে হাদিস সংকলনের আনুষ্ঠানিক নির্দেশ সর্বপ্রথম কে দিয়েছিলেন?',
        questionBn: 'রাষ্ট্রীয় পর্যায়ে হাদিস সংকলনের আনুষ্ঠানিক নির্দেশ সর্বপ্রথম কে দিয়েছিলেন?',
        questionAr: '',
        options: {
          A: 'খলিফা উমর ইবনে আবদুল আযীয (রহ.)',
          B: 'খলিফা হারুনুর রশীদ',
          C: 'ইমাম মালিক (রহ.)',
          D: 'ইমাম শাফেয়ী (রহ.)',
        },
        correctAnswer: 'A',
        explanation: 'হিজরী প্রথম শতাব্দীর শেষে উমর ইবনে আবদুল আযীয (রহ.) নির্দেশ প্রদান করেন।',
        reference: 'সহীহ বুখারী (কিতাবুল ইলম)',
        marks: 2,
      },
    ],
  });

  await savePlatformSettingsAdmin(DEFAULT_PLATFORM_SETTINGS);
}

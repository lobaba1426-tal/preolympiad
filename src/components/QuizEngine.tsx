import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Send,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchExamKey,
  fetchQuestionsForExam,
  startOrResumeAttempt,
  submitAndFinalizeAttempt,
} from '../services/firestoreService';
import type { Attempt, Exam, ExamKey, OptionKey, Question, UserProfile } from '../types';
import { normalizeExamGroup } from '../utils/examFilter';
import { formatDurationBengali, seededShuffle } from '../utils/scoring';

interface QuizEngineProps {
  exam: Exam;
  user: UserProfile;
  initialAttempt?: Attempt | null;
  onExit: () => void;
  onAttemptFinalized: () => Promise<void>;
}

type ExamPhase = 'loading' | 'instructions' | 'active' | 'submitting' | 'result';

interface ShuffledOption {
  displayLabel: OptionKey;
  originalKey: OptionKey;
  text: string;
}

const OPTION_LABELS: OptionKey[] = ['A', 'B', 'C', 'D'];

export function QuizEngine({
  exam,
  user,
  initialAttempt,
  onExit,
  onAttemptFinalized,
}: QuizEngineProps) {
  const [phase, setPhase] = useState<ExamPhase>('loading');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [attempt, setAttempt] = useState<Attempt | null>(initialAttempt || null);
  const [examKey, setExamKey] = useState<ExamKey | null>(null);
  const [answers, setAnswers] = useState<Record<string, OptionKey>>(
    initialAttempt?.answers || {}
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(exam.duration * 60);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const startedAtLocalMsRef = useRef<number>(Date.now());
  const submittingRef = useRef(false);

  // Load questions (without answers) and check if already finalized
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const rawQuestions = await fetchQuestionsForExam(exam.examId);
        if (!active) return;
        const ordered = exam.shuffleQuestions
          ? seededShuffle(rawQuestions, `${user.uid}_${exam.examId}`)
          : rawQuestions;
        setQuestions(ordered);

        if (initialAttempt && initialAttempt.status === 'finalized') {
          const key = await fetchExamKey(exam.examId);
          if (!active) return;
          setAttempt(initialAttempt);
          setExamKey(key);
          setAnswers(initialAttempt.answers || {});
          setPhase('result');
        } else {
          setPhase('instructions');
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'প্রশ্নপত্র লোড করতে সমস্যা হয়েছে।'
        );
        setPhase('instructions');
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [exam.examId, exam.shuffleQuestions, initialAttempt, user.uid]);

  const handleSubmitExam = useCallback(async () => {
    if (!attempt || submittingRef.current) return;
    submittingRef.current = true;
    setShowConfirmModal(false);
    setPhase('submitting');
    setErrorMsg('');

    const elapsedSeconds = Math.max(
      1,
      Math.round((Date.now() - startedAtLocalMsRef.current) / 1000)
    );

    try {
      const { gradeAttempt, examKey: unlockedKey } = await submitAndFinalizeAttempt({
        attemptId: attempt.attemptId,
        exam,
        answers,
        durationSeconds: elapsedSeconds,
      });
      setAttempt(gradeAttempt);
      setExamKey(unlockedKey);
      await onAttemptFinalized();
      setPhase('result');
    } catch (err) {
      submittingRef.current = false;
      setErrorMsg(err instanceof Error ? err.message : 'পরীক্ষা জমা দিতে সমস্যা হয়েছে।');
      setPhase('active');
    }
  }, [answers, attempt, exam, onAttemptFinalized]);

  // Active Countdown Timer
  useEffect(() => {
    if (phase !== 'active') return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, handleSubmitExam]);

  const handleBeginExam = async () => {
    setErrorMsg('');
    if (questions.length === 0) {
      setErrorMsg('এই পরীক্ষায় এখনো কোনো প্রশ্ন যোগ করা হয়নি।');
      return;
    }

    try {
      const started = await startOrResumeAttempt({ exam, user });
      if (started.status === 'finalized') {
        const key = await fetchExamKey(exam.examId);
        setAttempt(started);
        setExamKey(key);
        setAnswers(started.answers || {});
        setPhase('result');
        return;
      }
      setAttempt(started);
      setAnswers(started.answers || {});
      startedAtLocalMsRef.current = Date.now();
      setSecondsLeft(exam.duration * 60);
      setCurrentIdx(0);
      setPhase('active');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'পরীক্ষা শুরু করতে সমস্যা হয়েছে।'
      );
    }
  };

  const currentQuestion = questions[currentIdx];

  const displayedOptions: ShuffledOption[] = useMemo(() => {
    if (!currentQuestion) return [];
    const base: OptionKey[] = ['A', 'B', 'C', 'D'];
    const keysOrder = exam.shuffleOptions
      ? seededShuffle(base, `${user.uid}_${currentQuestion.questionId}`)
      : base;

    return keysOrder.map((origKey, idx) => ({
      displayLabel: OPTION_LABELS[idx],
      originalKey: origKey,
      text: currentQuestion.options[origKey],
    }));
  }, [currentQuestion, exam.shuffleOptions, user.uid]);

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.questionId])).length,
    [questions, answers]
  );

  const timerDisplay = useMemo(() => {
    const mins = Math.floor(secondsLeft / 60);
    const secs = secondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [secondsLeft]);

  if (phase === 'loading') {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-10 shadow-sm">
          <p className="text-base font-medium text-[#063D32]">প্রশ্নপত্র প্রস্তুত হচ্ছে...</p>
        </div>
      </div>
    );
  }

  if (phase === 'instructions') {
    return (
      <main className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#075B46] hover:text-[#063D32] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          ফিরে যান
        </button>

        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-6">
          <div>
            <p className="text-xs font-medium text-[#075B46] mb-1">{normalizeExamGroup(exam.group)}</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#063D32]">{exam.title}</h1>
            {exam.description && (
              <p className="text-sm text-[#202923]/75 mt-2 leading-relaxed">
                {exam.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F8F8F2] rounded-xl p-4 border border-[#075B46]/10">
              <p className="text-xs text-[#202923]/65">মোট প্রশ্ন</p>
              <p className="text-xl font-bold text-[#063D32] tabular-nums">
                {questions.length || exam.totalQuestions}টি
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4 border border-[#075B46]/10">
              <p className="text-xs text-[#202923]/65">পূর্ণমান</p>
              <p className="text-xl font-bold text-[#063D32] tabular-nums">
                {exam.totalMarks}
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4 border border-[#075B46]/10">
              <p className="text-xs text-[#202923]/65">সময়সীমা</p>
              <p className="text-xl font-bold text-[#063D32] tabular-nums">
                {exam.duration} মিনিট
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4 border border-[#075B46]/10">
              <p className="text-xs text-[#202923]/65">নেগেটিভ মার্কিং</p>
              <p className="text-sm sm:text-base font-bold text-[#063D32] tabular-nums mt-0.5">
                {exam.negativeMarking ? `হ্যাঁ (-${exam.negativeMarkValue})` : 'নেই'}
              </p>
            </div>
          </div>

          <div className="bg-[#F8F8F2] rounded-xl p-5 border border-[#075B46]/10 space-y-2">
            <h2 className="text-base font-bold text-[#063D32]">পরীক্ষার নির্দেশনাবলি</h2>
            <ul className="list-disc pl-5 text-sm text-[#202923]/80 space-y-1.5">
              <li>একবারে একটি প্রশ্ন প্রদর্শিত হবে এবং উত্তর জমা দেওয়ার আগ পর্যন্ত পরিবর্তন করা যাবে।</li>
              <li>নির্ধারিত সময় শেষ হওয়ার সাথে সাথে পরীক্ষা স্বয়ংক্রিয়ভাবে জমা হয়ে যাবে।</li>
              <li>প্রতিটি পরীক্ষায় একজন শিক্ষার্থী কেবল একবারই চূড়ান্তভাবে অংশগ্রহণ করতে পারবেন।</li>
              <li>সাবমিট করার পর আপনার প্রাপ্ত নম্বর, সঠিক উত্তর ও হাদিসের রেফারেন্স দেখতে পাবেন।</li>
            </ul>
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleBeginExam}
            className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[#075B46] text-white font-bold text-base hover:bg-[#063D32] transition-colors cursor-pointer"
          >
            পরীক্ষা শুরু করুন
          </button>
        </div>
      </main>
    );
  }

  if (phase === 'submitting') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-10 shadow-sm space-y-3">
          <h2 className="text-xl font-bold text-[#063D32]">আপনার উত্তরপত্র যাচাই ও সংরক্ষণ হচ্ছে...</h2>
          <p className="text-sm text-[#202923]/70">অনুগ্রহ করে অপেক্ষা করুন।</p>
        </div>
      </div>
    );
  }

  if (phase === 'result' && attempt) {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#075B46] hover:text-[#063D32] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            ড্যাশবোর্ডে ফিরে যান
          </button>
        </div>

        {/* Result Summary Card */}
        <section className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#075B46]/10 pb-5">
            <div>
              <p className="text-xs font-medium text-[#075B46] mb-1">
                পরীক্ষার ফলাফল · {normalizeExamGroup(exam.group)}
              </p>
              <h1 className="text-2xl font-bold text-[#063D32]">{exam.title}</h1>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-3xl font-bold text-[#075B46] tabular-nums">
                {attempt.score} / {attempt.totalMarks}
              </div>
              <div className="text-sm font-semibold text-[#202923]/75 tabular-nums">
                শতাংশ: {attempt.percentage.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F8F8F2] rounded-xl p-4">
              <p className="text-xs text-[#202923]/65">সঠিক উত্তর</p>
              <p className="text-xl font-bold text-[#075B46] tabular-nums">
                {attempt.correctCount}টি
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4">
              <p className="text-xs text-[#202923]/65">ভুল উত্তর</p>
              <p className="text-xl font-bold text-red-700 tabular-nums">
                {attempt.wrongCount}টি
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4">
              <p className="text-xs text-[#202923]/65">উত্তর দেননি</p>
              <p className="text-xl font-bold text-[#202923]/80 tabular-nums">
                {attempt.unansweredCount}টি
              </p>
            </div>
            <div className="bg-[#F8F8F2] rounded-xl p-4">
              <p className="text-xs text-[#202923]/65">ব্যয়িত সময়</p>
              <p className="text-base font-bold text-[#063D32] tabular-nums mt-0.5">
                {formatDurationBengali(attempt.durationSeconds)}
              </p>
            </div>
          </div>
        </section>

        {/* Detailed Question Review */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-[#063D32]">উত্তরপত্র ও ব্যাখ্যা পর্যালোচনা</h2>
          {questions.map((q, index) => {
            const userAns = attempt.answers?.[q.questionId];
            const keyItem = examKey?.items?.[q.questionId];
            const correctAns = keyItem?.correctAnswer;
            const isCorrect = Boolean(userAns && correctAns && userAns === correctAns);

            return (
              <article
                key={q.questionId}
                className="bg-white rounded-2xl border border-[#075B46]/12 p-5 sm:p-6 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-xs font-bold text-[#075B46] tabular-nums">
                    প্রশ্ন {index + 1} · নম্বর: {q.marks}
                  </span>
                  {userAns ? (
                    isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#075B46]">
                        <CheckCircle2 className="w-4 h-4" />
                        সঠিক
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                        <XCircle className="w-4 h-4" />
                        ভুল
                      </span>
                    )
                  ) : (
                    <span className="text-xs font-medium text-[#202923]/55">উত্তর প্রদান করা হয়নি</span>
                  )}
                </div>

                {q.questionAr && (
                  <p className="font-arabic text-xl sm:text-2xl text-[#063D32] bg-[#F8F8F2] rounded-xl p-4">
                    {q.questionAr}
                  </p>
                )}

                <h3 className="text-base sm:text-lg font-semibold text-[#202923]">
                  {q.questionBn || q.question}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {OPTION_LABELS.map((opt) => {
                    const isRightOpt = correctAns === opt;
                    const isChosenOpt = userAns === opt;
                    let cls = 'border-[#075B46]/12 bg-[#F8F8F2]/60 text-[#202923]';
                    if (isRightOpt) {
                      cls = 'border-[#075B46] bg-[#075B46]/10 text-[#063D32] font-semibold';
                    } else if (isChosenOpt && !isRightOpt) {
                      cls = 'border-red-400 bg-red-50 text-red-900';
                    }

                    return (
                      <div
                        key={opt}
                        className={`rounded-xl border px-4 py-2.5 text-sm flex items-start gap-2.5 ${cls}`}
                      >
                        <span className="font-bold shrink-0">{opt}.</span>
                        <span>{q.options[opt]}</span>
                      </div>
                    );
                  })}
                </div>

                {(keyItem?.explanation || keyItem?.reference) && (
                  <div className="rounded-xl bg-[#F8F8F2] p-4 text-xs sm:text-sm text-[#202923]/80 space-y-1">
                    {keyItem.explanation && (
                      <p>
                        <strong className="text-[#063D32]">ব্যাখ্যা:</strong> {keyItem.explanation}
                      </p>
                    )}
                    {keyItem.reference && (
                      <p>
                        <strong className="text-[#063D32]">রেফারেন্স:</strong> {keyItem.reference}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      </main>
    );
  }

  // Active Distraction-Free Exam Interface
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[#F8F8F2] py-6 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Exam Status Bar */}
        <div className="bg-white rounded-2xl border border-[#075B46]/15 px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#063D32] truncate">
              {exam.title}
            </h1>
            <p className="text-xs text-[#202923]/70 tabular-nums">
              {normalizeExamGroup(exam.group)} · প্রশ্ন {currentIdx + 1} / {questions.length} · উত্তর দিয়েছেন {answeredCount}টি
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              aria-live="polite"
              className={`px-4 py-2 rounded-xl font-mono font-bold text-base tabular-nums inline-flex items-center gap-2 ${
                secondsLeft <= 60
                  ? 'bg-red-100 text-red-800 border border-red-300'
                  : 'bg-[#075B46]/10 text-[#063D32]'
              }`}
            >
              <Clock className="w-4 h-4" />
              {timerDisplay}
            </div>

            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="px-4 py-2 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              সাবমিট করুন
            </button>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Question Card */}
          {currentQuestion && (
            <section className="lg:col-span-8 bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex items-center justify-between text-xs font-semibold text-[#075B46] tabular-nums">
                <span>প্রশ্ন নম্বর {currentIdx + 1}</span>
                <span>মান: {currentQuestion.marks}</span>
              </div>

              {currentQuestion.questionAr && (
                <p className="font-arabic text-2xl sm:text-3xl text-[#063D32] bg-[#F8F8F2] rounded-xl p-5 border border-[#075B46]/10">
                  {currentQuestion.questionAr}
                </p>
              )}

              <h2 className="text-lg sm:text-xl font-semibold text-[#202923] leading-relaxed">
                {currentQuestion.questionBn || currentQuestion.question}
              </h2>

              <div className="space-y-3" role="radiogroup" aria-label="উত্তর বিকল্পসমূহ">
                {displayedOptions.map((opt) => {
                  const selected = answers[currentQuestion.questionId] === opt.originalKey;
                  return (
                    <button
                      key={opt.displayLabel}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [currentQuestion.questionId]: opt.originalKey,
                        }))
                      }
                      className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors flex items-start gap-3 cursor-pointer ${
                        selected
                          ? 'bg-[#075B46] text-white border-[#075B46] font-medium'
                          : 'bg-[#F8F8F2]/60 text-[#202923] border-[#075B46]/15 hover:border-[#075B46]/45 hover:bg-[#075B46]/5'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#D6AD55] text-[#063D32]'
                            : 'bg-white text-[#063D32] border border-[#075B46]/20'
                        }`}
                      >
                        {opt.displayLabel}
                      </span>
                      <span className="text-sm sm:text-base pt-0.5">{opt.text}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[#075B46]/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="px-4 py-2.5 rounded-xl border border-[#075B46]/20 text-sm font-semibold text-[#063D32] disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  পূর্ববর্তী
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))
                    }
                    className="px-5 py-2.5 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    পরবর্তী
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowConfirmModal(true)}
                    className="px-5 py-2.5 rounded-xl bg-[#D6AD55] text-[#063D32] text-sm font-bold hover:bg-[#e0bb69] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    চূড়ান্ত সাবমিট
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Question Navigation Palette */}
          <aside className="lg:col-span-4 bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-[#063D32]">প্রশ্ন নেভিগেশন প্যালেট</h3>
            <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAnswered = Boolean(answers[q.questionId]);
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.questionId}
                    type="button"
                    aria-label={`প্রশ্ন ${idx + 1} (${isAnswered ? 'উত্তর দেওয়া হয়েছে' : 'বাকি'})`}
                    onClick={() => setCurrentIdx(idx)}
                    className={`h-10 rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                      isCurrent
                        ? 'ring-2 ring-[#D6AD55] bg-[#063D32] text-white'
                        : isAnswered
                        ? 'bg-[#075B46]/15 text-[#063D32] border border-[#075B46]/30'
                        : 'bg-[#F8F8F2] text-[#202923]/70 border border-[#075B46]/10'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="pt-3 border-t border-[#075B46]/10 text-xs text-[#202923]/70 space-y-1">
              <p>উত্তর দেওয়া হয়েছে: {answeredCount}টি</p>
              <p>বাকি আছে: {questions.length - answeredCount}টি</p>
            </div>
          </aside>
        </div>
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-submit-title"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-[#D6AD55] shrink-0 mt-0.5" />
              <div>
                <h2 id="confirm-submit-title" className="text-lg font-bold text-[#063D32]">
                  পরীক্ষা চূড়ান্তভাবে জমা দেবেন?
                </h2>
                <p className="text-sm text-[#202923]/75 mt-1">
                  আপনি মোট {questions.length}টি প্রশ্নের মধ্যে {answeredCount}টির উত্তর দিয়েছেন।
                  সাবমিট করার পর আর কোনো পরিবর্তন করা যাবে না।
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-[#075B46]/20 text-sm font-semibold text-[#063D32] cursor-pointer"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                onClick={handleSubmitExam}
                className="px-5 py-2 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] cursor-pointer"
              >
                হ্যাঁ, সাবমিট করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

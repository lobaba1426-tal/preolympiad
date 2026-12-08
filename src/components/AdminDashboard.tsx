import {
  AlertCircle,
  Award,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  ListChecks,
  PlusCircle,
  Settings,
  Trash2,
  Trophy,
  Upload,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  batchImportQuestionsAdmin,
  deleteAttemptAdmin,
  deleteExamAdmin,
  deleteQuestionAdmin,
  fetchAllExamsAdmin,
  fetchAllUsersAdmin,
  fetchExamKey,
  fetchQuestionsForExam,
  generateId,
  saveExamAdmin,
  savePlatformSettingsAdmin,
  saveQuestionAdmin,
  seedSampleOlympiadDataAdmin,
} from '../services/firestoreService';
import {
  OLYMPIAD_GROUPS,
  OLYMPIAD_GROUP_INFO,
  type Attempt,
  type Exam,
  type ExamKey,
  type ExamStatus,
  type OptionKey,
  type PlatformSettings,
  type Question,
  type UserProfile,
} from '../types';
import {
  dhakaDatetimeLocalToIso,
  isoToDhakaDatetimeLocal,
} from '../utils/countdown';
import {
  ALL_GROUPS_FILTER,
  extractQuizGroups,
  filterExamsByGroup,
  normalizeAssignedGroup,
  normalizeExamGroup,
} from '../utils/examFilter';
import {
  downloadSampleExcelTemplate,
  parseExcelQuestionFile,
  type ExcelParseResult,
} from '../utils/excelImport';
import {
  buildIndividualMeritList,
  buildOverallMeritList,
  formatDurationBengali,
} from '../utils/scoring';

interface AdminDashboardProps {
  adminUser: UserProfile;
  settings: PlatformSettings;
  finalizedAttempts: Attempt[];
  onRefreshPublicData: () => Promise<void>;
}

type AdminSection =
  | 'overview'
  | 'create-exam'
  | 'manage-exams'
  | 'upload-questions'
  | 'manage-questions'
  | 'students'
  | 'exam-merits'
  | 'overall-merit'
  | 'countdown'
  | 'settings';

const SIDEBAR_ITEMS: Array<{ id: AdminSection; label: string; icon: typeof BarChart3 }> = [
  { id: 'overview', label: 'ওভারভিউ', icon: BarChart3 },
  { id: 'create-exam', label: 'পরীক্ষা তৈরি', icon: PlusCircle },
  { id: 'manage-exams', label: 'পরীক্ষা পরিচালনা', icon: ListChecks },
  { id: 'upload-questions', label: 'এক্সেল প্রশ্ন আপলোড', icon: FileSpreadsheet },
  { id: 'manage-questions', label: 'প্রশ্ন পরিচালনা', icon: Edit3 },
  { id: 'students', label: 'শিক্ষার্থী তালিকা', icon: Users },
  { id: 'exam-merits', label: 'পরীক্ষাভিত্তিক মেরিট', icon: Award },
  { id: 'overall-merit', label: 'সামগ্রিক মেরিট লিস্ট', icon: Trophy },
  { id: 'countdown', label: 'কাউন্টডাউন সেটিংস', icon: CalendarClock },
  { id: 'settings', label: 'সিস্টেম সেটিংস', icon: Settings },
];

export function AdminDashboard({
  adminUser,
  settings,
  finalizedAttempts,
  onRefreshPublicData,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [exams, setExams] = useState<Exam[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Create / Edit Exam state
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examTitle, setExamTitle] = useState('');
  const [examDesc, setExamDesc] = useState('');
  const [examGroup, setExamGroup] = useState('');
  const [examDuration, setExamDuration] = useState(20);
  const [examMarksPerQ, setExamMarksPerQ] = useState(1);
  const [examNegMarking, setExamNegMarking] = useState(false);
  const [examNegValue, setExamNegValue] = useState(0.25);
  const [examShuffleQ, setExamShuffleQ] = useState(false);
  const [examShuffleOpt, setExamShuffleOpt] = useState(false);
  const [examWeight, setExamWeight] = useState(1);
  const [examStartAt, setExamStartAt] = useState('');
  const [examEndAt, setExamEndAt] = useState('');
  const [examStatus, setExamStatus] = useState<ExamStatus>('draft');
  const [savingExam, setSavingExam] = useState(false);

  // Admin group filters
  const [manageExamGroupFilter, setManageExamGroupFilter] = useState<string>(ALL_GROUPS_FILTER);
  const [studentGroupFilter, setStudentGroupFilter] = useState<string>(ALL_GROUPS_FILTER);
  const [meritGroupFilter, setMeritGroupFilter] = useState<string>(ALL_GROUPS_FILTER);
  const [overallMeritGroup, setOverallMeritGroup] = useState<string>('');

  // Excel upload state
  const [selectedExamForUpload, setSelectedExamForUpload] = useState('');
  const [excelResult, setExcelResult] = useState<ExcelParseResult | null>(null);
  const [importingExcel, setImportingExcel] = useState(false);

  // Manage Questions state
  const [selectedExamForQ, setSelectedExamForQ] = useState('');
  const [examQuestions, setExamQuestions] = useState<Question[]>([]);
  const [examKey, setExamKey] = useState<ExamKey | null>(null);
  const [editingQId, setEditingQId] = useState<string | null>(null);
  const [qTextBn, setQTextBn] = useState('');
  const [qTextAr, setQTextAr] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctOpt, setCorrectOpt] = useState<OptionKey>('A');
  const [qExplanation, setQExplanation] = useState('');
  const [qReference, setQReference] = useState('');
  const [qMarks, setQMarks] = useState(1);

  // Student search & merit selection
  const [studentSearch, setStudentSearch] = useState('');
  const [meritExamId, setMeritExamId] = useState('');

  // Settings form state
  const [cdTitle, setCdTitle] = useState(settings.countdownTitle);
  const [cdDate, setCdDate] = useState(() => isoToDhakaDatetimeLocal(settings.countdownDate));
  const [minOverallExams, setMinOverallExams] = useState(settings.minExamsForOverall);
  const [aboutText, setAboutText] = useState(settings.aboutText || '');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAdminData = async () => {
    setLoadingAdmin(true);
    try {
      const [allExams, allUsers] = await Promise.all([
        fetchAllExamsAdmin(),
        fetchAllUsersAdmin(),
      ]);
      setExams(allExams);
      setUsers(allUsers);
      if (allExams.length > 0) {
        setSelectedExamForUpload((prev) => prev || allExams[0].examId);
        setSelectedExamForQ((prev) => prev || allExams[0].examId);
        setMeritExamId((prev) => prev || allExams[0].examId);
      }
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'অ্যাডমিন ডাটা লোড ব্যর্থ হয়েছে।',
      });
    } finally {
      setLoadingAdmin(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, []);

  useEffect(() => {
    setCdTitle(settings.countdownTitle);
    setCdDate(isoToDhakaDatetimeLocal(settings.countdownDate));
    setMinOverallExams(settings.minExamsForOverall);
    setAboutText(settings.aboutText || '');
  }, [settings]);

  useEffect(() => {
    if (!selectedExamForQ) return;
    let active = true;
    async function loadQ() {
      try {
        const [qs, key] = await Promise.all([
          fetchQuestionsForExam(selectedExamForQ),
          fetchExamKey(selectedExamForQ),
        ]);
        if (!active) return;
        setExamQuestions(qs);
        setExamKey(key);
      } catch (err) {
        if (!active) return;
        setToast({
          type: 'error',
          text: err instanceof Error ? err.message : 'প্রশ্ন লোড করতে সমস্যা হয়েছে।',
        });
      }
    }
    void loadQ();
    return () => {
      active = false;
    };
  }, [selectedExamForQ]);

  const resetExamForm = () => {
    setEditingExamId(null);
    setExamTitle('');
    setExamDesc('');
    setExamGroup('');
    setExamDuration(20);
    setExamMarksPerQ(1);
    setExamNegMarking(false);
    setExamNegValue(0.25);
    setExamShuffleQ(false);
    setExamShuffleOpt(false);
    setExamWeight(1);
    setExamStartAt('');
    setExamEndAt('');
    setExamStatus('draft');
  };

  const handleEditExam = (ex: Exam) => {
    setEditingExamId(ex.examId);
    setExamTitle(ex.title);
    setExamDesc(ex.description || '');
    setExamGroup(normalizeExamGroup(ex.group));
    setExamDuration(ex.duration);
    setExamMarksPerQ(ex.marksPerQuestion);
    setExamNegMarking(ex.negativeMarking);
    setExamNegValue(ex.negativeMarkValue);
    setExamShuffleQ(ex.shuffleQuestions);
    setExamShuffleOpt(ex.shuffleOptions);
    setExamWeight(ex.weight);
    setExamStartAt(ex.startAt ? ex.startAt.slice(0, 16) : '');
    setExamEndAt(ex.endAt ? ex.endAt.slice(0, 16) : '');
    setExamStatus(ex.status);
    setSection('create-exam');
  };

  const handleSaveExam = async (e: FormEvent) => {
    e.preventDefault();
    const resolvedGroup = examGroup.trim();
    if (!resolvedGroup) {
      setToast({ type: 'error', text: 'অনুগ্রহ করে পরীক্ষার জন্য একটি গ্রুপ নির্বাচন করুন।' });
      return;
    }
    setSavingExam(true);
    setToast(null);
    try {
      const existingExam = editingExamId ? exams.find((x) => x.examId === editingExamId) : null;
      const examId = editingExamId || generateId('exam');
      await saveExamAdmin({
        isNew: !editingExamId,
        exam: {
          examId,
          title: examTitle,
          description: examDesc,
          group: resolvedGroup,
          duration: examDuration,
          totalQuestions: existingExam?.totalQuestions || 0,
          totalMarks: existingExam?.totalMarks || 0,
          marksPerQuestion: examMarksPerQ,
          negativeMarking: examNegMarking,
          negativeMarkValue: examNegMarking ? examNegValue : 0,
          shuffleQuestions: examShuffleQ,
          shuffleOptions: examShuffleOpt,
          startAt: examStartAt ? new Date(examStartAt).toISOString() : '',
          endAt: examEndAt ? new Date(examEndAt).toISOString() : '',
          status: examStatus,
          weight: examWeight,
          createdBy: existingExam?.createdBy || adminUser.uid,
        },
      });
      await loadAdminData();
      await onRefreshPublicData();
      setToast({
        type: 'success',
        text: editingExamId ? 'পরীক্ষার তথ্য আপডেট হয়েছে।' : 'নতুন পরীক্ষা সফলভাবে তৈরি হয়েছে।',
      });
      resetExamForm();
      setSection('manage-exams');
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'পরীক্ষা সংরক্ষণ করা যায়নি।',
      });
    } finally {
      setSavingExam(false);
    }
  };

  const handleTogglePublish = async (ex: Exam) => {
    const nextStatus: ExamStatus = ex.status === 'published' ? 'draft' : 'published';
    try {
      await saveExamAdmin({
        isNew: false,
        exam: { ...ex, status: nextStatus },
      });
      await loadAdminData();
      await onRefreshPublicData();
      setToast({
        type: 'success',
        text: nextStatus === 'published' ? 'পরীক্ষা প্রকাশিত হয়েছে।' : 'পরীক্ষা ড্রাফটে নেওয়া হয়েছে।',
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন করা যায়নি।',
      });
    }
  };

  const handleDeleteExam = async (ex: Exam) => {
    try {
      await deleteExamAdmin(ex.examId);
      await loadAdminData();
      await onRefreshPublicData();
      setToast({ type: 'success', text: `"${ex.title}" মুছে ফেলা হয়েছে।` });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'পরীক্ষা মুছতে সমস্যা হয়েছে।',
      });
    }
  };

  const handleExcelFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetExam = exams.find((x) => x.examId === selectedExamForUpload);
    if (!targetExam) {
      setToast({ type: 'error', text: 'প্রথমে একটি পরীক্ষা নির্বাচন করুন।' });
      return;
    }

    try {
      const existingQs = await fetchQuestionsForExam(targetExam.examId);
      const parsed = await parseExcelQuestionFile(
        file,
        targetExam.marksPerQuestion,
        existingQs.map((q) => q.questionBn || q.question)
      );
      setExcelResult(parsed);
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'এক্সেল ফাইল পড়তে সমস্যা হয়েছে।',
      });
    }
  };

  const handleConfirmExcelImport = async () => {
    if (!excelResult || excelResult.validQuestions.length === 0) return;
    const targetExam = exams.find((x) => x.examId === selectedExamForUpload);
    if (!targetExam) return;

    setImportingExcel(true);
    try {
      const existingQs = await fetchQuestionsForExam(targetExam.examId);
      const count = await batchImportQuestionsAdmin({
        exam: targetExam,
        rows: excelResult.validQuestions,
        startingOrder: existingQs.length,
      });
      await loadAdminData();
      await onRefreshPublicData();
      setExcelResult(null);
      setToast({
        type: 'success',
        text: `সফলভাবে ${count}টি প্রশ্ন "${targetExam.title}" পরীক্ষায় যুক্ত হয়েছে।`,
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'প্রশ্ন ইমপোর্ট করতে সমস্যা হয়েছে।',
      });
    } finally {
      setImportingExcel(false);
    }
  };

  const handleSaveSingleQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const targetExam = exams.find((x) => x.examId === selectedExamForQ);
    if (!targetExam) return;

    try {
      const qId = editingQId || generateId('q');
      const existingQ = editingQId ? examQuestions.find((x) => x.questionId === editingQId) : null;
      await saveQuestionAdmin({
        exam: targetExam,
        question: {
          questionId: qId,
          examId: targetExam.examId,
          order: existingQ ? existingQ.order : examQuestions.length + 1,
          question: qTextBn,
          questionBn: qTextBn,
          questionAr: qTextAr,
          options: { A: optA, B: optB, C: optC, D: optD },
          marks: qMarks,
        },
        keyItem: {
          correctAnswer: correctOpt,
          explanation: qExplanation,
          reference: qReference,
          marks: qMarks,
        },
      });
      const [qs, key] = await Promise.all([
        fetchQuestionsForExam(targetExam.examId),
        fetchExamKey(targetExam.examId),
      ]);
      setExamQuestions(qs);
      setExamKey(key);
      await loadAdminData();
      await onRefreshPublicData();
      setEditingQId(null);
      setQTextBn('');
      setQTextAr('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setQExplanation('');
      setQReference('');
      setToast({ type: 'success', text: 'প্রশ্ন সফলভাবে সংরক্ষিত হয়েছে।' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'প্রশ্ন সংরক্ষণ ব্যর্থ হয়েছে।',
      });
    }
  };

  const handleDeleteQuestion = async (qId: string) => {
    const targetExam = exams.find((x) => x.examId === selectedExamForQ);
    if (!targetExam) return;
    try {
      await deleteQuestionAdmin(targetExam, qId);
      const [qs, key] = await Promise.all([
        fetchQuestionsForExam(targetExam.examId),
        fetchExamKey(targetExam.examId),
      ]);
      setExamQuestions(qs);
      setExamKey(key);
      await loadAdminData();
      await onRefreshPublicData();
      setToast({ type: 'success', text: 'প্রশ্ন মুছে ফেলা হয়েছে।' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'প্রশ্ন মুছতে সমস্যা হয়েছে।',
      });
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await savePlatformSettingsAdmin({
        countdownTitle: cdTitle,
        countdownDate: dhakaDatetimeLocalToIso(cdDate) || settings.countdownDate,
        minExamsForOverall: minOverallExams,
        aboutText,
      });
      await onRefreshPublicData();
      setToast({ type: 'success', text: 'সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে।' });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ করা যায়নি।',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    setToast(null);
    try {
      await seedSampleOlympiadDataAdmin(adminUser.uid);
      await loadAdminData();
      await onRefreshPublicData();
      setToast({
        type: 'success',
        text: '২টি নমুনা পরীক্ষা ও প্রশ্নপত্র সফলভাবে যোগ করা হয়েছে।',
      });
    } catch (err) {
      setToast({
        type: 'error',
        text: err instanceof Error ? err.message : 'নমুনা ডাটা যোগ করতে সমস্যা হয়েছে।',
      });
    } finally {
      setSeeding(false);
    }
  };

  const examGroupOptions = useMemo(() => extractQuizGroups(exams), [exams]);

  const filteredManagedExams = useMemo(
    () => filterExamsByGroup(exams, manageExamGroupFilter),
    [exams, manageExamGroupFilter]
  );

  const meritGroupExams = useMemo(
    () => filterExamsByGroup(exams, meritGroupFilter),
    [exams, meritGroupFilter]
  );

  const activeMeritExamId = useMemo(() => {
    if (meritExamId && meritGroupExams.some((ex) => ex.examId === meritExamId)) {
      return meritExamId;
    }
    return meritGroupExams[0]?.examId || '';
  }, [meritExamId, meritGroupExams]);

  const activeOverallMeritGroup = useMemo(() => {
    if (overallMeritGroup && examGroupOptions.some((g) => g.group === overallMeritGroup)) {
      return overallMeritGroup;
    }
    return examGroupOptions[0]?.group || '';
  }, [overallMeritGroup, examGroupOptions]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return users.filter((u) => {
      const normalizedGroup = normalizeAssignedGroup(u.group);
      const matchesGroup =
        studentGroupFilter === ALL_GROUPS_FILTER || normalizedGroup === studentGroupFilter;
      const matchesQuery =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.institution || '').toLowerCase().includes(q) ||
        normalizedGroup.toLowerCase().includes(q);
      return matchesGroup && matchesQuery;
    });
  }, [users, studentSearch, studentGroupFilter]);

  const examMeritList = useMemo(() => {
    if (!activeMeritExamId) return [];
    const ex = exams.find((x) => x.examId === activeMeritExamId);
    return buildIndividualMeritList(
      finalizedAttempts.filter((a) => a.examId === activeMeritExamId),
      ex?.group
    );
  }, [finalizedAttempts, activeMeritExamId, exams]);

  const overallMeritList = useMemo(
    () =>
      buildOverallMeritList({
        attempts: finalizedAttempts,
        exams,
        minExamsForOverall: settings.minExamsForOverall,
        groupFilter: activeOverallMeritGroup || undefined,
      }),
    [finalizedAttempts, exams, settings.minExamsForOverall, activeOverallMeritGroup]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Admin Sidebar */}
        <aside className="lg:col-span-3 bg-white rounded-2xl border border-[#075B46]/12 p-4 shadow-sm">
          <div className="px-3 pb-3 mb-3 border-b border-[#075B46]/10">
            <p className="text-xs font-medium text-[#075B46]">অ্যাডমিন কন্ট্রোল</p>
            <h2 className="text-base font-bold text-[#063D32] truncate">{adminUser.name}</h2>
          </div>
          <nav aria-label="অ্যাডমিন নেভিগেশন" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setToast(null);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#075B46] text-white font-semibold'
                      : 'text-[#202923]/80 hover:bg-[#F8F8F2]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <section className="lg:col-span-9 space-y-6">
          {toast && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#075B46]" />
              ) : (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {/* 1. Overview */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-[#063D32]">অ্যাডমিন ওভারভিউ</h1>
                  <p className="text-sm text-[#202923]/70 mt-1">
                    প্ল্যাটফর্মের সার্বিক পরীক্ষা, প্রশ্ন ও শিক্ষার্থীদের পরিসংখ্যান
                  </p>
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedSample}
                  className="px-4 py-2.5 rounded-xl bg-[#D6AD55] text-[#063D32] text-sm font-bold hover:bg-[#e0bb69] inline-flex items-center gap-2 shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  <Database className="w-4 h-4" />
                  {seeding ? 'ডাটা যুক্ত হচ্ছে...' : 'নমুনা অলিম্পিয়াড ডাটা যোগ করুন'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                  <p className="text-xs text-[#202923]/65">মোট পরীক্ষা</p>
                  <p className="text-2xl font-bold text-[#063D32] tabular-nums mt-1">
                    {loadingAdmin ? '—' : exams.length}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                  <p className="text-xs text-[#202923]/65">প্রকাশিত পরীক্ষা</p>
                  <p className="text-2xl font-bold text-[#075B46] tabular-nums mt-1">
                    {loadingAdmin ? '—' : exams.filter((e) => e.status === 'published').length}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                  <p className="text-xs text-[#202923]/65">নিবন্ধিত ব্যবহারকারী</p>
                  <p className="text-2xl font-bold text-[#063D32] tabular-nums mt-1">
                    {loadingAdmin ? '—' : users.length}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                  <p className="text-xs text-[#202923]/65">চূড়ান্ত সাবমিশন</p>
                  <p className="text-2xl font-bold text-[#075B46] tabular-nums mt-1">
                    {finalizedAttempts.length}
                  </p>
                </div>
              </div>

              {examGroupOptions.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-3">
                  <h2 className="text-base font-bold text-[#063D32]">গ্রুপভিত্তিক পরীক্ষার সারসংক্ষেপ</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {examGroupOptions.map((g) => {
                      const groupExamIds = new Set(
                        exams
                          .filter((e) => normalizeExamGroup(e.group) === g.group)
                          .map((e) => e.examId)
                      );
                      const groupSubmissions = finalizedAttempts.filter((a) =>
                        groupExamIds.has(a.examId)
                      ).length;
                      return (
                        <div
                          key={g.group}
                          className="rounded-xl bg-[#F8F8F2] border border-[#075B46]/10 p-4"
                        >
                          <p className="text-sm font-bold text-[#063D32]">{g.group}</p>
                          <p className="text-xs text-[#202923]/65 mt-0.5">{g.eligibility}</p>
                          <p className="text-xs font-medium text-[#075B46] tabular-nums mt-1.5">
                            পরীক্ষা: {g.count}টি · সাবমিশন: {groupSubmissions}টি
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. Create / Edit Exam */}
          {section === 'create-exam' && (
            <form
              onSubmit={handleSaveExam}
              className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-5"
            >
              <div className="flex items-center justify-between">
                <h1 className="text-xl sm:text-2xl font-bold text-[#063D32]">
                  {editingExamId ? 'পরীক্ষা সম্পাদনা করুন' : 'নতুন পরীক্ষা তৈরি করুন'}
                </h1>
                {editingExamId && (
                  <button
                    type="button"
                    onClick={resetExamForm}
                    className="text-xs font-semibold text-[#075B46] hover:underline cursor-pointer"
                  >
                    নতুন পরীক্ষা মোডে যান
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="ex-title" className="block text-sm font-medium mb-1">
                    পরীক্ষার শিরোনাম *
                  </label>
                  <input
                    id="ex-title"
                    type="text"
                    required
                    maxLength={180}
                    value={examTitle}
                    onChange={(e) => setExamTitle(e.target.value)}
                    placeholder="যেমন: মডেল টেস্ট ০১ — কিতাবুল ঈমান"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ex-desc" className="block text-sm font-medium mb-1">
                    বিবরণ / সিলেবাস
                  </label>
                  <textarea
                    id="ex-desc"
                    rows={3}
                    maxLength={2000}
                    value={examDesc}
                    onChange={(e) => setExamDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="ex-group" className="block text-sm font-medium mb-1">
                    গ্রুপ / ক্যাটাগরি *
                  </label>
                  <select
                    id="ex-group"
                    required
                    value={examGroup}
                    onChange={(e) => setExamGroup(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm bg-white"
                  >
                    <option value="">গ্রুপ নির্বাচন করুন...</option>
                    {OLYMPIAD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g} — {OLYMPIAD_GROUP_INFO[g].eligibility}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ex-status" className="block text-sm font-medium mb-1">
                    প্রকাশনার অবস্থা
                  </label>
                  <select
                    id="ex-status"
                    value={examStatus}
                    onChange={(e) => setExamStatus(e.target.value as ExamStatus)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm bg-white"
                  >
                    <option value="draft">ড্রাফট (অপ্রকাশিত)</option>
                    <option value="published">প্রকাশিত (Published)</option>
                    <option value="archived">আর্কাইভড</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ex-duration" className="block text-sm font-medium mb-1">
                    সময়সীমা (মিনিট) *
                  </label>
                  <input
                    id="ex-duration"
                    type="number"
                    min={1}
                    max={300}
                    required
                    value={examDuration}
                    onChange={(e) => setExamDuration(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="ex-marks" className="block text-sm font-medium mb-1">
                    প্রতি প্রশ্নের মান *
                  </label>
                  <input
                    id="ex-marks"
                    type="number"
                    step="0.25"
                    min={0.25}
                    max={100}
                    required
                    value={examMarksPerQ}
                    onChange={(e) => setExamMarksPerQ(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="ex-weight" className="block text-sm font-medium mb-1">
                    সামগ্রিক মেরিটে ওয়েট (Weight)
                  </label>
                  <input
                    id="ex-weight"
                    type="number"
                    step="0.1"
                    min={0.1}
                    max={10}
                    value={examWeight}
                    onChange={(e) => setExamWeight(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="ex-neg-val" className="block text-sm font-medium mb-1">
                    নেগেটিভ মার্কিং মান (ভুল উত্তরের জন্য)
                  </label>
                  <input
                    id="ex-neg-val"
                    type="number"
                    step="0.05"
                    min={0}
                    max={50}
                    disabled={!examNegMarking}
                    value={examNegValue}
                    onChange={(e) => setExamNegValue(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm tabular-nums disabled:opacity-50"
                  />
                </div>

                <div>
                  <label htmlFor="ex-start" className="block text-sm font-medium mb-1">
                    শুরুর সময় (ঐচ্ছিক)
                  </label>
                  <input
                    id="ex-start"
                    type="datetime-local"
                    value={examStartAt}
                    onChange={(e) => setExamStartAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="ex-end" className="block text-sm font-medium mb-1">
                    শেষ সময় (ঐচ্ছিক)
                  </label>
                  <input
                    id="ex-end"
                    type="datetime-local"
                    value={examEndAt}
                    onChange={(e) => setExamEndAt(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={examNegMarking}
                    onChange={(e) => setExamNegMarking(e.target.checked)}
                    className="w-4 h-4 accent-[#075B46]"
                  />
                  নেগেটিভ মার্কিং চালু করুন
                </label>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={examShuffleQ}
                    onChange={(e) => setExamShuffleQ(e.target.checked)}
                    className="w-4 h-4 accent-[#075B46]"
                  />
                  প্রশ্ন এলোমেলো (Shuffle) করুন
                </label>
                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={examShuffleOpt}
                    onChange={(e) => setExamShuffleOpt(e.target.checked)}
                    className="w-4 h-4 accent-[#075B46]"
                  />
                  অপশন এলোমেলো (Shuffle) করুন
                </label>
              </div>

              <button
                type="submit"
                disabled={savingExam}
                className="px-6 py-2.5 rounded-xl bg-[#075B46] text-white font-semibold text-sm hover:bg-[#063D32] disabled:opacity-60 cursor-pointer"
              >
                {savingExam ? 'সংরক্ষণ হচ্ছে...' : editingExamId ? 'পরিবর্তন সংরক্ষণ করুন' : 'পরীক্ষা তৈরি করুন'}
              </button>
            </form>
          )}

          {/* 3. Manage Exams */}
          {section === 'manage-exams' && (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#063D32]">পরীক্ষা পরিচালনা</h1>
                <button
                  type="button"
                  onClick={() => {
                    resetExamForm();
                    setSection('create-exam');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#075B46] text-white text-xs sm:text-sm font-semibold self-start sm:self-auto cursor-pointer"
                >
                  + নতুন পরীক্ষা
                </button>
              </div>

              {exams.length > 0 && (
                <div
                  role="group"
                  aria-label="পরীক্ষা গ্রুপ ফিল্টার"
                  className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F8F8F2] rounded-xl border border-[#075B46]/12 w-fit max-w-full"
                >
                  <button
                    type="button"
                    onClick={() => setManageExamGroupFilter(ALL_GROUPS_FILTER)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      manageExamGroupFilter === ALL_GROUPS_FILTER
                        ? 'bg-[#075B46] text-white'
                        : 'text-[#202923]/75 hover:text-[#063D32]'
                    }`}
                  >
                    সকল গ্রুপ ({exams.length})
                  </button>
                  {examGroupOptions.map((g) => (
                    <button
                      key={g.group}
                      type="button"
                      onClick={() => setManageExamGroupFilter(g.group)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        manageExamGroupFilter === g.group
                          ? 'bg-[#075B46] text-white'
                          : 'text-[#202923]/75 hover:text-[#063D32]'
                      }`}
                    >
                      {g.group} ({g.count})
                    </button>
                  ))}
                </div>
              )}

              {filteredManagedExams.length === 0 ? (
                <p className="text-sm text-[#202923]/65 py-6 text-center">
                  কোনো পরীক্ষা তৈরি করা হয়নি।
                </p>
              ) : (
                <div className="divide-y divide-[#075B46]/10">
                  {filteredManagedExams.map((ex) => (
                    <div
                      key={ex.examId}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-xs text-[#075B46] font-medium mb-0.5 flex items-center gap-2">
                          <span>{normalizeExamGroup(ex.group)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {ex.status === 'published'
                              ? 'প্রকাশিত'
                              : ex.status === 'draft'
                              ? 'ড্রাফট'
                              : 'আর্কাইভড'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">ওয়েট: {ex.weight}</span>
                        </div>
                        <h3 className="text-base font-bold text-[#063D32]">{ex.title}</h3>
                        <p className="text-xs text-[#202923]/70 tabular-nums mt-0.5">
                          প্রশ্ন: {ex.totalQuestions}টি · পূর্ণমান: {ex.totalMarks} · সময়: {ex.duration} মি.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePublish(ex)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            ex.status === 'published'
                              ? 'bg-[#F8F8F2] text-[#063D32] border border-[#075B46]/20'
                              : 'bg-[#075B46] text-white'
                          }`}
                        >
                          {ex.status === 'published' ? 'আনপাবলিশ' : 'পাবলিশ করুন'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditExam(ex)}
                          className="px-3 py-1.5 rounded-lg border border-[#075B46]/20 text-xs font-semibold text-[#063D32] cursor-pointer"
                        >
                          সম্পাদনা
                        </button>
                        <button
                          type="button"
                          aria-label={`মুছুন ${ex.title}`}
                          onClick={() => handleDeleteExam(ex)}
                          className="p-2 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. Excel Question Upload */}
          {section === 'upload-questions' && (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-[#063D32]">
                    এক্সেল (.xlsx / .xls) থেকে প্রশ্ন আপলোড
                  </h1>
                  <p className="text-sm text-[#202923]/70 mt-1">
                    বাংলা, আরবি ও ইংরেজি ইউনিকোড (UTF-8) সম্পূর্ণ সমর্থিত
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadSampleExcelTemplate}
                  className="px-4 py-2 rounded-xl border border-[#075B46]/25 text-[#075B46] text-xs sm:text-sm font-semibold hover:bg-[#075B46]/6 inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  নমুনা টেমপ্লেট ডাউনলোড
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="xl-exam" className="block text-sm font-medium mb-1.5">
                    পরীক্ষা নির্বাচন করুন *
                  </label>
                  <select
                    id="xl-exam"
                    value={selectedExamForUpload}
                    onChange={(e) => {
                      setSelectedExamForUpload(e.target.value);
                      setExcelResult(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-white text-sm"
                  >
                    {exams.length === 0 && <option value="">প্রথমে একটি পরীক্ষা তৈরি করুন</option>}
                    {exams.map((ex) => (
                      <option key={ex.examId} value={ex.examId}>
                        {ex.title} — [{normalizeExamGroup(ex.group)}]
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="xl-file" className="block text-sm font-medium mb-1.5">
                    এক্সেল ফাইল নির্বাচন করুন (.xlsx, .xls)
                  </label>
                  <label className="w-full px-4 py-2.5 rounded-xl border border-dashed border-[#075B46]/40 bg-[#F8F8F2] text-sm text-[#063D32] font-medium flex items-center justify-center gap-2 cursor-pointer hover:bg-[#075B46]/6">
                    <Upload className="w-4 h-4" />
                    ফাইল ব্রাউজ করুন
                    <input
                      id="xl-file"
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleExcelFileSelected}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {excelResult && (
                <div className="space-y-4 pt-2 border-t border-[#075B46]/10">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="space-x-4 tabular-nums">
                      <span>মোট সারি: {excelResult.totalRows}</span>
                      <span className="text-[#075B46] font-bold">
                        বৈধ প্রশ্ন: {excelResult.validQuestions.length}টি
                      </span>
                      <span className="text-red-700 font-bold">
                        ত্রুটিপূর্ণ সারি: {excelResult.errors.length}টি
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExcelResult(null)}
                        className="px-4 py-2 rounded-xl border border-[#075B46]/20 text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        বাতিল
                      </button>
                      <button
                        type="button"
                        disabled={importingExcel || excelResult.validQuestions.length === 0}
                        onClick={handleConfirmExcelImport}
                        className="px-5 py-2 rounded-xl bg-[#075B46] text-white text-xs sm:text-sm font-semibold hover:bg-[#063D32] disabled:opacity-50 cursor-pointer"
                      >
                        {importingExcel ? 'ইমপোর্ট হচ্ছে...' : 'ইমপোর্ট নিশ্চিত করুন'}
                      </button>
                    </div>
                  </div>

                  {excelResult.errors.length > 0 && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-4 space-y-2 max-h-52 overflow-y-auto">
                      <h3 className="text-sm font-bold text-red-900">ত্রুটিপূর্ণ সারির তালিকা:</h3>
                      {excelResult.errors.map((err) => (
                        <p key={err.rowNumber} className="text-xs text-red-800">
                          <strong>Row {err.rowNumber}:</strong> {err.messages.join(' · ')}
                        </p>
                      ))}
                    </div>
                  )}

                  {excelResult.validQuestions.length > 0 && (
                    <div className="overflow-x-auto max-h-80 border border-[#075B46]/12 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs sm:text-sm">
                        <thead className="bg-[#F8F8F2] border-b border-[#075B46]/12">
                          <tr>
                            <th className="py-2.5 px-3">Row</th>
                            <th className="py-2.5 px-3">প্রশ্ন</th>
                            <th className="py-2.5 px-3">সঠিক উত্তর</th>
                            <th className="py-2.5 px-3 text-right">মান</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#075B46]/8">
                          {excelResult.validQuestions.map((q) => (
                            <tr key={q.rowNumber}>
                              <td className="py-2.5 px-3 tabular-nums">{q.rowNumber}</td>
                              <td className="py-2.5 px-3">
                                {q.questionAr && (
                                  <span className="block font-arabic text-base text-[#063D32]">
                                    {q.questionAr}
                                  </span>
                                )}
                                <span>{q.questionBn}</span>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-[#075B46]">
                                {q.correctAnswer} ({q.options[q.correctAnswer]})
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums">{q.marks}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. Manage Questions Manually */}
          {section === 'manage-questions' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h1 className="text-xl font-bold text-[#063D32]">প্রশ্ন যোগ ও সম্পাদনা</h1>
                  <select
                    aria-label="প্রশ্নের জন্য পরীক্ষা নির্বাচন"
                    value={selectedExamForQ}
                    onChange={(e) => setSelectedExamForQ(e.target.value)}
                    className="sm:w-72 px-3.5 py-2 rounded-xl border border-[#075B46]/20 bg-[#F8F8F2] text-sm"
                  >
                    {exams.map((ex) => (
                      <option key={ex.examId} value={ex.examId}>
                        {ex.title} — [{normalizeExamGroup(ex.group)}]
                      </option>
                    ))}
                  </select>
                </div>

                <form onSubmit={handleSaveSingleQuestion} className="space-y-4 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="q-bn" className="block text-sm font-medium mb-1">
                        মূল প্রশ্ন (বাংলা / ইংরেজি) *
                      </label>
                      <textarea
                        id="q-bn"
                        rows={2}
                        required
                        value={qTextBn}
                        onChange={(e) => setQTextBn(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="q-ar" className="block text-sm font-medium mb-1">
                        আরবি হাদিস পাঠ (ঐচ্ছিক, RTL)
                      </label>
                      <textarea
                        id="q-ar"
                        rows={2}
                        dir="rtl"
                        value={qTextAr}
                        onChange={(e) => setQTextAr(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-[#075B46]/20 font-arabic text-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-a" className="block text-xs font-semibold mb-1">
                        অপশন A *
                      </label>
                      <input
                        id="q-a"
                        type="text"
                        required
                        value={optA}
                        onChange={(e) => setOptA(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-b" className="block text-xs font-semibold mb-1">
                        অপশন B *
                      </label>
                      <input
                        id="q-b"
                        type="text"
                        required
                        value={optB}
                        onChange={(e) => setOptB(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-c" className="block text-xs font-semibold mb-1">
                        অপশন C *
                      </label>
                      <input
                        id="q-c"
                        type="text"
                        required
                        value={optC}
                        onChange={(e) => setOptC(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-d" className="block text-xs font-semibold mb-1">
                        অপশন D *
                      </label>
                      <input
                        id="q-d"
                        type="text"
                        required
                        value={optD}
                        onChange={(e) => setOptD(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-correct" className="block text-xs font-semibold mb-1">
                        সঠিক উত্তর *
                      </label>
                      <select
                        id="q-correct"
                        value={correctOpt}
                        onChange={(e) => setCorrectOpt(e.target.value as OptionKey)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm bg-white"
                      >
                        <option value="A">A</option>
                        <option value="B">B</option>
                        <option value="C">C</option>
                        <option value="D">D</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="q-marks" className="block text-xs font-semibold mb-1">
                        নম্বর
                      </label>
                      <input
                        id="q-marks"
                        type="number"
                        step="0.25"
                        min={0.25}
                        max={100}
                        value={qMarks}
                        onChange={(e) => setQMarks(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-ref" className="block text-xs font-semibold mb-1">
                        হাদিস রেফারেন্স (ঐচ্ছিক)
                      </label>
                      <input
                        id="q-ref"
                        type="text"
                        value={qReference}
                        onChange={(e) => setQReference(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="q-exp" className="block text-xs font-semibold mb-1">
                        ব্যাখ্যা (ঐচ্ছিক)
                      </label>
                      <input
                        id="q-exp"
                        type="text"
                        value={qExplanation}
                        onChange={(e) => setQExplanation(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#075B46]/20 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#075B46] text-white text-sm font-semibold cursor-pointer"
                    >
                      {editingQId ? 'প্রশ্ন আপডেট করুন' : 'প্রশ্ন যোগ করুন'}
                    </button>
                    {editingQId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQId(null);
                          setQTextBn('');
                          setQTextAr('');
                          setOptA('');
                          setOptB('');
                          setOptC('');
                          setOptD('');
                          setQExplanation('');
                          setQReference('');
                        }}
                        className="px-4 py-2.5 rounded-xl border border-[#075B46]/20 text-sm cursor-pointer"
                      >
                        বাতিল
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-3">
                <h2 className="text-lg font-bold text-[#063D32]">
                  প্রশ্ন তালিকা ({examQuestions.length}টি)
                </h2>
                {examQuestions.length === 0 ? (
                  <p className="text-sm text-[#202923]/65">এই পরীক্ষায় এখনো কোনো প্রশ্ন নেই।</p>
                ) : (
                  <div className="divide-y divide-[#075B46]/10">
                    {examQuestions.map((q, idx) => {
                      const k = examKey?.items?.[q.questionId];
                      return (
                        <div key={q.questionId} className="py-4 flex items-start justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-[#075B46] tabular-nums">
                              #{idx + 1} · মান: {q.marks} · সঠিক উত্তর: {k?.correctAnswer || '—'}
                            </p>
                            {q.questionAr && (
                              <p className="font-arabic text-lg text-[#063D32]">{q.questionAr}</p>
                            )}
                            <p className="text-sm font-semibold text-[#202923]">
                              {q.questionBn || q.question}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              aria-label={`প্রশ্ন ${idx + 1} সম্পাদনা`}
                              onClick={() => {
                                setEditingQId(q.questionId);
                                setQTextBn(q.questionBn || q.question);
                                setQTextAr(q.questionAr || '');
                                setOptA(q.options.A);
                                setOptB(q.options.B);
                                setOptC(q.options.C);
                                setOptD(q.options.D);
                                setCorrectOpt(k?.correctAnswer || 'A');
                                setQExplanation(k?.explanation || '');
                                setQReference(k?.reference || '');
                                setQMarks(q.marks);
                              }}
                              className="px-3 py-1.5 rounded-lg border border-[#075B46]/20 text-xs font-semibold cursor-pointer"
                            >
                              এডিট
                            </button>
                            <button
                              type="button"
                              aria-label={`প্রশ্ন ${idx + 1} মুছুন`}
                              onClick={() => handleDeleteQuestion(q.questionId)}
                              className="p-2 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. Student List */}
          {section === 'students' && (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#063D32]">নিবন্ধিত শিক্ষার্থী তালিকা</h1>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="শিক্ষার্থী গ্রুপ ফিল্টার"
                    value={studentGroupFilter}
                    onChange={(e) => setStudentGroupFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#075B46]/20 text-xs sm:text-sm bg-[#F8F8F2]"
                  >
                    <option value={ALL_GROUPS_FILTER}>সকল গ্রুপ ({users.length})</option>
                    {OLYMPIAD_GROUPS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="নাম, ইমেইল বা প্রতিষ্ঠান..."
                    className="sm:w-64 px-3.5 py-2 rounded-xl border border-[#075B46]/20 text-sm bg-[#F8F8F2]"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#075B46]/12 text-xs text-[#202923]/65">
                      <th className="py-3 pr-4">নাম</th>
                      <th className="py-3 px-4">গ্রুপ</th>
                      <th className="py-3 px-4">ইমেইল</th>
                      <th className="py-3 px-4">প্রতিষ্ঠান</th>
                      <th className="py-3 pl-4 text-right">ভূমিকা</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#075B46]/8">
                    {filteredStudents.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 pr-4 font-semibold text-[#063D32]">{u.name}</td>
                        <td className="py-3 px-4 text-xs font-medium text-[#075B46]">
                          {normalizeAssignedGroup(u.group) || 'নির্ধারিত নয়'}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono">{u.email}</td>
                        <td className="py-3 px-4 text-[#202923]/75">{u.institution || '—'}</td>
                        <td className="py-3 pl-4 text-right text-xs font-semibold text-[#075B46]">
                          {u.role === 'admin' ? 'Admin' : 'Student'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. Exam Merit Lists Inspector */}
          {section === 'exam-merits' && (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-[#063D32]">পরীক্ষাভিত্তিক মেরিট তালিকা</h1>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="পরীক্ষার গ্রুপ নির্বাচন"
                    value={meritGroupFilter}
                    onChange={(e) => setMeritGroupFilter(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-[#075B46]/20 bg-[#F8F8F2] text-xs sm:text-sm"
                  >
                    <option value={ALL_GROUPS_FILTER}>সকল গ্রুপ</option>
                    {examGroupOptions.map((g) => (
                      <option key={g.group} value={g.group}>
                        {g.group}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="মেরিট তালিকার পরীক্ষা নির্বাচন"
                    value={activeMeritExamId}
                    onChange={(e) => setMeritExamId(e.target.value)}
                    className="sm:w-72 px-3.5 py-2 rounded-xl border border-[#075B46]/20 bg-[#F8F8F2] text-sm"
                  >
                    {meritGroupExams.map((ex) => (
                      <option key={ex.examId} value={ex.examId}>
                        {ex.title} — [{normalizeExamGroup(ex.group)}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#075B46]/12 text-xs text-[#202923]/65">
                      <th className="py-3 pr-3">Rank</th>
                      <th className="py-3 px-3">শিক্ষার্থী</th>
                      <th className="py-3 px-3">গ্রুপ</th>
                      <th className="py-3 px-3 text-right">স্কোর</th>
                      <th className="py-3 px-3 text-right">শতাংশ</th>
                      <th className="py-3 px-3 text-right">সময়</th>
                      <th className="py-3 pl-3 text-right">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#075B46]/8">
                    {examMeritList.map((row) => (
                      <tr key={row.attemptId}>
                        <td className="py-3 pr-3 font-bold text-[#075B46] tabular-nums">#{row.rank}</td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-[#063D32]">{row.studentName}</span>
                          {row.institution && (
                            <span className="block text-xs text-[#202923]/65">{row.institution}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-[#075B46]">
                          {row.group || '—'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums">
                          {row.score} / {row.totalMarks}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold">
                          {row.percentage.toFixed(2)}%
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-xs">
                          {formatDurationBengali(row.durationSeconds)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteAttemptAdmin(row.attemptId);
                              await onRefreshPublicData();
                              setToast({ type: 'success', text: 'অ্যাটেম্পট মুছে ফেলা হয়েছে।' });
                            }}
                            className="text-xs text-red-700 hover:underline cursor-pointer"
                          >
                            রিসেট
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 8. Overall Merit Inspector (Group-Wise) */}
          {section === 'overall-merit' && (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#063D32]">সামগ্রিক মেরিট বিশ্লেষণ</h1>
                  <p className="text-xs text-[#202923]/70 mt-1">
                    {activeOverallMeritGroup ? `${activeOverallMeritGroup} · ` : ''}
                    ন্যূনতম {settings.minExamsForOverall}টি পরীক্ষায় অংশগ্রহণকারী শিক্ষার্থীরা র‍্যাঙ্কিংয়ে অন্তর্ভুক্ত হন
                  </p>
                </div>
                {examGroupOptions.length > 0 && (
                  <div
                    role="group"
                    aria-label="সামগ্রিক মেরিট গ্রুপ নির্বাচন"
                    className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F8F8F2] rounded-xl border border-[#075B46]/12"
                  >
                    {examGroupOptions.map((g) => (
                      <button
                        key={g.group}
                        type="button"
                        onClick={() => setOverallMeritGroup(g.group)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                          activeOverallMeritGroup === g.group
                            ? 'bg-[#075B46] text-white'
                            : 'text-[#202923]/75 hover:text-[#063D32]'
                        }`}
                      >
                        {g.group}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#075B46]/12 text-xs text-[#202923]/65">
                      <th className="py-3 pr-3">Rank</th>
                      <th className="py-3 px-3">শিক্ষার্থী</th>
                      <th className="py-3 px-3">গ্রুপ</th>
                      <th className="py-3 px-3">পরীক্ষাভিত্তিক হিসাব</th>
                      <th className="py-3 pl-3 text-right">ওয়েটেড গড়</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#075B46]/8">
                    {overallMeritList.map((row) => (
                      <tr key={row.studentId}>
                        <td className="py-3 pr-3 font-bold text-[#075B46] tabular-nums">
                          {row.rank ? `#${row.rank}` : 'Unranked'}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#063D32]">
                          {row.studentName}
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-[#075B46]">
                          {row.group || activeOverallMeritGroup || '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#202923]/75">
                          {row.examBreakdown
                            .map((b) => `${b.examTitle}: ${b.percentage}% (×${b.weight})`)
                            .join(' · ')}
                        </td>
                        <td className="py-3 pl-3 text-right font-bold text-[#075B46] tabular-nums">
                          {row.overallScore.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 9. Countdown Settings */}
          {section === 'countdown' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-5"
            >
              <h1 className="text-xl font-bold text-[#063D32]">কাউন্টডাউন সেটিংস</h1>
              <div>
                <label htmlFor="cd-title" className="block text-sm font-medium mb-1">
                  আসন্ন পরীক্ষার শিরোনাম *
                </label>
                <input
                  id="cd-title"
                  type="text"
                  required
                  maxLength={180}
                  value={cdTitle}
                  onChange={(e) => setCdTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cd-date" className="block text-sm font-medium mb-1">
                  পরীক্ষার তারিখ ও সময় (বাংলাদেশ সময়) *
                </label>
                <input
                  id="cd-date"
                  type="datetime-local"
                  required
                  value={cdDate}
                  onChange={(e) => setCdDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-6 py-2.5 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] cursor-pointer"
              >
                {savingSettings ? 'সংরক্ষণ হচ্ছে...' : 'কাউন্টডাউন আপডেট করুন'}
              </button>
            </form>
          )}

          {/* 10. System Settings */}
          {section === 'settings' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm space-y-5"
            >
              <h1 className="text-xl font-bold text-[#063D32]">সামগ্রিক র‍্যাঙ্কিং ও প্ল্যাটফর্ম সেটিংস</h1>
              <div>
                <label htmlFor="min-exams" className="block text-sm font-medium mb-1">
                  সামগ্রিক মেরিট তালিকায় র‍্যাঙ্কিংয়ের জন্য ন্যূনতম সম্পন্ন পরীক্ষা *
                </label>
                <input
                  id="min-exams"
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={minOverallExams}
                  onChange={(e) => setMinOverallExams(Number(e.target.value))}
                  className="w-40 px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="about-txt" className="block text-sm font-medium mb-1">
                  প্ল্যাটফর্ম পরিচিতি (About Text)
                </label>
                <textarea
                  id="about-txt"
                  rows={4}
                  maxLength={3000}
                  value={aboutText}
                  onChange={(e) => setAboutText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-6 py-2.5 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] cursor-pointer"
              >
                {savingSettings ? 'সংরক্ষণ হচ্ছে...' : 'সেটিংস সংরক্ষণ করুন'}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

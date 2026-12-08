import { Award, BookOpen, CheckCircle2, Clock, LogOut, Settings, Trophy } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { updateOwnStudentProfile } from '../services/firestoreService';
import {
  OLYMPIAD_GROUPS,
  OLYMPIAD_GROUP_INFO,
  type Attempt,
  type Exam,
  type PlatformSettings,
  type UserProfile,
} from '../types';
import {
  ALL_GROUPS_FILTER,
  extractQuizGroups,
  filterExamsByGroup,
  groupExamsByGroup,
  normalizeAssignedGroup,
  normalizeExamGroup,
} from '../utils/examFilter';
import { buildOverallMeritList, formatDurationBengali } from '../utils/scoring';
import { CountdownWidget } from './CountdownWidget';
import type { AppView } from './Navbar';

interface StudentDashboardProps {
  user: UserProfile;
  isAdmin: boolean;
  exams: Exam[];
  myAttempts: Attempt[];
  finalizedAttempts: Attempt[];
  settings: PlatformSettings;
  onStartExam: (exam: Exam) => void;
  onViewResult: (exam: Exam, attempt: Attempt) => void;
  onNavigate: (view: AppView) => void;
  onProfileUpdated: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function StudentDashboard({
  user,
  isAdmin,
  exams,
  myAttempts,
  finalizedAttempts,
  settings,
  onStartExam,
  onViewResult,
  onNavigate,
  onProfileUpdated,
  onSignOut,
}: StudentDashboardProps) {
  const userGroup = normalizeAssignedGroup(user.group);
  const [editingProfile, setEditingProfile] = useState(false);
  const [nameInput, setNameInput] = useState(user.name);
  const [instInput, setInstInput] = useState(user.institution || '');
  const [groupInput, setGroupInput] = useState<string>(userGroup);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>(userGroup || ALL_GROUPS_FILTER);

  const groupOptions = useMemo(() => extractQuizGroups(exams), [exams]);

  const activeGroup = useMemo(() => {
    if (selectedGroup === ALL_GROUPS_FILTER) return ALL_GROUPS_FILTER;
    return groupOptions.some((g) => g.group === selectedGroup)
      ? selectedGroup
      : ALL_GROUPS_FILTER;
  }, [groupOptions, selectedGroup]);

  const filteredExams = useMemo(
    () => filterExamsByGroup(exams, activeGroup),
    [exams, activeGroup]
  );

  const groupedSections = useMemo(
    () =>
      groupExamsByGroup(filteredExams, {
        includeEmptyGroups: exams.length > 0,
        selectedGroup: activeGroup,
      }),
    [filteredExams, exams.length, activeGroup]
  );

  const finalizedMyAttempts = myAttempts.filter((a) => a.status === 'finalized');
  const attemptByExam = new Map<string, Attempt>();
  myAttempts.forEach((a) => attemptByExam.set(a.examId, a));

  const avgPercentage =
    finalizedMyAttempts.length > 0
      ? finalizedMyAttempts.reduce((acc, a) => acc + a.percentage, 0) / finalizedMyAttempts.length
      : 0;

  const rankingGroup = useMemo(() => {
    if (userGroup && groupOptions.some((g) => g.group === userGroup)) {
      return userGroup;
    }
    const firstAttemptExam = finalizedMyAttempts
      .map((att) => exams.find((ex) => ex.examId === att.examId))
      .find(Boolean);
    return firstAttemptExam ? normalizeExamGroup(firstAttemptExam.group) : groupOptions[0]?.group || '';
  }, [userGroup, groupOptions, finalizedMyAttempts, exams]);

  const myGroupOverall = useMemo(() => {
    const overall = buildOverallMeritList({
      attempts: finalizedAttempts,
      exams,
      minExamsForOverall: settings.minExamsForOverall,
      groupFilter: rankingGroup || undefined,
    });
    return overall.find((r) => r.studentId === user.uid);
  }, [finalizedAttempts, exams, settings.minExamsForOverall, rankingGroup, user.uid]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg('');
    try {
      await updateOwnStudentProfile(user.uid, nameInput, instInput, groupInput);
      await onProfileUpdated();
      if (groupInput) {
        setSelectedGroup(groupInput);
      }
      setEditingProfile(false);
      setProfileMsg('প্রোফাইল সফলভাবে হালনাগাদ হয়েছে।');
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'প্রোফাইল সংরক্ষণে ত্রুটি হয়েছে।');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Greeting Header */}
      <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#075B46] mb-1">
            শিক্ষার্থী ড্যাশবোর্ড {userGroup ? `· ${userGroup}` : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#063D32]">
            আসসালামু আলাইকুম, {user.name}
          </h1>
          <p className="text-sm text-[#202923]/70 mt-1">
            {userGroup ? `${userGroup} · ` : 'গ্রুপ নির্ধারিত নয় · '}
            {user.institution ? `${user.institution} · ` : ''}
            {user.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-4 py-2 rounded-xl bg-[#D6AD55] text-[#063D32] text-sm font-bold hover:bg-[#e0bb69] transition-colors cursor-pointer"
            >
              অ্যাডমিন প্যানেল
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setNameInput(user.name);
              setInstInput(user.institution || '');
              setGroupInput(userGroup);
              setEditingProfile((prev) => !prev);
            }}
            className="px-4 py-2 rounded-xl border border-[#075B46]/20 text-[#063D32] text-sm font-semibold hover:bg-[#F8F8F2] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            প্রোফাইল
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="px-4 py-2 rounded-xl border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            লগআউট
          </button>
        </div>
      </div>

      {!userGroup && !editingProfile && !isAdmin && (
        <div className="rounded-2xl bg-[#D6AD55]/18 border border-[#D6AD55]/50 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#063D32]">
            আপনার প্রোফাইলে এখনো অলিম্পিয়াড গ্রুপ নির্ধারণ করা হয়নি। সঠিক গ্রুপের কুইজ ও মেরিট লিস্ট দেখতে গ্রুপ নির্বাচন করুন।
          </p>
          <button
            type="button"
            onClick={() => {
              setNameInput(user.name);
              setInstInput(user.institution || '');
              setGroupInput(userGroup);
              setEditingProfile(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#075B46] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            গ্রুপ নির্বাচন করুন
          </button>
        </div>
      )}

      {profileMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-900">
          {profileMsg}
        </div>
      )}

      {editingProfile && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-[#075B46]/15 p-6 shadow-sm space-y-4"
        >
          <h2 className="text-lg font-bold text-[#063D32]">প্রোফাইল তথ্য হালনাগাদ</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-medium mb-1">
                পূর্ণ নাম *
              </label>
              <input
                id="prof-name"
                type="text"
                required
                maxLength={120}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#075B46]/20 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-inst" className="block text-sm font-medium mb-1">
                শিক্ষা প্রতিষ্ঠান
              </label>
              <input
                id="prof-inst"
                type="text"
                maxLength={160}
                value={instInput}
                onChange={(e) => setInstInput(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#075B46]/20 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-group" className="block text-sm font-medium mb-1">
                অলিম্পিয়াড গ্রুপ *
              </label>
              <select
                id="prof-group"
                required={!isAdmin}
                value={groupInput}
                onChange={(e) => setGroupInput(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#075B46]/20 text-sm bg-white"
              >
                <option value="">গ্রুপ নির্বাচন করুন...</option>
                {OLYMPIAD_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g} — {OLYMPIAD_GROUP_INFO[g].eligibility}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] disabled:opacity-60 cursor-pointer"
            >
              {savingProfile ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
            </button>
            <button
              type="button"
              onClick={() => setEditingProfile(false)}
              className="px-4 py-2 rounded-xl border border-[#075B46]/20 text-sm font-medium cursor-pointer"
            >
              বাতিল
            </button>
          </div>
        </form>
      )}

      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
          <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">মোট অংশগ্রহণকৃত কুইজ</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#063D32] tabular-nums">
            {finalizedMyAttempts.length}টি
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
          <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">গড় নম্বর</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#075B46] tabular-nums">
            {avgPercentage.toFixed(1)}%
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
          <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">
            গ্রুপভিত্তিক মেরিট অবস্থান
          </p>
          <p className="text-2xl sm:text-3xl font-bold text-[#063D32] tabular-nums">
            {myGroupOverall?.rank ? `#${myGroupOverall.rank}` : 'অবস্থান নির্ধারিত নয়'}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
          <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">গ্রুপ ওয়েটেড পয়েন্ট</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#075B46] tabular-nums">
            {myGroupOverall ? `${myGroupOverall.overallScore.toFixed(2)}%` : '0.00%'}
          </p>
        </div>
      </div>

      {/* Upcoming Examination + My Group Ranking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <CountdownWidget
            title={settings.countdownTitle}
            targetDateIso={settings.countdownDate}
            compact
          />
        </div>
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-9 h-9 rounded-xl bg-[#D6AD55]/20 text-[#063D32] flex items-center justify-center">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#063D32]">আমার গ্রুপ র‍্যাঙ্কিং</h2>
                {rankingGroup && (
                  <p className="text-xs font-medium text-[#075B46]">{rankingGroup}</p>
                )}
              </div>
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between py-1.5 border-b border-[#075B46]/8">
                <dt className="text-[#202923]/70">গ্রুপের বর্তমান অবস্থান</dt>
                <dd className="font-bold text-[#075B46] tabular-nums">
                  {myGroupOverall?.rank ? `#${myGroupOverall.rank}` : 'অবস্থান নির্ধারিত নয়'}
                </dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#075B46]/8">
                <dt className="text-[#202923]/70">গ্রুপ পয়েন্ট (ওয়েটেড গড়)</dt>
                <dd className="font-bold text-[#063D32] tabular-nums">
                  {myGroupOverall ? `${myGroupOverall.overallScore.toFixed(2)}%` : '০.০০%'}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[#202923]/70">গ্রুপে সম্পন্ন পরীক্ষা</dt>
                <dd className="font-bold text-[#063D32] tabular-nums">
                  {myGroupOverall?.examsCompleted ?? 0}টি (ন্যূনতম: {settings.minExamsForOverall}টি)
                </dd>
              </div>
            </dl>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('merit')}
            className="mt-5 w-full py-2.5 px-4 rounded-xl border border-[#075B46]/25 text-[#075B46] text-sm font-semibold hover:bg-[#075B46]/6 transition-colors cursor-pointer"
          >
            গ্রুপভিত্তিক মেরিট লিস্ট দেখুন
          </button>
        </div>
      </div>

      {/* Available Quizzes (Separated Group-Wise) */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-[#063D32]">উপলব্ধ কুইজসমূহ</h2>
          {exams.length > 0 && (
            <div
              role="group"
              aria-label="গ্রুপ অনুযায়ী উপলব্ধ কুইজ ফিল্টার"
              className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white rounded-xl border border-[#075B46]/12 w-fit max-w-full"
            >
              <button
                type="button"
                aria-pressed={activeGroup === ALL_GROUPS_FILTER}
                onClick={() => setSelectedGroup(ALL_GROUPS_FILTER)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  activeGroup === ALL_GROUPS_FILTER
                    ? 'bg-[#075B46] text-white'
                    : 'text-[#202923]/75 hover:text-[#063D32] hover:bg-[#F8F8F2]'
                }`}
              >
                সকল গ্রুপ ({exams.length})
              </button>
              {groupOptions.map((item) => {
                const isSelected = activeGroup === item.group;
                return (
                  <button
                    key={item.group}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedGroup(item.group)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                      isSelected
                        ? 'bg-[#075B46] text-white'
                        : 'text-[#202923]/75 hover:text-[#063D32] hover:bg-[#F8F8F2]'
                    }`}
                  >
                    {item.group} ({item.count})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {exams.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#075B46]/12 p-8 text-center text-sm text-[#202923]/70">
            বর্তমানে কোনো প্রকাশিত কুইজ নেই।
          </div>
        ) : (
          <div className="space-y-8">
            {groupedSections.map((groupBlock) => (
              <div key={groupBlock.group} className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 pb-2 border-b border-[#075B46]/12">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-[#063D32]">
                      {groupBlock.group}
                    </h3>
                    <p className="text-xs text-[#202923]/70">যোগ্যতা: {groupBlock.eligibility}</p>
                  </div>
                  <span className="text-xs font-medium text-[#075B46] tabular-nums">
                    {groupBlock.exams.length}টি কুইজ
                  </span>
                </div>
                {groupBlock.exams.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#075B46]/10 p-6 text-center text-sm text-[#202923]/65">
                    {groupBlock.group}-এ এখনো কোনো কুইজ প্রকাশিত হয়নি।
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {groupBlock.exams.map((exam) => {
                      const attempt = attemptByExam.get(exam.examId);
                      const isCompleted = attempt?.status === 'finalized';

                      return (
                        <article
                          key={exam.examId}
                          className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm flex flex-col justify-between"
                        >
                          <div>
                            <div className="text-xs font-medium text-[#075B46] mb-1.5 flex items-center gap-2">
                              <span>{normalizeExamGroup(exam.group)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{isCompleted ? 'সম্পন্ন' : 'অংশগ্রহণের জন্য উন্মুক্ত'}</span>
                            </div>
                          <h4 className="text-lg font-bold text-[#063D32] mb-2">{exam.title}</h4>
                          <div className="text-xs text-[#202923]/75 flex items-center gap-3 tabular-nums mb-4">
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="w-3.5 h-3.5 text-[#075B46]" />
                              {exam.totalQuestions} প্রশ্ন
                            </span>
                            <span>পূর্ণমান: {exam.totalMarks}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-[#075B46]" />
                              {exam.duration} মি.
                            </span>
                          </div>
                        </div>

                        {isCompleted && attempt ? (
                          <div className="space-y-2.5 pt-3 border-t border-[#075B46]/10">
                            <div className="flex items-center justify-between text-xs font-semibold text-[#075B46]">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="w-4 h-4" />
                                প্রাপ্ত নম্বর: {attempt.score} / {attempt.totalMarks}
                              </span>
                              <span className="tabular-nums">{attempt.percentage.toFixed(1)}%</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onViewResult(exam, attempt)}
                              className="w-full py-2 px-4 rounded-xl border border-[#075B46]/25 text-[#075B46] text-sm font-semibold hover:bg-[#075B46]/6 transition-colors cursor-pointer"
                            >
                              ফলাফল ও উত্তরপত্র দেখুন
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onStartExam(exam)}
                            className="w-full py-2.5 px-4 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] transition-colors cursor-pointer"
                          >
                            {attempt?.status === 'in_progress'
                              ? 'চলমান পরীক্ষা চালিয়ে যান'
                              : 'পরীক্ষা শুরু করুন'}
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Results Table */}
      <section className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm">
        <div className="flex items-center gap-2.5 mb-5">
          <Award className="w-5 h-5 text-[#075B46]" />
          <h2 className="text-xl font-bold text-[#063D32]">আমার পূর্ববর্তী পরীক্ষার ফলাফল</h2>
        </div>

        {finalizedMyAttempts.length === 0 ? (
          <p className="text-sm text-[#202923]/65 py-6 text-center bg-[#F8F8F2] rounded-xl">
            আপনি এখনো কোনো পরীক্ষা সম্পন্ন করেননি। ওপরের তালিকা থেকে একটি কুইজে অংশগ্রহণ করুন।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#075B46]/12 text-xs font-semibold text-[#202923]/65">
                  <th className="py-3 pr-4">পরীক্ষার নাম</th>
                  <th className="py-3 px-3">গ্রুপ</th>
                  <th className="py-3 px-3 text-right">স্কোর</th>
                  <th className="py-3 px-3 text-right">শতাংশ</th>
                  <th className="py-3 px-3 text-right">সঠিক / ভুল</th>
                  <th className="py-3 px-3 text-right">সময়</th>
                  <th className="py-3 pl-3 text-right">বিস্তারিত</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#075B46]/8 text-sm">
                {finalizedMyAttempts.map((att) => {
                  const matchedExam = exams.find((e) => e.examId === att.examId);
                  return (
                    <tr key={att.attemptId} className="hover:bg-[#F8F8F2]/60">
                      <td className="py-3.5 pr-4 font-semibold text-[#063D32]">
                        {att.examTitle}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium text-[#075B46]">
                        {normalizeExamGroup(matchedExam?.group || att.examGroup)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-medium">
                        {att.score} / {att.totalMarks}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums font-bold text-[#075B46]">
                        {att.percentage.toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-xs text-[#202923]/75">
                        {att.correctCount} সঠিক · {att.wrongCount} ভুল
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-xs text-[#202923]/75">
                        {formatDurationBengali(att.durationSeconds)}
                      </td>
                      <td className="py-3.5 pl-3 text-right">
                        {matchedExam ? (
                          <button
                            type="button"
                            onClick={() => onViewResult(matchedExam, att)}
                            className="text-xs font-semibold text-[#075B46] hover:underline cursor-pointer"
                          >
                            পর্যালোচনা
                          </button>
                        ) : (
                          <span className="text-xs text-[#202923]/45">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

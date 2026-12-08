import { ArrowRight, Award, BookOpenCheck, Clock, ExternalLink, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Attempt, Exam, PlatformSettings } from '../types';
import {
  ALL_GROUPS_FILTER,
  extractQuizGroups,
  filterExamsByGroup,
  getGroupEligibility,
  groupExamsByGroup,
  normalizeExamGroup,
} from '../utils/examFilter';
import { buildOverallMeritList } from '../utils/scoring';
import { CountdownWidget } from './CountdownWidget';
import type { AppView } from './Navbar';

interface HomePageProps {
  settings: PlatformSettings;
  stats: {
    registeredStudents: number;
    publishedQuizzes: number;
    completedExams: number;
    participatingStudents: number;
  };
  exams: Exam[];
  finalizedAttempts: Attempt[];
  loading: boolean;
  onStartQuiz: (exam: Exam) => void;
  onNavigate: (view: AppView) => void;
  focusSection?: 'home' | 'quizzes' | 'about';
}

function renderExamCard(exam: Exam, onStartQuiz: (exam: Exam) => void) {
  const now = Date.now();
  const startMs = exam.startAt ? Date.parse(exam.startAt) : 0;
  const endMs = exam.endAt ? Date.parse(exam.endAt) : 0;
  let scheduleStatus = 'চলমান';
  if (startMs && now < startMs) scheduleStatus = 'আসন্ন';
  else if (endMs && now > endMs) scheduleStatus = 'সময় শেষ';

  return (
    <article
      key={exam.examId}
      className="bg-white rounded-2xl border border-[#075B46]/12 p-6 shadow-sm hover:border-[#075B46]/35 transition-colors flex flex-col justify-between"
    >
      <div>
        <div className="text-xs font-medium text-[#075B46] mb-2 flex items-center gap-2 flex-wrap">
          <span>{normalizeExamGroup(exam.group)}</span>
          <span aria-hidden="true">·</span>
          <span>{scheduleStatus}</span>
        </div>
        <h3 className="text-lg font-bold text-[#063D32] leading-snug mb-2">
          {exam.title}
        </h3>
        {exam.description && (
          <p className="text-sm text-[#202923]/70 line-clamp-2 mb-4">
            {exam.description}
          </p>
        )}
      </div>

      <div className="pt-4 border-t border-[#075B46]/10 space-y-4">
        <div className="flex items-center justify-between text-xs sm:text-sm text-[#202923]/75 tabular-nums">
          <span>প্রশ্ন: {exam.totalQuestions}টি</span>
          <span>পূর্ণমান: {exam.totalMarks}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#075B46]" />
            {exam.duration} মি.
          </span>
        </div>
        <button
          type="button"
          onClick={() => onStartQuiz(exam)}
          className="w-full py-2.5 px-4 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] transition-colors cursor-pointer"
        >
          পরীক্ষা শুরু করুন
        </button>
      </div>
    </article>
  );
}

export function HomePage({
  settings,
  stats,
  exams,
  finalizedAttempts,
  loading,
  onStartQuiz,
  onNavigate,
  focusSection = 'home',
}: HomePageProps) {
  const [selectedGroup, setSelectedGroup] = useState<string>(ALL_GROUPS_FILTER);
  const [selectedMeritGroup, setSelectedMeritGroup] = useState<string>('');

  const showHeroAndSummary = focusSection === 'home';
  const showQuizzes = focusSection === 'home' || focusSection === 'quizzes';
  const showAbout = focusSection === 'home' || focusSection === 'about';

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

  const activeMeritGroup = useMemo(() => {
    if (selectedMeritGroup && groupOptions.some((g) => g.group === selectedMeritGroup)) {
      return selectedMeritGroup;
    }
    return groupOptions[0]?.group || '';
  }, [groupOptions, selectedMeritGroup]);

  const topPerformers = useMemo(() => {
    const overall = buildOverallMeritList({
      attempts: finalizedAttempts,
      exams,
      minExamsForOverall: settings.minExamsForOverall,
      groupFilter: activeMeritGroup || undefined,
    });
    return overall.filter((r) => r.eligible).slice(0, 5);
  }, [finalizedAttempts, exams, settings.minExamsForOverall, activeMeritGroup]);

  return (
    <main className="pb-16">
      {showHeroAndSummary && (
        <>
          {/* Hero Section */}
          <section className="islamic-lattice-bg text-white relative overflow-hidden">
            <img
              src="/src/assets/images/hero_hadith_study_1796725712635.jpg"
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-18 pointer-events-none select-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#063D32]/95 via-[#063D32]/85 to-[#063D32]/75 pointer-events-none"
            />
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 lg:py-24 relative z-10">
              <div className="max-w-2xl">
                <p className="text-sm font-medium text-[#D6AD55] mb-3">
                  হাসানাহ হাদিস অলিম্পিয়াড ২০২৭ · অনলাইন প্রস্তুতি
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-white [text-wrap:balance] mb-4">
                  হাদিস শিখি, জ্ঞান সমৃদ্ধ করি
                </h1>
                <p className="text-base sm:text-lg text-white/88 leading-relaxed mb-8">
                  হাসানাহ হাদিস অলিম্পিয়াড ২০২৭-এর প্রস্তুতিতে তোমার নির্ভরযোগ্য অনলাইন কুইজ প্ল্যাটফর্ম।
                </p>
                <div className="flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('quizzes')}
                    className="px-6 py-3 rounded-xl bg-[#D6AD55] text-[#063D32] font-bold text-sm sm:text-base hover:bg-[#e0bb69] transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    কুইজ শুরু করো
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('merit')}
                    className="px-6 py-3 rounded-xl border border-white/30 bg-white/10 text-white font-semibold text-sm sm:text-base hover:bg-white/18 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    মেরিট লিস্ট দেখো
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Countdown + Live Stats Strip */}
          <section className="max-w-6xl mx-auto px-4 sm:px-6 -mt-6 relative z-10 space-y-6">
            <CountdownWidget
              title={settings.countdownTitle}
              targetDateIso={settings.countdownDate}
            />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">
                  নিবন্ধিত শিক্ষার্থী
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[#063D32] tabular-nums">
                  {loading ? '—' : stats.registeredStudents}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">
                  প্রকাশিত কুইজ
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[#075B46] tabular-nums">
                  {loading ? '—' : stats.publishedQuizzes}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">
                  সম্পন্ন পরীক্ষা
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[#063D32] tabular-nums">
                  {loading ? '—' : stats.completedExams}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#075B46]/12 p-5 shadow-sm">
                <p className="text-xs sm:text-sm text-[#202923]/65 mb-1">
                  অংশগ্রহণকারী শিক্ষার্থী
                </p>
                <p className="text-2xl sm:text-3xl font-bold text-[#075B46] tabular-nums">
                  {loading ? '—' : stats.participatingStudents}
                </p>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Published Quizzes Section (Separated Group-Wise) */}
      {showQuizzes && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#063D32]">
                {focusSection === 'quizzes' ? 'সকল প্রকাশিত কুইজ' : 'সাম্প্রতিক কুইজসমূহ'}
              </h2>
              <p className="text-sm text-[#202923]/70 mt-1">
                গ্রুপ অনুযায়ী আলাদাভাবে পছন্দের পরীক্ষা নির্বাচন করে প্রস্তুতি যাচাই করুন
              </p>
            </div>
            {focusSection === 'home' && exams.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('quizzes')}
                className="text-sm font-semibold text-[#075B46] hover:text-[#063D32] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                সব কুইজ দেখুন
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {!loading && exams.length > 0 && (
            <div
              role="group"
              aria-label="গ্রুপ অনুযায়ী কুইজ ফিল্টার"
              className="mb-8 flex flex-wrap items-center gap-1.5 p-1.5 bg-white rounded-xl border border-[#075B46]/12 w-fit max-w-full"
            >
              <button
                type="button"
                aria-pressed={activeGroup === ALL_GROUPS_FILTER}
                onClick={() => setSelectedGroup(ALL_GROUPS_FILTER)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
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
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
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

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl border border-[#075B46]/10 p-6 h-52 animate-pulse"
                />
              ))}
            </div>
          ) : exams.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-8 sm:p-10 text-center">
              <BookOpenCheck className="w-10 h-10 text-[#075B46]/50 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-[#063D32] mb-1">
                এখনো কোনো কুইজ প্রকাশিত হয়নি
              </h3>
              <p className="text-sm text-[#202923]/70 max-w-md mx-auto">
                অ্যাডমিন প্যানেল থেকে পরীক্ষা প্রকাশ করা হলে এখানে তাৎক্ষণিকভাবে দেখা যাবে।
              </p>
            </div>
          ) : groupedSections.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#075B46]/12 p-8 text-center">
              <p className="text-sm text-[#202923]/70 mb-3">
                নির্বাচিত গ্রুপে কোনো কুইজ পাওয়া যায়নি।
              </p>
              <button
                type="button"
                onClick={() => setSelectedGroup(ALL_GROUPS_FILTER)}
                className="px-4 py-2 rounded-xl bg-[#075B46] text-white text-sm font-semibold hover:bg-[#063D32] cursor-pointer"
              >
                সকল গ্রুপ দেখুন
              </button>
            </div>
          ) : (
            <div className="space-y-9">
              {groupedSections.map((groupBlock) => {
                const items =
                  focusSection === 'home' ? groupBlock.exams.slice(0, 6) : groupBlock.exams;
                return (
                  <div key={groupBlock.group} className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-2.5 border-b border-[#075B46]/12">
                      <div>
                        <h3 className="text-lg sm:text-xl font-bold text-[#063D32]">
                          {groupBlock.group}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#202923]/70 mt-0.5">
                          যোগ্যতা: {groupBlock.eligibility}
                        </p>
                      </div>
                      <span className="text-xs sm:text-sm font-medium text-[#075B46] tabular-nums whitespace-nowrap shrink-0">
                        মোট {groupBlock.exams.length}টি কুইজ
                      </span>
                    </div>
                    {items.length === 0 ? (
                      <div className="bg-white rounded-2xl border border-[#075B46]/10 p-6 text-center text-sm text-[#202923]/65">
                        {groupBlock.group}-এ এখনো কোনো কুইজ প্রকাশিত হয়নি।
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                        {items.map((exam) => renderExamCard(exam, onStartQuiz))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Top 5 Performers Section (Group-Wise) */}
      {showHeroAndSummary && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12">
          <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#D6AD55]/20 text-[#063D32] flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#063D32]">
                    শীর্ষ ৫ জন কৃতি শিক্ষার্থী
                  </h2>
                  <p className="text-xs sm:text-sm text-[#202923]/65">
                    {activeMeritGroup
                      ? `${activeMeritGroup} (${getGroupEligibility(activeMeritGroup)}) — ওয়েটেড গড় শতাংশের ভিত্তিতে`
                      : 'গ্রুপভিত্তিক ওয়েটেড গড় শতাংশের ভিত্তিতে'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('merit')}
                className="text-sm font-semibold text-[#075B46] hover:text-[#063D32] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                সম্পূর্ণ মেরিট লিস্ট দেখুন
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {groupOptions.length > 0 && (
              <div
                role="group"
                aria-label="শীর্ষ শিক্ষার্থীদের গ্রুপ নির্বাচন"
                className="mb-5 flex flex-wrap items-center gap-1.5 p-1 bg-[#F8F8F2] rounded-xl border border-[#075B46]/12 w-fit max-w-full"
              >
                {groupOptions.map((item) => {
                  const isSelected = activeMeritGroup === item.group;
                  return (
                    <button
                      key={item.group}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedMeritGroup(item.group)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isSelected
                          ? 'bg-[#075B46] text-white'
                          : 'text-[#202923]/75 hover:text-[#063D32]'
                      }`}
                    >
                      {item.group}
                    </button>
                  );
                })}
              </div>
            )}

            {topPerformers.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#202923]/65 bg-[#F8F8F2] rounded-xl">
                <Users className="w-8 h-8 mx-auto mb-2 text-[#075B46]/45" />
                {activeMeritGroup
                  ? `${activeMeritGroup}-এ এখনো সামগ্রিক মেরিট লিস্টে কোনো চূড়ান্ত ফলাফল যুক্ত হয়নি।`
                  : 'এখনো সামগ্রিক মেরিট লিস্টে কোনো চূড়ান্ত ফলাফল যুক্ত হয়নি।'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#075B46]/12 text-xs font-semibold text-[#202923]/65">
                      <th className="py-3 pr-4">অবস্থান</th>
                      <th className="py-3 px-4">শিক্ষার্থীর নাম</th>
                      <th className="py-3 px-4">গ্রুপ</th>
                      <th className="py-3 px-4">প্রতিষ্ঠান</th>
                      <th className="py-3 px-4 text-right">পরীক্ষা</th>
                      <th className="py-3 pl-4 text-right">গড় নম্বর</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#075B46]/8 text-sm">
                    {topPerformers.map((entry) => (
                      <tr key={entry.studentId} className="hover:bg-[#F8F8F2]/60">
                        <td className="py-3.5 pr-4 font-bold text-[#075B46] tabular-nums">
                          #{entry.rank ?? '—'}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#063D32]">
                          {entry.studentName}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#075B46]">
                          {entry.group || activeMeritGroup || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-[#202923]/75">
                          {entry.institution || 'উল্লেখ নেই'}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          {entry.examsCompleted}টি
                        </td>
                        <td className="py-3.5 pl-4 text-right font-bold text-[#075B46] tabular-nums">
                          {entry.overallScore.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* About & Independence Disclaimer */}
      {showAbout && (
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12">
          <div className="bg-white rounded-2xl border border-[#075B46]/12 p-6 sm:p-8 shadow-sm">
            <h2 className="text-xl sm:text-2xl font-bold text-[#063D32] mb-3">
              প্ল্যাটফর্ম সম্পর্কে
            </h2>
            <p className="text-sm sm:text-base text-[#202923]/80 leading-relaxed mb-4">
              {settings.aboutText}
            </p>
            <div className="pt-4 border-t border-[#075B46]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#202923]/70">
              <span>
                অস্বীকৃতি: এটি একটি স্বাধীন প্রস্তুতিমূলক প্ল্যাটফর্ম, মূল অলিম্পিয়াড আয়োজকদের অফিসিয়াল ওয়েবসাইট নয়।
              </span>
              <a
                href="https://hasanaholympiad.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#075B46] hover:underline shrink-0"
              >
                অফিসিয়াল ওয়েবসাইট: hasanaholympiad.com
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

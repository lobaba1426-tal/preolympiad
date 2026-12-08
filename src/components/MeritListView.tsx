import { Award, Medal, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Attempt, Exam, PlatformSettings } from '../types';
import {
  extractQuizGroups,
  filterExamsByGroup,
  getGroupEligibility,
  normalizeAssignedGroup,
} from '../utils/examFilter';
import {
  buildIndividualMeritList,
  buildOverallMeritList,
  formatDurationBengali,
} from '../utils/scoring';

interface MeritListViewProps {
  exams: Exam[];
  attempts: Attempt[];
  settings: PlatformSettings;
  currentUserId?: string;
  currentUserGroup?: string;
}

const PAGE_SIZE = 20;

export function MeritListView({
  exams,
  attempts,
  settings,
  currentUserId,
  currentUserGroup,
}: MeritListViewProps) {
  const [tab, setTab] = useState<'overall' | 'individual'>('overall');
  const normalizedUserGroup = normalizeAssignedGroup(currentUserGroup);
  const [selectedGroup, setSelectedGroup] = useState<string>(normalizedUserGroup || '');
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const groupOptions = useMemo(() => extractQuizGroups(exams), [exams]);

  const activeGroup = useMemo(() => {
    if (selectedGroup && groupOptions.some((g) => g.group === selectedGroup)) {
      return selectedGroup;
    }
    if (normalizedUserGroup && groupOptions.some((g) => g.group === normalizedUserGroup)) {
      return normalizedUserGroup;
    }
    return groupOptions[0]?.group || '';
  }, [groupOptions, selectedGroup, normalizedUserGroup]);

  const groupExams = useMemo(
    () => (activeGroup ? filterExamsByGroup(exams, activeGroup) : exams),
    [exams, activeGroup]
  );

  const activeExamId = useMemo(() => {
    if (selectedExamId && groupExams.some((ex) => ex.examId === selectedExamId)) {
      return selectedExamId;
    }
    return groupExams[0]?.examId || '';
  }, [groupExams, selectedExamId]);

  const activeExam = useMemo(
    () => groupExams.find((ex) => ex.examId === activeExamId) || null,
    [groupExams, activeExamId]
  );

  const overallList = useMemo(
    () =>
      buildOverallMeritList({
        attempts,
        exams,
        minExamsForOverall: settings.minExamsForOverall,
        groupFilter: activeGroup || undefined,
      }),
    [attempts, exams, settings.minExamsForOverall, activeGroup]
  );

  const individualList = useMemo(() => {
    if (!activeExamId) return [];
    return buildIndividualMeritList(
      attempts.filter((a) => a.examId === activeExamId),
      activeExam?.group || activeGroup
    );
  }, [attempts, activeExamId, activeExam, activeGroup]);

  const queryLower = searchQuery.trim().toLowerCase();

  const filteredOverall = useMemo(
    () =>
      overallList.filter(
        (e) =>
          !queryLower ||
          e.studentName.toLowerCase().includes(queryLower) ||
          e.institution.toLowerCase().includes(queryLower)
      ),
    [overallList, queryLower]
  );

  const filteredIndividual = useMemo(
    () =>
      individualList.filter(
        (e) =>
          !queryLower ||
          e.studentName.toLowerCase().includes(queryLower) ||
          e.institution.toLowerCase().includes(queryLower)
      ),
    [individualList, queryLower]
  );

  const activeTotalCount =
    tab === 'overall' ? filteredOverall.length : filteredIndividual.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedOverall = filteredOverall.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pagedIndividual = filteredIndividual.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const topThreeOverall = overallList.filter((r) => r.eligible).slice(0, 3);
  const topThreeIndividual = individualList.slice(0, 3);

  const handleTabChange = (nextTab: 'overall' | 'individual') => {
    setTab(nextTab);
    setPage(1);
  };

  const handleGroupChange = (nextGroup: string) => {
    setSelectedGroup(nextGroup);
    setSelectedExamId('');
    setPage(1);
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#063D32]">
            মেধা তালিকা (Merit List)
          </h1>
          <p className="text-sm text-[#202923]/70 mt-1">
            {activeGroup ? `${activeGroup} (${getGroupEligibility(activeGroup)}) · ` : ''}
            {tab === 'overall'
              ? `এই গ্রুপের যোগ্য পরীক্ষাসমূহের ওয়েটেড গড় নম্বর (সর্বনিম্ন ${settings.minExamsForOverall}টি পরীক্ষা সম্পন্ন আবশ্যক)`
              : 'নির্বাচিত পরীক্ষার চূড়ান্ত ফলাফল ও প্রতিযোগিতামূলক র‍্যাঙ্কিং'}
          </p>
        </div>

        {/* Mode Segmented Control */}
        <div className="inline-flex p-1 bg-white rounded-xl border border-[#075B46]/15 self-start">
          <button
            type="button"
            onClick={() => handleTabChange('overall')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'overall'
                ? 'bg-[#075B46] text-white'
                : 'text-[#202923]/75 hover:text-[#063D32]'
            }`}
          >
            সামগ্রিক মেরিট লিস্ট
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('individual')}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'individual'
                ? 'bg-[#075B46] text-white'
                : 'text-[#202923]/75 hover:text-[#063D32]'
            }`}
          >
            পরীক্ষাভিত্তিক মেরিট লিস্ট
          </button>
        </div>
      </div>

      {/* Group Selection Tabs */}
      {groupOptions.length > 0 && (
        <div
          role="group"
          aria-label="মেরিট লিস্ট গ্রুপ নির্বাচন"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white rounded-xl border border-[#075B46]/12 w-fit max-w-full shadow-sm"
        >
          {groupOptions.map((item) => {
            const isSelected = activeGroup === item.group;
            return (
              <button
                key={item.group}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleGroupChange(item.group)}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                  isSelected
                    ? 'bg-[#075B46] text-white'
                    : 'text-[#202923]/75 hover:text-[#063D32] hover:bg-[#F8F8F2]'
                }`}
              >
                {item.group} ({item.count}টি পরীক্ষা)
              </button>
            );
          })}
        </div>
      )}

      {/* Filters Row */}
      <div className="bg-white rounded-2xl border border-[#075B46]/12 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        {tab === 'individual' && (
          <div className="sm:w-80">
            <label htmlFor="merit-exam-select" className="sr-only">
              পরীক্ষা নির্বাচন করুন
            </label>
            <select
              id="merit-exam-select"
              value={activeExamId}
              onChange={(e) => {
                setSelectedExamId(e.target.value);
                setPage(1);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#075B46]/20 bg-[#F8F8F2] text-sm font-medium text-[#063D32]"
            >
              {groupExams.length === 0 && <option value="">এই গ্রুপে কোনো প্রকাশিত পরীক্ষা নেই</option>}
              {groupExams.map((ex) => (
                <option key={ex.examId} value={ex.examId}>
                  {ex.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#202923]/45 absolute left-3.5 top-3" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="শিক্ষার্থীর নাম বা প্রতিষ্ঠানের নাম দিয়ে খুঁজুন..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#075B46]/20 bg-[#F8F8F2] text-sm focus:outline-none focus:border-[#075B46]"
          />
        </div>

        <div className="text-xs sm:text-sm text-[#202923]/70 tabular-nums shrink-0">
          মোট অংশগ্রহণকারী:{' '}
          <strong className="text-[#063D32]">
            {tab === 'overall' ? overallList.length : individualList.length} জন
          </strong>
        </div>
      </div>

      {/* Top 3 Podium Cards */}
      {((tab === 'overall' && topThreeOverall.length > 0) ||
        (tab === 'individual' && topThreeIndividual.length > 0)) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tab === 'overall'
            ? topThreeOverall.map((item) => (
                <div
                  key={item.studentId}
                  className={`rounded-2xl border p-5 shadow-sm ${
                    item.rank === 1
                      ? 'bg-[#063D32] text-white border-[#D6AD55]'
                      : 'bg-white text-[#202923] border-[#075B46]/15'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`text-sm font-bold tabular-nums inline-flex items-center gap-1.5 ${
                        item.rank === 1 ? 'text-[#D6AD55]' : 'text-[#075B46]'
                      }`}
                    >
                      <Medal className="w-4 h-4" />
                      অবস্থান #{item.rank}
                    </span>
                    <span
                      className={`text-xs tabular-nums ${
                        item.rank === 1 ? 'text-white/80' : 'text-[#202923]/65'
                      }`}
                    >
                      {item.examsCompleted}টি পরীক্ষা
                    </span>
                  </div>
                  <p
                    className={`text-xs font-medium mb-1 truncate ${
                      item.rank === 1 ? 'text-[#D6AD55]/90' : 'text-[#075B46]'
                    }`}
                  >
                    {item.group || activeGroup}
                  </p>
                  <h3 className="text-lg font-bold truncate">{item.studentName}</h3>
                  <p
                    className={`text-xs truncate mb-3 ${
                      item.rank === 1 ? 'text-white/75' : 'text-[#202923]/65'
                    }`}
                  >
                    {item.institution || 'প্রতিষ্ঠান উল্লেখ নেই'}
                  </p>
                  <div
                    className={`text-2xl font-bold tabular-nums ${
                      item.rank === 1 ? 'text-[#D6AD55]' : 'text-[#075B46]'
                    }`}
                  >
                    {item.overallScore.toFixed(2)}%
                  </div>
                </div>
              ))
            : topThreeIndividual.map((item) => (
                <div
                  key={item.attemptId}
                  className={`rounded-2xl border p-5 shadow-sm ${
                    item.rank === 1
                      ? 'bg-[#063D32] text-white border-[#D6AD55]'
                      : 'bg-white text-[#202923] border-[#075B46]/15'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`text-sm font-bold tabular-nums inline-flex items-center gap-1.5 ${
                        item.rank === 1 ? 'text-[#D6AD55]' : 'text-[#075B46]'
                      }`}
                    >
                      <Award className="w-4 h-4" />
                      অবস্থান #{item.rank}
                    </span>
                    <span
                      className={`text-xs tabular-nums ${
                        item.rank === 1 ? 'text-white/80' : 'text-[#202923]/65'
                      }`}
                    >
                      {formatDurationBengali(item.durationSeconds)}
                    </span>
                  </div>
                  <p
                    className={`text-xs font-medium mb-1 truncate ${
                      item.rank === 1 ? 'text-[#D6AD55]/90' : 'text-[#075B46]'
                    }`}
                  >
                    {item.group || activeGroup}
                  </p>
                  <h3 className="text-lg font-bold truncate">{item.studentName}</h3>
                  <p
                    className={`text-xs truncate mb-3 ${
                      item.rank === 1 ? 'text-white/75' : 'text-[#202923]/65'
                    }`}
                  >
                    {item.institution || 'প্রতিষ্ঠান উল্লেখ নেই'}
                  </p>
                  <div className="flex items-baseline justify-between">
                    <span
                      className={`text-2xl font-bold tabular-nums ${
                        item.rank === 1 ? 'text-[#D6AD55]' : 'text-[#075B46]'
                      }`}
                    >
                      {item.score} / {item.totalMarks}
                    </span>
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        item.rank === 1 ? 'text-white/90' : 'text-[#202923]/75'
                      }`}
                    >
                      {item.percentage.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
        </div>
      )}

      {/* Full Table */}
      <div className="bg-white rounded-2xl border border-[#075B46]/12 shadow-sm overflow-hidden">
        {activeTotalCount === 0 ? (
          <div className="p-10 text-center text-sm text-[#202923]/65">
            {activeGroup
              ? `${activeGroup}-এ এই মুহূর্তে প্রদর্শনের মতো কোনো চূড়ান্ত মেরিট ফলাফল নেই।`
              : 'এই মুহূর্তে প্রদর্শনের মতো কোনো চূড়ান্ত মেরিট ফলাফল নেই।'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {tab === 'overall' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F8F2] border-b border-[#075B46]/12 text-xs font-semibold text-[#202923]/70">
                    <th className="py-3.5 px-4">Rank</th>
                    <th className="py-3.5 px-4">শিক্ষার্থীর নাম</th>
                    <th className="py-3.5 px-4">গ্রুপ</th>
                    <th className="py-3.5 px-4">প্রতিষ্ঠান</th>
                    <th className="py-3.5 px-4 text-right">সম্পন্ন পরীক্ষা</th>
                    <th className="py-3.5 px-4 text-right">সামগ্রিক স্কোর</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#075B46]/8 text-sm">
                  {pagedOverall.map((entry) => {
                    const isMe = currentUserId && entry.studentId === currentUserId;
                    return (
                      <tr
                        key={entry.studentId}
                        className={isMe ? 'bg-[#D6AD55]/15 font-medium' : 'hover:bg-[#F8F8F2]/60'}
                      >
                        <td className="py-3.5 px-4 tabular-nums font-bold text-[#075B46]">
                          {entry.rank !== null ? `#${entry.rank}` : 'Unranked'}
                        </td>
                        <td className="py-3.5 px-4 text-[#063D32] font-semibold">
                          {entry.studentName}
                          {isMe && (
                            <span className="ml-2 text-xs font-medium text-[#075B46]">(আপনি)</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#075B46]">
                          {entry.group || activeGroup || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-[#202923]/75">
                          {entry.institution || 'উল্লেখ নেই'}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums">
                          {entry.examsCompleted}টি
                          {!entry.eligible && (
                            <span className="block text-[11px] text-[#202923]/55">
                              ন্যূনতম {settings.minExamsForOverall}টি প্রয়োজন
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums font-bold text-[#075B46]">
                          {entry.overallScore.toFixed(2)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8F8F2] border-b border-[#075B46]/12 text-xs font-semibold text-[#202923]/70">
                    <th className="py-3.5 px-4">Rank</th>
                    <th className="py-3.5 px-4">শিক্ষার্থীর নাম</th>
                    <th className="py-3.5 px-4">গ্রুপ</th>
                    <th className="py-3.5 px-4">প্রতিষ্ঠান</th>
                    <th className="py-3.5 px-4 text-right">স্কোর</th>
                    <th className="py-3.5 px-4 text-right">শতাংশ</th>
                    <th className="py-3.5 px-4 text-right">সময়</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#075B46]/8 text-sm">
                  {pagedIndividual.map((entry) => {
                    const isMe = currentUserId && entry.studentId === currentUserId;
                    return (
                      <tr
                        key={entry.attemptId}
                        className={isMe ? 'bg-[#D6AD55]/15 font-medium' : 'hover:bg-[#F8F8F2]/60'}
                      >
                        <td className="py-3.5 px-4 tabular-nums font-bold text-[#075B46]">
                          #{entry.rank}
                        </td>
                        <td className="py-3.5 px-4 text-[#063D32] font-semibold">
                          {entry.studentName}
                          {isMe && (
                            <span className="ml-2 text-xs font-medium text-[#075B46]">(আপনি)</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-[#075B46]">
                          {entry.group || activeGroup || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-[#202923]/75">
                          {entry.institution || 'উল্লেখ নেই'}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums font-semibold">
                          {entry.score} / {entry.totalMarks}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums font-bold text-[#075B46]">
                          {entry.percentage.toFixed(2)}%
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-xs text-[#202923]/70">
                          {formatDurationBengali(entry.durationSeconds)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#075B46]/10 flex items-center justify-between text-xs sm:text-sm">
            <span className="text-[#202923]/65 tabular-nums">
              পৃষ্ঠা {safePage} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-[#075B46]/20 disabled:opacity-40 cursor-pointer"
              >
                পূর্ববর্তী
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-[#075B46]/20 disabled:opacity-40 cursor-pointer"
              >
                পরবর্তী
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

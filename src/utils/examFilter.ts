import {
  GROUP_A,
  GROUP_B,
  OLYMPIAD_GROUPS,
  OLYMPIAD_GROUP_INFO,
  type Exam,
  type OlympiadGroup,
} from '../types';

export interface QuizGroupSummary {
  group: OlympiadGroup;
  eligibility: string;
  count: number;
}

export interface GroupedExamsSection {
  group: OlympiadGroup;
  eligibility: string;
  exams: Exam[];
}

export const ALL_GROUPS_FILTER = 'ALL';

export function normalizeExamGroup(raw?: string): OlympiadGroup {
  const val = (raw || '').trim();
  if (
    val === GROUP_B ||
    val.includes('গ্রুপ-খ') ||
    val.includes('খ গ্রুপ') ||
    val.includes('কলেজ') ||
    val.includes('বিশ্ববিদ্যাল') ||
    val.includes('আলিম') ||
    val.includes('হেদায়া') ||
    val.includes('হেদায়া') ||
    val.includes('কামিল') ||
    val.includes('দাওরা') ||
    val.includes('তাখাসসুস')
  ) {
    return GROUP_B;
  }
  return GROUP_A;
}

export function normalizeAssignedGroup(raw?: string): OlympiadGroup | '' {
  if (!raw || !raw.trim()) return '';
  return normalizeExamGroup(raw);
}

export function getGroupEligibility(group?: string): string {
  return OLYMPIAD_GROUP_INFO[normalizeExamGroup(group)].eligibility;
}

export function extractQuizGroups(exams: Exam[]): QuizGroupSummary[] {
  const counts: Record<OlympiadGroup, number> = {
    [GROUP_A]: 0,
    [GROUP_B]: 0,
  };

  for (const exam of exams) {
    const normalized = normalizeExamGroup(exam.group);
    counts[normalized] += 1;
  }

  return OLYMPIAD_GROUPS.map((group) => ({
    group,
    eligibility: OLYMPIAD_GROUP_INFO[group].eligibility,
    count: counts[group],
  }));
}

export function filterExamsByGroup(exams: Exam[], selectedGroup: string): Exam[] {
  const target = (selectedGroup || '').trim();
  if (!target || target === ALL_GROUPS_FILTER) {
    return exams;
  }
  const normalizedTarget = normalizeExamGroup(target);
  return exams.filter((exam) => normalizeExamGroup(exam.group) === normalizedTarget);
}

export function groupExamsByGroup(
  exams: Exam[],
  options?: { includeEmptyGroups?: boolean; selectedGroup?: string }
): GroupedExamsSection[] {
  const grouped: Record<OlympiadGroup, Exam[]> = {
    [GROUP_A]: [],
    [GROUP_B]: [],
  };

  for (const exam of exams) {
    grouped[normalizeExamGroup(exam.group)].push(exam);
  }

  const selected = (options?.selectedGroup || '').trim();
  const targetGroups =
    selected && selected !== ALL_GROUPS_FILTER
      ? [normalizeExamGroup(selected)]
      : [...OLYMPIAD_GROUPS];

  return targetGroups
    .filter((group) => options?.includeEmptyGroups || grouped[group].length > 0)
    .map((group) => ({
      group,
      eligibility: OLYMPIAD_GROUP_INFO[group].eligibility,
      exams: grouped[group],
    }));
}

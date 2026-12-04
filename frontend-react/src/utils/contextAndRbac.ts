import type { ChatMessage, ContextMemoryState, RolePermissions, UniversityUser, UserRole } from "../types";

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  applicant: {
    label: "Prospective Applicant",
    shortLabel: "Applicant",
    badgeClass: "role-applicant",
    canViewBenchmark: false,
    canViewArchitecture: false,
    canAccessPhoenixAdmin: false,
    canToggleGuardrails: false,
    canSwitchLlmProvider: false,
    canInspectTrace: false,
    canViewAuditTrail: false,
  },
  student: {
    label: "Enrolled Student",
    shortLabel: "Student",
    badgeClass: "role-student",
    canViewBenchmark: false,
    canViewArchitecture: false,
    canAccessPhoenixAdmin: false,
    canToggleGuardrails: false,
    canSwitchLlmProvider: false,
    canInspectTrace: false,
    canViewAuditTrail: false,
  },
  faculty: {
    label: "Faculty & Researcher",
    shortLabel: "Faculty",
    badgeClass: "role-faculty",
    canViewBenchmark: true,
    canViewArchitecture: false,
    canAccessPhoenixAdmin: false,
    canToggleGuardrails: false,
    canSwitchLlmProvider: true,
    canInspectTrace: true,
    canViewAuditTrail: false,
  },
  admin: {
    label: "University Administrator",
    shortLabel: "Admin",
    badgeClass: "role-admin",
    canViewBenchmark: true,
    canViewArchitecture: true,
    canAccessPhoenixAdmin: true,
    canToggleGuardrails: true,
    canSwitchLlmProvider: true,
    canInspectTrace: true,
    canViewAuditTrail: true,
  },
};

export const DEMO_UNIVERSITY_PROFILES: Record<UserRole, Omit<UniversityUser, "signedInAt">> = {
  applicant: {
    id: "usr_applicant_01",
    name: "Aarav Sharma",
    email: "aarav.sharma.applicant@gmail.com",
    role: "applicant",
    department: "Prospective B.Tech / MBA Applicant",
    authMethod: "google-sso",
  },
  student: {
    id: "usr_student_01",
    name: "Ananya Verma",
    email: "ananya.verma.22cse@bmu.edu.in",
    role: "student",
    department: "School of Engineering & Technology (B.Tech CSE)",
    authMethod: "bmu-oauth2",
  },
  faculty: {
    id: "usr_faculty_01",
    name: "Dr. Rajesh Nair",
    email: "rajesh.nair@bmu.edu.in",
    role: "faculty",
    department: "Faculty — School of Engineering & Technology",
    authMethod: "bmu-oauth2",
  },
  admin: {
    id: "usr_admin_01",
    name: "University IT & AI Admin",
    email: "ai-ops.admin@bmu.edu.in",
    role: "admin",
    department: "Office of Digital Infrastructure & Observability",
    authMethod: "bmu-oauth2",
  },
};

const TOPIC_DETECTORS: Array<{ label: string; pattern: RegExp }> = [
  { label: "Admissions", pattern: /\b(admission|admit|eligib|jee|cuet|sat|apply|cutoff|interview)\b/i },
  { label: "B.Tech / Engineering", pattern: /\b(b\.?tech|cse|computer science|engineering|robotics|ai|data science|soet)\b/i },
  { label: "MBA / Management", pattern: /\b(mba|bba|management|som|finance|marketing|business)\b/i },
  { label: "Law", pattern: /\b(law|llb|ll\.?b|sol|clat|legal)\b/i },
  { label: "Fees & Aid", pattern: /\b(fee|tuition|cost|scholarship|waiver|loan|financial)\b/i },
  { label: "Hostel & Campus", pattern: /\b(hostel|dorm|room|mess|dining|campus|transport|bus|sports|library)\b/i },
  { label: "Placements", pattern: /\b(placement|package|recruit|internship|practice school|career|ctc)\b/i },
  { label: "Faculty & Research", pattern: /\b(faculty|professor|dean|research|phd|lab|center)\b/i },
];

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

function firstSentence(text: string, maxLen = 130): string {
  const cleaned = text.replace(/[#*`>\-\n]+/g, " ").replace(/\s+/g, " ").trim();
  const split = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
  return split.length > maxLen ? `${split.slice(0, maxLen - 1)}…` : split;
}

/**
 * Dynamic Multi-Turn Context Compression Engine:
 * Compresses prior dialogue turns into compact semantic state memory so multi-turn
 * advising preserves continuity without overflowing LLM context windows.
 */
export function buildContextMemory(messages: ChatMessage[]): ContextMemoryState | undefined {
  const validTurns = messages.filter((m) => !m.isError);
  if (validTurns.length < 2) return undefined;

  const fullRawText = validTurns.map((m) => m.content).join(" ");
  const estimatedRawTokens = estimateTokens(fullRawText);

  const detectedTopics = new Set<string>();
  for (const msg of validTurns) {
    for (const detector of TOPIC_DETECTORS) {
      if (detector.pattern.test(msg.content)) {
        detectedTopics.add(detector.label);
      }
    }
  }

  const topics = Array.from(detectedTopics).slice(0, 5);
  const userQueries = validTurns.filter((m) => m.role === "user");
  const lastAssistant = [...validTurns].reverse().find((m) => m.role === "assistant");

  const recentIntent = userQueries
    .slice(-3)
    .map((q) => firstSentence(q.content, 72))
    .join(" → ");

  const lastFinding = lastAssistant ? firstSentence(lastAssistant.content, 140) : "";

  const summaryParts = [
    topics.length > 0 ? `Active academic domains: ${topics.join(", ")}.` : "General BMU inquiry.",
    recentIntent ? `Prior user trajectory: ${recentIntent}.` : "",
    lastFinding ? `Latest verified takeaway: ${lastFinding}` : "",
  ].filter(Boolean);

  const summary = summaryParts.join(" ");
  const compressedTokens = estimateTokens(summary);
  const compressionRatio = Math.max(
    0,
    Math.min(95, Math.round((1 - compressedTokens / Math.max(estimatedRawTokens, 1)) * 100))
  );

  return {
    summary,
    topics: topics.length > 0 ? topics : ["BMU Advising"],
    turnCount: Math.floor(validTurns.length / 2),
    estimatedRawTokens,
    compressedTokens,
    compressionRatio,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Enriches a follow-up user query with compact semantic memory when the user
 * uses pronouns or short follow-ups ("what about fees?", "and hostel?"), keeping
 * total context tightly bounded.
 */
export function buildContextualizedQuery(
  rawQuery: string,
  memory: ContextMemoryState | undefined,
  enabled: boolean
): { effectiveQuery: string; usedMemory: boolean } {
  if (!enabled || !memory || memory.turnCount === 0) {
    return { effectiveQuery: rawQuery, usedMemory: false };
  }

  const trimmed = rawQuery.trim();
  const isFollowUp =
    trimmed.length < 85 ||
    /\b(it|that|this|they|them|those|these|same|also|what about|and|how much|eligible for it|its)\b/i.test(
      trimmed
    );

  if (!isFollowUp) {
    return { effectiveQuery: rawQuery, usedMemory: false };
  }

  const compactContext = memory.summary.slice(0, 240);
  return {
    effectiveQuery: `[Prior Context: ${compactContext}] Current Question: ${trimmed}`,
    usedMemory: true,
  };
}

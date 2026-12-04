import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Bookmark,
  BookOpen,
  Building2,
  Cloud,
  Cpu,
  ExternalLink,
  GraduationCap,
  Lock,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import {
  createApiClient,
  getSavedBackendConfig,
  resolveApiBaseUrl,
  resolvePhoenixUrl,
  saveBackendConfig,
} from "./api/client";
import type {
  AuditLogEntry,
  BackendTarget,
  BookmarkedQuery,
  ChatMessage,
  ChatSession,
  HealthStatus,
  LlmProvider,
  UniversityUser,
} from "./types";
import {
  buildContextMemory,
  buildContextualizedQuery,
  DEMO_UNIVERSITY_PROFILES,
  ROLE_PERMISSIONS,
} from "./utils/contextAndRbac";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { BenchmarkObservatory } from "./components/BenchmarkObservatory";
import { SystemArchitecture } from "./components/SystemArchitecture";
import { BookmarksView } from "./components/BookmarksView";
import { ConnectionModal } from "./components/ConnectionModal";
import { AuthModal } from "./components/AuthModal";

type ActiveTab = "chat" | "bookmarks" | "benchmark" | "architecture";

const SESSIONS_STORAGE_KEY = "bmu_react_chat_sessions_v2";
const BOOKMARKS_STORAGE_KEY = "bmu_react_bookmarks_v1";
const AUDIT_STORAGE_KEY = "bmu_react_audit_logs_v1";
const USER_STORAGE_KEY = "bmu_react_sso_user_v1";

const QUICK_TOPICS = [
  {
    label: "Admissions & Eligibility",
    query: "What is the admission process and eligibility criteria at BML Munjal University?",
    icon: GraduationCap,
  },
  {
    label: "Courses & Schools",
    query: "What undergraduate and postgraduate courses are offered at BMU?",
    icon: BookOpen,
  },
  {
    label: "Fees & Scholarships",
    query: "What is the fee structure and scholarship policy at BMU?",
    icon: Wallet,
  },
  {
    label: "Hostels & Campus",
    query: "Tell me about BMU hostel facilities, dining, and campus life.",
    icon: Building2,
  },
];

function createEmptySession(): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: "New Academic Inquiry",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore storage parse issues
  }
  return fallback;
}

function loadInitialUser(): UniversityUser {
  const saved = loadJson<UniversityUser | null>(USER_STORAGE_KEY, null);
  if (saved && saved.role && ROLE_PERMISSIONS[saved.role]) {
    return saved;
  }
  return {
    ...DEMO_UNIVERSITY_PROFILES.admin,
    signedInAt: new Date().toISOString(),
  };
}

export default function App() {
  const initialBackend = useMemo(() => getSavedBackendConfig(), []);
  const [backendTarget, setBackendTarget] = useState<BackendTarget>(initialBackend.target);
  const [customUrl, setCustomUrl] = useState<string>(initialBackend.customUrl);
  const [showConnModal, setShowConnModal] = useState(false);

  const [user, setUser] = useState<UniversityUser>(loadInitialUser);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const permissions = ROLE_PERMISSIONS[user.role];

  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [llmProvider, setLlmProvider] = useState<LlmProvider>("groq");
  const [guardrailsEnabled, setGuardrailsEnabled] = useState<boolean>(true);
  const [contextCompressionEnabled, setContextCompressionEnabled] = useState<boolean>(true);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthState, setHealthState] = useState<"online" | "degraded" | "offline">("offline");

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const loaded = loadJson<ChatSession[]>(SESSIONS_STORAGE_KEY, []);
    return loaded.length > 0 ? loaded : [createEmptySession()];
  });
  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    const loaded = loadJson<ChatSession[]>(SESSIONS_STORAGE_KEY, []);
    return loaded.length > 0 ? loaded[0].id : "";
  });
  const [bookmarks, setBookmarks] = useState<BookmarkedQuery[]>(() =>
    loadJson<BookmarkedQuery[]>(BOOKMARKS_STORAGE_KEY, [])
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    loadJson<AuditLogEntry[]>(AUDIT_STORAGE_KEY, [])
  );
  const [isSending, setIsSending] = useState(false);

  // Enforce RBAC navigation & guardrail constraints when role switches
  useEffect(() => {
    if (!permissions.canToggleGuardrails && !guardrailsEnabled) {
      setGuardrailsEnabled(true);
    }
    if (!permissions.canSwitchLlmProvider && llmProvider !== "groq") {
      setLlmProvider("groq");
    }
    if (activeTab === "benchmark" && !permissions.canViewBenchmark) {
      setActiveTab("chat");
    }
    if (activeTab === "architecture" && !permissions.canViewArchitecture) {
      setActiveTab("chat");
    }
  }, [permissions, activeTab, guardrailsEnabled, llmProvider]);

  const apiBaseUrl = useMemo(
    () => resolveApiBaseUrl(backendTarget, customUrl),
    [backendTarget, customUrl]
  );
  const phoenixUrl = useMemo(
    () => resolvePhoenixUrl(backendTarget, customUrl),
    [backendTarget, customUrl]
  );
  const api = useMemo(() => createApiClient(apiBaseUrl), [apiBaseUrl]);

  // Persistent User Storage sync
  useEffect(() => {
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions.slice(0, 30)));
    } catch {
      // ignore quota errors
    }
  }, [sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditLogs.slice(0, 100)));
    } catch {
      // ignore quota errors
    }
  }, [auditLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // ignore quota errors
    }
  }, [user]);

  // Health polling
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const h = await api.health(true);
        if (cancelled) return;
        setHealth(h);
        if (h.status === "ok" && h.retrieval_service === "ok") {
          setHealthState("online");
        } else if (h.status === "ok") {
          setHealthState("degraded");
        } else {
          setHealthState("offline");
        }
      } catch {
        if (!cancelled) {
          setHealth(null);
          setHealthState("offline");
        }
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || sessions[0],
    [sessions, activeSessionId]
  );

  const handleNewChat = () => {
    const fresh = createEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab("chat");
    setSidebarOpen(false);
  };

  const handleDeleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptySession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSaveBackend = (nextTarget: BackendTarget, nextCustom: string) => {
    setBackendTarget(nextTarget);
    setCustomUrl(nextCustom);
    saveBackendConfig(nextTarget, nextCustom);
  };

  const handleToggleBookmark = (msg: ChatMessage) => {
    const exists = bookmarks.some((b) => b.messageId === msg.id);
    if (exists) {
      setBookmarks((prev) => prev.filter((b) => b.messageId !== msg.id));
    } else {
      const entry: BookmarkedQuery = {
        id: `bm_${Date.now()}`,
        sessionId: activeSession.id,
        messageId: msg.id,
        query: msg.queryText || activeSession.title,
        answer: msg.content,
        sources: msg.sources || [],
        savedAt: new Date().toISOString(),
        savedByRole: user.role,
      };
      setBookmarks((prev) => [entry, ...prev]);
    }

    setSessions((prev) =>
      prev.map((sess) => ({
        ...sess,
        messages: sess.messages.map((m) =>
          m.id === msg.id ? { ...m, bookmarked: !exists } : m
        ),
      }))
    );
  };

  const handleRemoveBookmark = (bookmarkId: string) => {
    const target = bookmarks.find((b) => b.id === bookmarkId);
    setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    if (target) {
      setSessions((prev) =>
        prev.map((sess) => ({
          ...sess,
          messages: sess.messages.map((m) =>
            m.id === target.messageId ? { ...m, bookmarked: false } : m
          ),
        }))
      );
    }
  };

  const handleSubmitFeedback = (messageId: string, helpful: "up" | "down") => {
    let matchedQuery = "";
    setSessions((prev) =>
      prev.map((sess) => ({
        ...sess,
        messages: sess.messages.map((m) => {
          if (m.id !== messageId) return m;
          matchedQuery = m.queryText || "";
          return {
            ...m,
            feedback: {
              helpful,
              submittedAt: new Date().toISOString(),
            },
          };
        }),
      }))
    );

    if (matchedQuery) {
      setAuditLogs((prev) =>
        prev.map((log, idx) =>
          idx === 0 || log.query === matchedQuery ? { ...log, feedback: helpful } : log
        )
      );
    }
  };

  const handleSendQuery = async (query: string) => {
    const targetSessionId = activeSession.id;
    const { effectiveQuery, usedMemory } = buildContextualizedQuery(
      query,
      activeSession.contextMemory,
      contextCompressionEnabled
    );

    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: "user",
      content: query,
      timestamp: new Date().toISOString(),
    };

    setActiveTab("chat");
    setSidebarOpen(false);
    setSessions((prev) =>
      prev.map((sess) => {
        if (sess.id !== targetSessionId) return sess;
        const isFirst = sess.messages.length === 0;
        return {
          ...sess,
          title: isFirst ? query.slice(0, 44) + (query.length > 44 ? "…" : "") : sess.title,
          updatedAt: new Date().toISOString(),
          messages: [...sess.messages, userMessage],
        };
      })
    );

    const startTime = performance.now();
    setIsSending(true);
    try {
      const effectiveGuardrails = permissions.canToggleGuardrails ? guardrailsEnabled : true;
      const effectiveProvider: LlmProvider = permissions.canSwitchLlmProvider ? llmProvider : "groq";

      const data = await api.ask({
        query: effectiveQuery,
        llm_provider: effectiveProvider,
        enable_guardrails: effectiveGuardrails,
      });

      const assistantMsg: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: "assistant",
        content: data.answer || "No response returned by the BMU backend.",
        queryText: query,
        timestamp: new Date().toISOString(),
        sources: data.top_results || [],
        guardrail: data.guardrail || null,
        agentTrace: data.agent_trace || [],
        vettedContext: data.vetted_context || null,
        llmProvider: data.llm_provider || effectiveProvider,
        guardrailsEnabled:
          typeof data.guardrails_enabled === "boolean"
            ? data.guardrails_enabled
            : effectiveGuardrails,
      };

      const totalLatency =
        (data.agent_trace || []).reduce((acc, step) => acc + Number(step.latency_ms ?? 0), 0) ||
        performance.now() - startTime;

      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== targetSessionId) return sess;
          const nextMessages = [...sess.messages, assistantMsg];
          return {
            ...sess,
            updatedAt: new Date().toISOString(),
            messages: nextMessages,
            contextMemory: buildContextMemory(nextMessages),
          };
        })
      );

      const auditEntry: AuditLogEntry = {
        id: `aud_${Date.now()}`,
        timestamp: new Date().toISOString(),
        userEmail: user.email,
        userRole: user.role,
        query,
        llmProvider: data.llm_provider || effectiveProvider,
        guardrailsEnabled: effectiveGuardrails,
        guardrailStatus: data.guardrail?.status || "passed",
        latencyMs: totalLatency,
        contextCompressed: usedMemory,
      };
      setAuditLogs((prev) => [auditEntry, ...prev]);
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `msg_${Date.now()}_err`,
        role: "assistant",
        content:
          `Unable to reach the BMU FastAPI backend (**${api.baseUrl}**).\n\n` +
          `**Details:** ${err instanceof Error ? err.message : "Network error"}\n\n` +
          `Start the local stack with \`run.bat\` or click **Backend Connection** in the bottom-left sidebar to switch to the live AWS EC2 server.`,
        timestamp: new Date().toISOString(),
        isError: true,
      };

      setSessions((prev) =>
        prev.map((sess) =>
          sess.id === targetSessionId
            ? { ...sess, updatedAt: new Date().toISOString(), messages: [...sess.messages, errMsg] }
            : sess
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const backendLabel =
    backendTarget === "ec2-prod"
      ? "AWS EC2 Production"
      : backendTarget === "custom"
        ? "Custom Endpoint"
        : import.meta.env.DEV
          ? "Local FastAPI (:8000)"
          : "Current Server (Same Origin)";

  return (
    <div className="app-shell">
      <div
        className={`sidebar-scrim ${sidebarOpen ? "open" : ""}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <div className="brand-lockup">
            <div className="brand-crest">BMU</div>
            <div className="brand-meta">
              <h1>BML Munjal University</h1>
              <p>Academic AI Portal</p>
            </div>
          </div>

          <button type="button" className="new-chat-btn" onClick={handleNewChat}>
            <MessageSquarePlus size={16} /> New Conversation
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary Workspace Navigation">
          <button
            type="button"
            className={`nav-item ${activeTab === "chat" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("chat");
              setSidebarOpen(false);
            }}
          >
            <MessageSquare size={16} /> Academic Assistant
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === "bookmarks" ? "active" : ""}`}
            onClick={() => {
              setActiveTab("bookmarks");
              setSidebarOpen(false);
            }}
          >
            <Bookmark size={16} /> Saved Queries
            {bookmarks.length > 0 && <span className="nav-count">{bookmarks.length}</span>}
          </button>

          {permissions.canViewBenchmark && (
            <button
              type="button"
              className={`nav-item ${activeTab === "benchmark" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("benchmark");
                setSidebarOpen(false);
              }}
            >
              <BarChart3 size={16} /> Benchmark Observatory
            </button>
          )}

          {permissions.canViewArchitecture && (
            <button
              type="button"
              className={`nav-item ${activeTab === "architecture" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("architecture");
                setSidebarOpen(false);
              }}
            >
              <Activity size={16} /> Admin Architecture &amp; Audit
            </button>
          )}
        </nav>

        <div className="sidebar-scroll">
          <div>
            <div className="sidebar-section-label">Recent Conversations</div>
            <div className="session-list">
              {sessions.map((sess) => (
                <div
                  key={sess.id}
                  role="button"
                  tabIndex={0}
                  className={`session-item ${
                    activeTab === "chat" && sess.id === activeSession.id ? "active" : ""
                  }`}
                  onClick={() => {
                    setActiveSessionId(sess.id);
                    setActiveTab("chat");
                    setSidebarOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setActiveSessionId(sess.id);
                      setActiveTab("chat");
                    }
                  }}
                >
                  <span className="session-title">{sess.title}</span>
                  <button
                    type="button"
                    className="session-delete-btn"
                    onClick={(e) => handleDeleteSession(sess.id, e)}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="sidebar-section-label">Quick Academic Topics</div>
            <div className="topic-pills">
              {QUICK_TOPICS.map((topic) => {
                const Icon = topic.icon;
                return (
                  <button
                    key={topic.label}
                    type="button"
                    className="topic-btn"
                    onClick={() => void handleSendQuery(topic.query)}
                    disabled={isSending}
                  >
                    <Icon size={14} /> {topic.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="user-profile-btn"
            onClick={() => setShowAuthModal(true)}
            title="Switch University SSO Role (RBAC)"
          >
            <div className="user-avatar-sm">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="user-profile-info">
              <div className="user-profile-name">{user.name}</div>
              <div className="user-profile-role">
                <span className={`role-badge ${permissions.badgeClass}`}>
                  {permissions.shortLabel}
                </span>
                <span>SSO</span>
              </div>
            </div>
            <UserCheck size={15} style={{ color: "var(--ink-muted)", flexShrink: 0 }} />
          </button>

          <button
            type="button"
            className="connection-btn"
            style={{ marginTop: "8px" }}
            onClick={() => setShowConnModal(true)}
            title="Configure FastAPI backend endpoint"
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
              <span className={`status-dot ${healthState}`} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {backendLabel}
              </span>
            </span>
            <Settings2 size={14} />
          </button>

          {health?.retrieval_service && (
            <div
              style={{
                fontSize: "0.7rem",
                color: "var(--ink-muted)",
                marginTop: "6px",
                paddingLeft: "4px",
              }}
            >
              BGE-1024 Retrieval: <strong>{health.retrieval_service}</strong>
            </div>
          )}
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation menu"
            >
              <Menu size={18} />
            </button>
            <div className="topbar-heading">
              <p className="topbar-title">
                {activeTab === "chat"
                  ? activeSession.title
                  : activeTab === "bookmarks"
                    ? "Saved University Queries"
                    : activeTab === "benchmark"
                      ? "100-Question Benchmark Observatory"
                      : "Admin Architecture, Security & Audit Trail"}
              </p>
              <p className="topbar-subtitle">
                BML Munjal University • {permissions.label} Tier
              </p>
            </div>
          </div>

          <div className="topbar-controls">
            {permissions.canSwitchLlmProvider && (
              <div className="segmented" role="radiogroup" aria-label="LLM Provider">
                <button
                  type="button"
                  className={`seg-btn ${llmProvider === "groq" ? "active" : ""}`}
                  onClick={() => setLlmProvider("groq")}
                  role="radio"
                  aria-checked={llmProvider === "groq"}
                >
                  <Cloud size={14} /> Groq Cloud
                </button>
                <button
                  type="button"
                  className={`seg-btn ${llmProvider === "local" ? "active" : ""}`}
                  onClick={() => setLlmProvider("local")}
                  role="radio"
                  aria-checked={llmProvider === "local"}
                >
                  <Cpu size={14} /> Local Ollama
                </button>
              </div>
            )}

            {permissions.canToggleGuardrails ? (
              <button
                type="button"
                className={`guardrail-toggle ${guardrailsEnabled ? "on" : "off"}`}
                onClick={() => setGuardrailsEnabled((v) => !v)}
                title="Toggle Dual-Stage JEV Security & Grounding Guardrails"
              >
                {guardrailsEnabled ? <ShieldCheck size={15} /> : <ShieldOff size={15} />}
                JEV Guardrails: {guardrailsEnabled ? "ON" : "OFF"}
              </button>
            ) : (
              <span className="guardrail-toggle on" style={{ cursor: "default" }}>
                <ShieldCheck size={15} /> JEV Protected
              </span>
            )}

            {permissions.canAccessPhoenixAdmin ? (
              <a
                href={phoenixUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="phoenix-ext-link"
                title="Open Admin-Only Arize Phoenix Observability Gateway (Port 6006)"
              >
                <ExternalLink size={14} /> Phoenix Admin
              </a>
            ) : (
              <button
                type="button"
                className="phoenix-ext-link locked-btn"
                onClick={() => setShowAuthModal(true)}
                title="Port 6006 Arize Phoenix is restricted to University Administrators"
              >
                <Lock size={13} /> Phoenix (Admin Only)
              </button>
            )}
          </div>
        </header>

        {activeTab === "chat" && (
          <ChatWorkspace
            user={user}
            messages={activeSession.messages}
            contextMemory={activeSession.contextMemory}
            contextCompressionEnabled={contextCompressionEnabled}
            onToggleContextCompression={() => setContextCompressionEnabled((v) => !v)}
            canInspectTrace={permissions.canInspectTrace}
            isLoading={isSending}
            onSend={(q) => void handleSendQuery(q)}
            onToggleBookmark={handleToggleBookmark}
            onSubmitFeedback={handleSubmitFeedback}
          />
        )}

        {activeTab === "bookmarks" && (
          <BookmarksView
            bookmarks={bookmarks}
            onRemoveBookmark={handleRemoveBookmark}
            onAskAgain={(q) => void handleSendQuery(q)}
          />
        )}

        {activeTab === "benchmark" && permissions.canViewBenchmark && (
          <BenchmarkObservatory api={api} />
        )}

        {activeTab === "architecture" && permissions.canViewArchitecture && (
          <SystemArchitecture
            api={api}
            phoenixUrl={phoenixUrl}
            canAccessPhoenixAdmin={permissions.canAccessPhoenixAdmin}
            auditLogs={auditLogs}
          />
        )}
      </main>

      {showConnModal && (
        <ConnectionModal
          target={backendTarget}
          customUrl={customUrl}
          onSave={handleSaveBackend}
          onClose={() => setShowConnModal(false)}
        />
      )}

      {showAuthModal && (
        <AuthModal
          currentUser={user}
          onSelectUser={(nextUser) => setUser(nextUser)}
          onClose={() => setShowAuthModal(false)}
        />
      )}
    </div>
  );
}

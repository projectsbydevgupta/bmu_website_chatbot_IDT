import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  GitBranch,
  KeyRound,
  Lock,
  RefreshCw,
  ScrollText,
  Server,
  ShieldCheck,
} from "lucide-react";
import type {
  AgentsStatus,
  AuditLogEntry,
  GuardrailsStatus,
  HealthStatus,
  PhoenixStatus,
} from "../types";
import type { createApiClient } from "../api/client";

interface SystemArchitectureProps {
  api: ReturnType<typeof createApiClient>;
  phoenixUrl: string;
  canAccessPhoenixAdmin: boolean;
  auditLogs: AuditLogEntry[];
}

export function SystemArchitecture({
  api,
  phoenixUrl,
  canAccessPhoenixAdmin,
  auditLogs,
}: SystemArchitectureProps) {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [agents, setAgents] = useState<AgentsStatus | null>(null);
  const [guardrails, setGuardrails] = useState<GuardrailsStatus | null>(null);
  const [phoenix, setPhoenix] = useState<PhoenixStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDiagnostics = async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, a, g, p] = await Promise.all([
        api.health(true),
        api.agentsStatus(),
        api.guardrailsStatus(),
        api.phoenixStatus(),
      ]);
      setHealth(h);
      setAgents(a);
      setGuardrails(g);
      setPhoenix(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach BMU backend diagnostics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDiagnostics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.baseUrl]);

  const handleExportAudit = () => {
    const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bmu-audit-trail-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h2>System Architecture, Security Gateway &amp; Audit Trail</h2>
            <p>
              Admin-only diagnostics for FastAPI Orchestrator, BGE-1024 Retrieval, LangGraph
              Tri-Agent state machine, Nginx TLS/JWT Phoenix Gateway, and persistent audit logs.
            </p>
          </div>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button type="button" className="action-btn" onClick={() => void loadDiagnostics()}>
              <RefreshCw size={15} className={loading ? "spin" : ""} /> Run Deep Health Check
            </button>
            {canAccessPhoenixAdmin && (
              <a
                href={phoenixUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="action-btn primary"
              >
                <ExternalLink size={15} /> Open Arize Phoenix (:6006)
              </a>
            )}
          </div>
        </div>

        {error && (
          <div className="guardrail-banner blocked">
            <div>
              <strong>Backend Offline or Unreachable ({api.baseUrl})</strong>
              <div>{error}</div>
            </div>
          </div>
        )}

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              FastAPI Orchestrator <Server size={15} />
            </div>
            <div className="kpi-value" style={{ fontSize: "1.35rem" }}>
              {health?.status === "ok" ? "Online" : loading ? "Checking…" : "Offline"}
            </div>
            <div className="kpi-sub">Port 8000 • LangGraph StateGraph</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              BGE-1024 Retrieval <Database size={15} />
            </div>
            <div className="kpi-value" style={{ fontSize: "1.35rem" }}>
              {health?.retrieval_service === "ok"
                ? "Online"
                : health?.retrieval_service || (loading ? "Checking…" : "Offline")}
            </div>
            <div className="kpi-sub">Port 8001 • 1,024-dim ChromaDB Cloud</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              Local LLM (Ollama) <Cpu size={15} />
            </div>
            <div className="kpi-value" style={{ fontSize: "1.35rem" }}>
              {agents?.local_llm?.reachable ? "Reachable" : loading ? "Checking…" : "Standby"}
            </div>
            <div className="kpi-sub">{agents?.local_llm?.model || "llama3.2:3b"} failover</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              Arize Phoenix <Lock size={15} />
            </div>
            <div className="kpi-value" style={{ fontSize: "1.35rem" }}>
              {phoenix?.status === "online" ? "Online" : loading ? "Checking…" : "Offline"}
            </div>
            <div className="kpi-sub">Port {phoenix?.port ?? 6006} • Admin-Only Gateway</div>
          </div>
        </div>

        <div className="panel-card">
          <h3>
            <KeyRound size={16} /> Phoenix &amp; Ingestion Secured Observability Gateway (Admin-Only)
          </h3>
          <div className="agent-grid">
            <div className="agent-card">
              <div className="agent-card-title">Port 6006 — Arize Phoenix Telemetry</div>
              <div className="agent-card-role">
                Shielded behind Nginx reverse-proxy with HTTPS TLS termination &amp; JWT RBAC
                verification so OpenTelemetry spans and latency logs remain strictly Admin-Only.
              </div>
              <div className="agent-card-meta">
                Policy: role == "admin" • Auth: OAuth2 JWT + TLS • Status: {phoenix?.status || "unknown"}
              </div>
            </div>

            <div className="agent-card">
              <div className="agent-card-title">Port 8002 — Knowledge Ingestion Service</div>
              <div className="agent-card-role">
                Protected institutional ingestion endpoint for crawling verified BMU web pages and
                upserting 1,024-d BGE embeddings into ChromaDB Cloud.
              </div>
              <div className="agent-card-meta">
                Policy: role == "admin" • Reverse Proxy: Nginx TLS • Non-Admin Access: Blocked (403)
              </div>
            </div>
          </div>
        </div>

        <div className="panel-card">
          <h3>
            <GitBranch size={16} /> LangGraph Multi-Agent Pipeline
          </h3>
          {agents?.agents?.length ? (
            <div className="agent-grid">
              {agents.agents.map((ag) => (
                <div className="agent-card" key={ag.name}>
                  <div className="agent-card-title">{ag.name}</div>
                  <div className="agent-card-role">{ag.role}</div>
                  <div className="agent-card-meta">
                    {ag.model
                      ? `Model: ${ag.model} • Key ${ag.key_configured ? "Configured" : "Missing"}`
                      : `Endpoint: ${ag.endpoint || "Internal"}`}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              {loading ? "Loading active LangGraph agents…" : "Connect to backend to inspect active agents."}
            </div>
          )}
        </div>

        <div className="panel-card">
          <h3>
            <ShieldCheck size={16} /> Dual-Stage JEV Guardrails{" "}
            {guardrails?.engine && (
              <span className="pill guard-passed" style={{ marginLeft: "auto" }}>
                Engine: {guardrails.engine}
              </span>
            )}
          </h3>
          {guardrails?.active_guardrails?.length ? (
            <div className="guardrail-list">
              {guardrails.active_guardrails.map((item) => (
                <div className="guardrail-item" key={item}>
                  <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              {loading ? "Loading JEV guardrail specifications…" : "No guardrail metadata available."}
            </div>
          )}
        </div>

        <div className="panel-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "14px" }}>
            <h3 style={{ margin: 0 }}>
              <ScrollText size={16} /> Persistent Audit Trail &amp; Feedback Store ({auditLogs.length})
            </h3>
            <button
              type="button"
              className="action-btn"
              onClick={handleExportAudit}
              disabled={auditLogs.length === 0}
            >
              <Download size={14} /> Export Audit JSON
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <div className="empty-state">
              No interaction audit records logged yet. Queries, RBAC roles, guardrail decisions, and
              user feedback scores are automatically recorded here.
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>User &amp; Role</th>
                    <th>Query</th>
                    <th>Provider / Memory</th>
                    <th>Guardrail</th>
                    <th>Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.slice(0, 30).map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: "nowrap", fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{entry.userRole.toUpperCase()}</div>
                        <div style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>{entry.userEmail}</div>
                      </td>
                      <td>{entry.query}</td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.76rem" }}>
                        {entry.llmProvider} • {Math.round(entry.latencyMs)}ms
                        {entry.contextCompressed ? " • compressed" : ""}
                      </td>
                      <td>
                        <span
                          className={`pill ${
                            entry.guardrailStatus === "blocked"
                              ? "guard-blocked"
                              : entry.guardrailStatus === "flagged" || entry.guardrailStatus === "bypassed"
                                ? "guard-flagged"
                                : "guard-passed"
                          }`}
                        >
                          {entry.guardrailStatus}
                        </span>
                      </td>
                      <td style={{ fontFamily: "var(--font-mono)", fontSize: "0.76rem" }}>
                        {entry.feedback === "up"
                          ? "Helpful (+1)"
                          : entry.feedback === "down"
                            ? "Flagged (-1)"
                            : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


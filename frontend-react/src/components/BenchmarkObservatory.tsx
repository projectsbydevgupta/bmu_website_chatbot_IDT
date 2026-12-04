import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  Target,
  X,
} from "lucide-react";
import type { EvaluationResultRow, EvaluationSummary } from "../types";
import type { createApiClient } from "../api/client";

interface BenchmarkObservatoryProps {
  api: ReturnType<typeof createApiClient>;
}

export function BenchmarkObservatory({ api }: BenchmarkObservatoryProps) {
  const [summary, setSummary] = useState<EvaluationSummary | null>(null);
  const [results, setResults] = useState<EvaluationResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [selectedRow, setSelectedRow] = useState<EvaluationResultRow | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumData, resData] = await Promise.all([
        api.evaluationSummary(),
        api.evaluationResults(),
      ]);
      setSummary(sumData || null);
      setResults(Array.isArray(resData) ? resData : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evaluation data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.baseUrl]);

  const groq = summary?.groq_summary || {};
  const categories = useMemo(() => {
    const set = new Set<string>();
    results.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return ["ALL", ...Array.from(set).sort()];
  }, [results]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((row) => {
      if (categoryFilter !== "ALL" && row.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(row.question || "")
          .toLowerCase()
          .includes(q) ||
        String(row.category || "")
          .toLowerCase()
          .includes(q) ||
        String(row.groq?.answer || "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [results, search, categoryFilter]);

  const ragasMetrics = [
    { label: "Relevance", value: groq.avg_relevance ?? 0 },
    { label: "Faithfulness", value: groq.avg_faithfulness ?? 0 },
    { label: "Completeness", value: groq.avg_completeness ?? 0 },
    { label: "Conciseness", value: groq.avg_conciseness ?? 0 },
    { label: "Correctness", value: groq.avg_correctness ?? 0 },
  ];

  const categoryEntries = Object.entries(groq.category_scores || {}).sort((a, b) => b[1] - a[1]);

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h2>100-Question Benchmark Observatory</h2>
            <p>
              RAGAS quality dimensions, JEV guardrail accuracy, and latency telemetry across 20 BMU
              academic categories.
            </p>
          </div>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button type="button" className="action-btn" onClick={() => void loadData()}>
              <RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh
            </button>
            <a
              href={api.exportCsvUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="action-btn primary"
            >
              <Download size={15} /> Export CSV
            </a>
          </div>
        </div>

        {error && (
          <div className="guardrail-banner blocked">
            <div>
              <strong>Unable to load benchmark telemetry from {api.baseUrl}</strong>
              <div>{error}</div>
            </div>
          </div>
        )}

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              Composite RAGAS <BarChart3 size={15} />
            </div>
            <div className="kpi-value">
              {groq.avg_final_score !== undefined ? `${groq.avg_final_score.toFixed(2)} / 5.0` : "—"}
            </div>
            <div className="kpi-sub">
              {groq.total_evaluated ?? results.length} evaluated • Model:{" "}
              {summary?.metadata?.groq_model || "Groq Cloud"}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              Guardrail Accuracy <ShieldCheck size={15} />
            </div>
            <div className="kpi-value">
              {groq.guardrail_accuracy !== undefined
                ? `${Math.round(groq.guardrail_accuracy * 100)}%`
                : "—"}
            </div>
            <div className="kpi-sub">Dual-stage JEV input &amp; output protection</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              Retrieval Hit Rate <Target size={15} />
            </div>
            <div className="kpi-value">
              {groq.retrieval_hit_rate !== undefined
                ? `${Math.round(groq.retrieval_hit_rate * 100)}%`
                : "—"}
            </div>
            <div className="kpi-sub">BGE-1024 Dense + BM25 Hybrid Rank</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              Median / P95 Latency <Clock size={15} />
            </div>
            <div className="kpi-value">
              {groq.latency_median_ms !== undefined
                ? `${(groq.latency_median_ms / 1000).toFixed(1)}s`
                : "—"}
            </div>
            <div className="kpi-sub">
              P95:{" "}
              {groq.latency_p95_ms !== undefined
                ? `${(groq.latency_p95_ms / 1000).toFixed(1)}s`
                : "—"}
            </div>
          </div>
        </div>

        <div className="two-col">
          <div className="panel-card">
            <h3>
              <Activity size={16} /> RAGAS Quality Dimensions (0–5 Scale)
            </h3>
            <div className="bar-list">
              {ragasMetrics.map((m) => (
                <div className="bar-row" key={m.label}>
                  <div className="bar-row-head">
                    <strong>{m.label}</strong>
                    <span style={{ fontFamily: "var(--font-mono)" }}>{m.value.toFixed(2)} / 5.0</span>
                  </div>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${Math.min(100, Math.max(0, (m.value / 5) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-card">
            <h3>
              <BarChart3 size={16} /> Top Academic Categories
            </h3>
            {categoryEntries.length === 0 ? (
              <div className="empty-state">No category metrics available yet.</div>
            ) : (
              <div
                className="bar-list"
                style={{ maxHeight: "260px", overflowY: "auto", paddingRight: "6px" }}
              >
                {categoryEntries.map(([cat, score]) => (
                  <div className="bar-row" key={cat}>
                    <div className="bar-row-head">
                      <span>{cat}</span>
                      <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>
                        {Number(score).toFixed(2)}
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.min(100, (Number(score) / 5) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="panel-card">
          <h3>
            <Search size={16} /> Question-Level Evaluation Explorer ({filteredRows.length})
          </h3>
          <div className="filter-bar">
            <input
              type="text"
              className="filter-input"
              placeholder="Search questions, categories, or model answers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="filter-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === "ALL" ? "All Categories" : c}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="empty-state">Loading benchmark evaluation records…</div>
          ) : filteredRows.length === 0 ? (
            <div className="empty-state">No evaluation entries match the active filters.</div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: "60px" }}>ID</th>
                    <th style={{ width: "180px" }}>Category</th>
                    <th>Question</th>
                    <th style={{ width: "110px" }}>Score</th>
                    <th style={{ width: "120px" }}>Guardrail</th>
                    <th style={{ width: "90px" }}>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.slice(0, 50).map((row, idx) => {
                    const rowId = row.id ?? row.question_id ?? idx + 1;
                    const g = row.groq || {};
                    const status = g.guardrail_status || "passed";
                    return (
                      <tr key={String(rowId)}>
                        <td style={{ fontFamily: "var(--font-mono)" }}>#{rowId}</td>
                        <td>{row.category || "General"}</td>
                        <td>{row.question}</td>
                        <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>
                          {g.final_score !== undefined ? `${Number(g.final_score).toFixed(2)}/5` : "—"}
                        </td>
                        <td>
                          <span
                            className={`pill ${
                              status === "blocked"
                                ? "guard-blocked"
                                : status === "flagged"
                                  ? "guard-flagged"
                                  : "guard-passed"
                            }`}
                          >
                            {status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="action-btn"
                            style={{ padding: "4px 10px", fontSize: "0.75rem" }}
                            onClick={() => setSelectedRow(row)}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedRow && (
        <div className="modal-backdrop" onClick={() => setSelectedRow(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Benchmark Question #{selectedRow.id ?? selectedRow.question_id}</h3>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setSelectedRow(null)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ fontWeight: 600, marginTop: 0 }}>{selectedRow.question}</p>
            <div className="msg-badges" style={{ marginBottom: "14px" }}>
              <span className="pill groq">{selectedRow.category || "General"}</span>
              {selectedRow.difficulty && <span className="pill latency">{selectedRow.difficulty}</span>}
              {selectedRow.groq?.latency_ms !== undefined && (
                <span className="pill latency">{Math.round(selectedRow.groq.latency_ms)} ms</span>
              )}
            </div>
            {selectedRow.expected_answer && (
              <div style={{ marginBottom: "14px" }}>
                <div className="sidebar-section-label" style={{ padding: 0 }}>
                  Reference Ground Truth
                </div>
                <div className="trace-step">{selectedRow.expected_answer}</div>
              </div>
            )}
            <div>
              <div className="sidebar-section-label" style={{ padding: 0 }}>
                Groq Cloud Model Response
              </div>
              <div className="trace-step" style={{ whiteSpace: "pre-wrap" }}>
                {selectedRow.groq?.answer || "No recorded output."}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


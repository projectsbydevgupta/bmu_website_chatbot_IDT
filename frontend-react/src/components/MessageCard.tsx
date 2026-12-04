import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Cpu,
  ExternalLink,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { ChatMessage } from "../types";

interface MessageCardProps {
  message: ChatMessage;
  canInspectTrace: boolean;
  onToggleBookmark: (message: ChatMessage) => void;
  onSubmitFeedback: (messageId: string, helpful: "up" | "down") => void;
}

function safeHttpUrl(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // ignore malformed url
  }
  return null;
}

function formatTotalLatency(message: ChatMessage): string | null {
  if (!message.agentTrace || message.agentTrace.length === 0) return null;
  const total = message.agentTrace.reduce((sum, step) => sum + Number(step.latency_ms ?? 0), 0);
  if (total <= 0) return null;
  return total >= 1000 ? `${(total / 1000).toFixed(2)}s` : `${Math.round(total)}ms`;
}

export function MessageCard({
  message,
  canInspectTrace,
  onToggleBookmark,
  onSubmitFeedback,
}: MessageCardProps) {
  const [copied, setCopied] = useState(false);
  const [showSources, setShowSources] = useState(true);
  const [showTrace, setShowTrace] = useState(false);
  const [showContext, setShowContext] = useState(false);

  if (message.role === "user") {
    return (
      <div className="msg-row user">
        <div className="msg-bubble-user">{message.content}</div>
      </div>
    );
  }

  const guardrail = message.guardrail;
  const isBlocked = guardrail?.status === "blocked";
  const isFlagged = guardrail?.status === "flagged";
  const isBypassed = guardrail?.status === "bypassed";
  const isRetrievalGated = guardrail?.action === "retrieval_gated";
  const totalLatency = formatTotalLatency(message);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <div className="msg-row assistant">
      <div className="msg-avatar assistant" aria-hidden="true">
        BMU
      </div>

      <article
        className={`msg-card-assistant ${isBlocked ? "blocked" : ""} ${message.isError ? "error" : ""}`}
      >
        <div className="msg-header">
          <div className="msg-badges">
            {message.llmProvider && (
              <span className={`pill ${message.llmProvider === "local" ? "local" : "groq"}`}>
                {message.llmProvider === "local" ? (
                  <>
                    <Cpu size={12} /> Local LLM (Ollama)
                  </>
                ) : (
                  <>
                    <Cloud size={12} /> Cloud LLM (Groq)
                  </>
                )}
              </span>
            )}

            {typeof message.guardrailsEnabled === "boolean" && (
              <span
                className={`pill ${
                  isBlocked
                    ? "guard-blocked"
                    : isFlagged || isBypassed || isRetrievalGated
                      ? "guard-flagged"
                      : "guard-passed"
                }`}
              >
                {isBlocked ? (
                  <>
                    <ShieldAlert size={12} /> Blocked by JEV
                  </>
                ) : !message.guardrailsEnabled || isBypassed ? (
                  <>
                    <ShieldOff size={12} /> Guardrails OFF
                  </>
                ) : isFlagged ? (
                  <>
                    <AlertTriangle size={12} /> Grounding Notice
                  </>
                ) : (
                  <>
                    <ShieldCheck size={12} /> JEV Verified
                  </>
                )}
              </span>
            )}

            {totalLatency && <span className="pill latency">{totalLatency}</span>}
          </div>

          <div className="msg-actions">
            {!message.isError && (
              <>
                <button
                  type="button"
                  className={`copy-btn ${message.feedback?.helpful === "up" ? "active-up" : ""}`}
                  onClick={() => onSubmitFeedback(message.id, "up")}
                  title="Mark response helpful"
                  aria-label="Mark response helpful"
                >
                  <ThumbsUp size={13} />
                </button>
                <button
                  type="button"
                  className={`copy-btn ${message.feedback?.helpful === "down" ? "active-down" : ""}`}
                  onClick={() => onSubmitFeedback(message.id, "down")}
                  title="Report inaccurate or unhelpful answer"
                  aria-label="Report inaccurate answer"
                >
                  <ThumbsDown size={13} />
                </button>
                <button
                  type="button"
                  className={`copy-btn ${message.bookmarked ? "active-bookmark" : ""}`}
                  onClick={() => onToggleBookmark(message)}
                  title={message.bookmarked ? "Remove bookmark" : "Bookmark university query"}
                >
                  <Bookmark size={13} fill={message.bookmarked ? "currentColor" : "none"} />
                  {message.bookmarked ? "Saved" : "Save"}
                </button>
              </>
            )}
            <button type="button" className="copy-btn" onClick={handleCopy} title="Copy answer">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        {guardrail && (isBlocked || isFlagged || isBypassed || isRetrievalGated) && (
          <div
            className={`guardrail-banner ${
              isBlocked
                ? "blocked"
                : isRetrievalGated
                  ? "retrieval_gated"
                  : isFlagged
                    ? "flagged"
                    : "bypassed"
            }`}
          >
            {isBlocked ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
            <div>
              <strong>
                {isBlocked
                  ? "JEV Input/Output Guardrail Blocked"
                  : isRetrievalGated
                    ? "Relevance Gated — Low Knowledge Base Match"
                    : isFlagged
                      ? "JEV Output Verification Disclaimer"
                      : "Guardrails Bypassed (Unconstrained Output)"}
              </strong>
              {guardrail.reason && <div>{guardrail.reason}</div>}
            </div>
          </div>
        )}

        <div className="markdown-body">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
        </div>

        {(message.sources?.length ||
          (canInspectTrace && (message.agentTrace?.length || message.vettedContext))) && (
          <div className="msg-extras">
            {message.sources && message.sources.length > 0 && (
              <div className="extra-box">
                <button
                  type="button"
                  className="extra-toggle"
                  onClick={() => setShowSources((v) => !v)}
                >
                  <span className="extra-toggle-left">
                    <BookOpen size={14} />
                    Verified BMU References ({message.sources.length})
                  </span>
                  {showSources ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {showSources && (
                  <div className="extra-body">
                    <div className="source-list">
                      {message.sources.map((src, idx) => {
                        const href = safeHttpUrl(src.url);
                        return (
                          <div className="source-row" key={`${src.url}-${idx}`}>
                            {href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="source-link"
                              >
                                <ExternalLink size={13} />
                                <span>{src.url}</span>
                              </a>
                            ) : (
                              <span className="source-link">{src.url || "BMU Official Record"}</span>
                            )}
                            <span className="score-tag">
                              score {Number(src.score ?? 0).toFixed(3)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {canInspectTrace && message.agentTrace && message.agentTrace.length > 0 && (
              <div className="extra-box">
                <button
                  type="button"
                  className="extra-toggle"
                  onClick={() => setShowTrace((v) => !v)}
                >
                  <span className="extra-toggle-left">
                    <GitBranch size={14} />
                    LangGraph Multi-Agent Execution Trace ({message.agentTrace.length} steps)
                  </span>
                  {showTrace ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {showTrace && (
                  <div className="extra-body">
                    <div className="trace-list">
                      {message.agentTrace.map((step, i) => (
                        <div className="trace-step" key={`${step.agent}-${i}`}>
                          <div className="trace-step-head">
                            <span className="trace-agent-name">
                              {i + 1}. {step.agent}
                            </span>
                            <span className="trace-latency">
                              {Math.round(Number(step.latency_ms ?? 0))} ms
                            </span>
                          </div>
                          {step.details && Object.keys(step.details).length > 0 && (
                            <div className="trace-details">
                              {JSON.stringify(step.details, null, 2)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {canInspectTrace && message.vettedContext && (
              <div className="extra-box">
                <button
                  type="button"
                  className="extra-toggle"
                  onClick={() => setShowContext((v) => !v)}
                >
                  <span className="extra-toggle-left">
                    <ShieldCheck size={14} />
                    Audited Knowledge Base Context
                  </span>
                  {showContext ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {showContext && (
                  <div className="extra-body">
                    <div className="trace-details">{message.vettedContext}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </article>
    </div>
  );
}


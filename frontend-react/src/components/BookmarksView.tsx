import { Bookmark, ExternalLink, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { BookmarkedQuery } from "../types";
import { ROLE_PERMISSIONS } from "../utils/contextAndRbac";

interface BookmarksViewProps {
  bookmarks: BookmarkedQuery[];
  onRemoveBookmark: (id: string) => void;
  onAskAgain: (query: string) => void;
}

export function BookmarksView({ bookmarks, onRemoveBookmark, onAskAgain }: BookmarksViewProps) {
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) => b.query.toLowerCase().includes(q) || b.answer.toLowerCase().includes(q)
    );
  }, [bookmarks, search]);

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h2>Bookmarked University Queries</h2>
            <p>
              Persistent institutional knowledge store — saved BMU admissions, fee, scholarship,
              and academic guidance answers synchronized across sessions.
            </p>
          </div>
          <span className="pill groq">{bookmarks.length} Saved Records</span>
        </div>

        <div className="panel-card">
          <div className="filter-bar">
            <div style={{ position: "relative", flex: 1, minWidth: "240px" }}>
              <Search
                size={15}
                style={{
                  position: "absolute",
                  left: "11px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--ink-muted)",
                }}
              />
              <input
                type="text"
                className="filter-input"
                style={{ width: "100%", paddingLeft: "34px" }}
                placeholder="Search bookmarked university answers..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state">
              <Bookmark size={28} style={{ opacity: 0.4, marginBottom: "8px" }} />
              <div>
                {bookmarks.length === 0
                  ? "No bookmarked queries yet. Click the Bookmark icon on any assistant answer to save it here."
                  : "No bookmarks match your search query."}
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {filtered.map((item) => (
                <article key={item.id} className="bookmark-card">
                  <div className="bookmark-card-head">
                    <div>
                      <div className="bookmark-question">{item.query}</div>
                      <div className="bookmark-meta">
                        Saved {new Date(item.savedAt).toLocaleString()} •{" "}
                        {ROLE_PERMISSIONS[item.savedByRole]?.label || item.savedByRole}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="action-btn"
                        style={{ padding: "5px 10px", fontSize: "0.76rem" }}
                        onClick={() => onAskAgain(item.query)}
                      >
                        Re-run Query
                      </button>
                      <button
                        type="button"
                        className="copy-btn"
                        onClick={() => onRemoveBookmark(item.id)}
                        title="Remove bookmark"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="markdown-body" style={{ fontSize: "0.88rem" }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.answer}</ReactMarkdown>
                  </div>
                  {item.sources.length > 0 && (
                    <div className="source-list" style={{ marginTop: "10px" }}>
                      {item.sources.slice(0, 3).map((src, i) => (
                        <div className="source-row" key={`${src.url}-${i}`}>
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="source-link"
                          >
                            <ExternalLink size={12} /> {src.url}
                          </a>
                          <span className="score-tag">score {Number(src.score ?? 0).toFixed(3)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

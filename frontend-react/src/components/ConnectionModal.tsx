import { useState } from "react";
import { Server, X } from "lucide-react";
import type { BackendTarget } from "../types";
import { EC2_PROD_URL } from "../api/client";

interface ConnectionModalProps {
  target: BackendTarget;
  customUrl: string;
  onSave: (target: BackendTarget, customUrl: string) => void;
  onClose: () => void;
}

export function ConnectionModal({ target, customUrl, onSave, onClose }: ConnectionModalProps) {
  const [selected, setSelected] = useState<BackendTarget>(target);
  const [urlInput, setUrlInput] = useState(customUrl);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(selected, urlInput.trim() || "http://127.0.0.1:8000");
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Server size={18} /> Backend Connection
          </h3>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleApply}>
          <label className={`radio-option ${selected === "local-proxy" ? "selected" : ""}`}>
            <input
              type="radio"
              name="backendTarget"
              checked={selected === "local-proxy"}
              onChange={() => setSelected("local-proxy")}
            />
            <div>
              <strong>
                {import.meta.env.DEV
                  ? "Local FastAPI Server (Recommended for Dev)"
                  : "Current Server (Same Origin — Recommended)"}
              </strong>
              <span>
                {import.meta.env.DEV
                  ? "Vite Proxy /api → http://127.0.0.1:8000"
                  : "Directly connects to this FastAPI host"}
              </span>
            </div>
          </label>

          <label className={`radio-option ${selected === "ec2-prod" ? "selected" : ""}`}>
            <input
              type="radio"
              name="backendTarget"
              checked={selected === "ec2-prod"}
              onChange={() => setSelected("ec2-prod")}
            />
            <div>
              <strong>AWS EC2 Live Production Instance</strong>
              <span>{EC2_PROD_URL}</span>
            </div>
          </label>

          <label className={`radio-option ${selected === "custom" ? "selected" : ""}`}>
            <input
              type="radio"
              name="backendTarget"
              checked={selected === "custom"}
              onChange={() => setSelected("custom")}
            />
            <div style={{ flex: 1 }}>
              <strong>Custom FastAPI Endpoint</strong>
              <input
                type="url"
                className="filter-input"
                style={{ width: "100%", marginTop: "8px" }}
                placeholder="http://127.0.0.1:8000"
                value={urlInput}
                onFocus={() => setSelected("custom")}
                onChange={(e) => setUrlInput(e.target.value)}
              />
            </div>
          </label>

          <div
            style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "16px" }}
          >
            <button type="button" className="action-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="action-btn primary">
              Save &amp; Reconnect
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


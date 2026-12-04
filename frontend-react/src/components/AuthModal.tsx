import { useState } from "react";
import { Check, Lock, Shield, UserCheck, X } from "lucide-react";
import type { UniversityUser, UserRole } from "../types";
import { DEMO_UNIVERSITY_PROFILES, ROLE_PERMISSIONS } from "../utils/contextAndRbac";

interface AuthModalProps {
  currentUser: UniversityUser;
  onSelectUser: (user: UniversityUser) => void;
  onClose: () => void;
}

const ROLE_ORDER: UserRole[] = ["applicant", "student", "faculty", "admin"];

export function AuthModal({ currentUser, onSelectUser, onClose }: AuthModalProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>(currentUser.role);
  const [customEmail, setCustomEmail] = useState(currentUser.email);

  const handleRolePick = (role: UserRole) => {
    setSelectedRole(role);
    setCustomEmail(DEMO_UNIVERSITY_PROFILES[role].email);
  };

  const handleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const base = DEMO_UNIVERSITY_PROFILES[selectedRole];
    onSelectUser({
      ...base,
      email: customEmail.trim() || base.email,
      signedInAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "620px" }}>
        <div className="modal-head">
          <h3 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <UserCheck size={19} /> BMU SSO &amp; Role-Based Access (RBAC)
          </h3>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "var(--ink-secondary)" }}>
          Authenticate via OAuth2 / Google Workspace (<code>@bmu.edu.in</code>). Permissions for
          Arize Phoenix Observability (Port 6006), Ingestion (Port 8002), Benchmark Analytics, and
          Guardrail Controls enforce strict institutional RBAC tiers.
        </p>

        <form onSubmit={handleSignIn}>
          <div style={{ display: "grid", gap: "8px", marginBottom: "14px" }}>
            {ROLE_ORDER.map((role) => {
              const profile = DEMO_UNIVERSITY_PROFILES[role];
              const perms = ROLE_PERMISSIONS[role];
              const isSelected = selectedRole === role;

              return (
                <label
                  key={role}
                  className={`radio-option ${isSelected ? "selected" : ""}`}
                  style={{ marginBottom: 0 }}
                >
                  <input
                    type="radio"
                    name="bmuRole"
                    checked={isSelected}
                    onChange={() => handleRolePick(role)}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                      <strong>{perms.label}</strong>
                      <span className={`role-badge ${perms.badgeClass}`}>{perms.shortLabel}</span>
                    </div>
                    <div style={{ fontSize: "0.77rem", color: "var(--ink-secondary)", marginTop: "2px" }}>
                      {profile.name} • {profile.department}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
                      <span className="perm-tag ok">
                        <Check size={11} /> Academic Chat &amp; Bookmarks
                      </span>
                      {perms.canViewBenchmark ? (
                        <span className="perm-tag ok">
                          <Check size={11} /> Benchmarks
                        </span>
                      ) : (
                        <span className="perm-tag locked">
                          <Lock size={11} /> Benchmarks Restricted
                        </span>
                      )}
                      {perms.canAccessPhoenixAdmin ? (
                        <span className="perm-tag admin">
                          <Shield size={11} /> Phoenix :6006 &amp; Ingestion :8002 Admin Gateway
                        </span>
                      ) : (
                        <span className="perm-tag locked">
                          <Lock size={11} /> Phoenix Admin-Only
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <div style={{ marginBottom: "16px" }}>
            <label
              htmlFor="ssoEmailInput"
              style={{ display: "block", fontSize: "0.76rem", fontWeight: 700, marginBottom: "5px", color: "var(--ink-muted)", textTransform: "uppercase" }}
            >
              Google Workspace / OAuth2 Institutional Email
            </label>
            <input
              id="ssoEmailInput"
              type="email"
              className="filter-input"
              style={{ width: "100%" }}
              value={customEmail}
              onChange={(e) => setCustomEmail(e.target.value)}
              required
            />
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
            <button type="button" className="action-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="action-btn primary">
              Continue with BMU SSO ({ROLE_PERMISSIONS[selectedRole].shortLabel})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

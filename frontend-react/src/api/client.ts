import type {
  AgentsStatus,
  AskRequest,
  AskResponse,
  BackendTarget,
  EvaluationResultRow,
  EvaluationSummary,
  GuardrailsStatus,
  HealthStatus,
  PhoenixStatus,
} from "../types";

export const EC2_PROD_URL = "http://13.51.178.39:8000";
export const LOCAL_PROXY_PREFIX = "/api";

const STORAGE_KEY_TARGET = "bmu_backend_target";
const STORAGE_KEY_CUSTOM_URL = "bmu_backend_custom_url";

export function getSavedBackendConfig(): { target: BackendTarget; customUrl: string } {
  try {
    const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
    const savedTarget = localStorage.getItem(STORAGE_KEY_TARGET) as BackendTarget | null;
    const savedCustom =
      localStorage.getItem(STORAGE_KEY_CUSTOM_URL) || envUrl || "http://127.0.0.1:8000";
    if (savedTarget === "local-proxy" || savedTarget === "ec2-prod" || savedTarget === "custom") {
      return { target: savedTarget, customUrl: savedCustom };
    }
    if (envUrl) {
      return { target: "custom", customUrl: envUrl };
    }
  } catch {
    // ignore storage errors
  }
  return { target: "local-proxy", customUrl: "http://127.0.0.1:8000" };
}

export function saveBackendConfig(target: BackendTarget, customUrl: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_TARGET, target);
    localStorage.setItem(STORAGE_KEY_CUSTOM_URL, customUrl);
  } catch {
    // ignore storage errors
  }
}

export function resolveApiBaseUrl(target: BackendTarget, customUrl: string): string {
  if (target === "ec2-prod") return EC2_PROD_URL;
  if (target === "custom") return customUrl.replace(/\/+$/, "");
  return import.meta.env.DEV ? LOCAL_PROXY_PREFIX : "";
}

export function resolvePhoenixUrl(target: BackendTarget, customUrl: string): string {
  if (target === "ec2-prod") return "http://13.51.178.39:6006";
  if (target === "custom") {
    try {
      const parsed = new URL(customUrl);
      return `${parsed.protocol}//${parsed.hostname}:6006`;
    } catch {
      return "http://127.0.0.1:6006";
    }
  }
  const host =
    typeof window !== "undefined" && window.location.hostname
      ? window.location.hostname
      : "127.0.0.1";
  return `http://${host}:6006`;
}

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 45000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) {
      let detail = `HTTP ${res.status} ${res.statusText}`;
      try {
        const body = await res.json();
        if (body?.detail) detail = String(body.detail);
      } catch {
        // fallback to status text
      }
      throw new Error(detail);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Request timed out while waiting for the BMU backend.");
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export function createApiClient(baseUrl: string) {
  const prefix = baseUrl.replace(/\/+$/, "");

  return {
    baseUrl: prefix || "(same origin)",

    ask(payload: AskRequest): Promise<AskResponse> {
      return fetchJson<AskResponse>(
        `${prefix}/ask`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        60000
      );
    },

    health(deep = true): Promise<HealthStatus> {
      return fetchJson<HealthStatus>(
        `${prefix}/health?deep=${deep ? "true" : "false"}`,
        undefined,
        6000
      );
    },

    agentsStatus(): Promise<AgentsStatus> {
      return fetchJson<AgentsStatus>(`${prefix}/agents/status`, undefined, 6000);
    },

    guardrailsStatus(): Promise<GuardrailsStatus> {
      return fetchJson<GuardrailsStatus>(`${prefix}/guardrails/status`, undefined, 6000);
    },

    phoenixStatus(): Promise<PhoenixStatus> {
      return fetchJson<PhoenixStatus>(`${prefix}/phoenix-status`, undefined, 5000);
    },

    evaluationSummary(): Promise<EvaluationSummary> {
      return fetchJson<EvaluationSummary>(`${prefix}/evaluation/summary`, undefined, 10000);
    },

    evaluationResults(): Promise<EvaluationResultRow[]> {
      return fetchJson<EvaluationResultRow[]>(`${prefix}/evaluation/results`, undefined, 15000);
    },

    exportCsvUrl(): string {
      return `${prefix}/evaluation/export/csv`;
    },
  };
}


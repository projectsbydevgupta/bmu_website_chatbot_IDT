# BMU Website Chatbot 2.0: Agentic RAG System

[![Production Status](https://img.shields.io/badge/Production-Live%20on%20AWS%20EC2-22c55e?style=for-the-badge&logo=amazonaws&logoColor=white)](http://13.51.178.39:8000/dashboard/)
[![CI/CD Quality Gate](https://img.shields.io/badge/CI%2FCD%20Gate-20%2F20%20Tests%20Passing-38bdf8?style=for-the-badge&logo=githubactions&logoColor=white)](https://github.com/projectsbydevgupta/bmu_website_chatbot_IDT/actions)
[![LangGraph](https://img.shields.io/badge/LangGraph-Tri--Agent%20RAG-f59e0b?style=for-the-badge&logo=langchain&logoColor=white)](https://langchain-ai.github.io/langgraph/)
[![Embeddings](https://img.shields.io/badge/BGE--Large-1%2C024--dim%20Dense%20Vectors-818cf8?style=for-the-badge)](https://huggingface.co/BAAI/bge-large-en-v1.5)
[![Arize Phoenix](https://img.shields.io/badge/Arize%20Phoenix-Observability-ec4899?style=for-the-badge)](http://13.51.178.39:6006/)

An enterprise-grade, institutional Agentic Retrieval-Augmented Generation (RAG) assistant for **BML Munjal University (BMU)**. Built on a decoupled multi-microservice architecture with an autonomous 3-agent LangGraph workflow, dual-stage JEV Guardrails, BGE-1024 dense vector retrieval over ChromaDB Cloud, full OpenTelemetry observability via Arize Phoenix, and automated GitHub Actions CI/CD.

---

## 🌐 Live Production Endpoints (AWS EC2)

| Service | Endpoint | Status | Description |
| :--- | :--- | :--- | :--- |
| **BMU Chatbot & Dashboard** | [http://13.51.178.39:8000/dashboard/](http://13.51.178.39:8000/dashboard/) | 🟢 **Live** | Web chat interface & Obsidian Telemetry dashboard |
| **API Docs (Swagger UI)** | [http://13.51.178.39:8000/docs](http://13.51.178.39:8000/docs) | 🟢 **Live** | OpenAPI endpoints specification (`/ask`, `/health`) |
| **BGE-1024 Retrieval Service** | [http://13.51.178.39:8001/health](http://13.51.178.39:8001/health) | 🟢 **Live** | Isolated BGE-Large 1,024-d semantic embedding server |
| **Arize Phoenix Observability** | [http://13.51.178.39:6006/](http://13.51.178.39:6006/) | 🟢 **Live** | Real-time OpenTelemetry trace waterfall & latency logs |

---

## 🏛️ System Architecture

```text
                      [ Student / User Browser ]
                                  │
                                  ▼
           [ AWS EC2 Cloud Instance: 13.51.178.39 (Ubuntu 24.04 LTS) ]
 ┌────────────────────────────────────────────────────────────────────────┐
 │                                                                        │
 │  PORT 8000: FastAPI Orchestrator (semantic.py)                         │
 │  ├── Frontend Chat UI & Obsidian Telemetry Analytics Dashboard         │
 │  ├── Stage 1 & Stage 2 JEV Guardrails (Pre & Post-Inference Checks)    │
 │  └── LangGraph Tri-Agent State Machine                                │
 │      ├── Agent 1: Query Specialist (Intent & Keyword Refinement)       │
 │      ├── Agent 2: Context Auditor (Evidence Sufficiency Verification)  │
 │      └── Agent 3: Response Synthesizer (Grounded Answer Generation)    │
 │                 │                              │                       │
 │    (HTTP Calls) │                              │ (OpenTelemetry OTLP)  │
 │                 ▼                              ▼                       │
 │  PORT 8001: Retrieval Microservice      PORT 6006: Arize Phoenix       │
 │  ├── BAAI/bge-large-en-v1.5             ├── OTLP Span Collection       │
 │  ├── 1,024-dim Vector Encoding          ├── Per-Agent Latency (p50/p95)│
 │  └── Hybrid Rank (0.70 Sem + 0.30 Lex)  └── Token Cost Tracking        │
 │                 │                                                      │
 └─────────────────┼──────────────────────────────────────────────────────┘
                   ▼
      [ ChromaDB Cloud Collection ]
          "bmu_bge_knowledge"
     (1,258 Verified BMU Documents)
```

---

## 🚀 Key Technical Highlights

### 1. High-Density BGE-1024 Retrieval Engine
* Migrated from 384-d MiniLM to **`BAAI/bge-large-en-v1.5` (1,024 dimensions)** with automatic metric-aware distance normalization (`cosine` vs. squared $L_2$).
* **+70% higher semantic retrieval precision** on university terminology (programs, specializations, cut-offs).
* Hybrid scoring formula: $\text{Score} = 0.70 \times \text{Semantic Similarity} + 0.30 \times \text{Stopword-Filtered Lexical Overlap}$ computed against the unexpanded `raw_query` and Agent 1 `keywords`.
* Zero external API rate limits (100% self-hosted inference on Port 8001) plus **real in-process ChromaDB fallback** (`in_process_fallback`) if Port 8001 is temporarily unreachable, while keeping `sentence_transformers` lazily unloaded during normal microservice operation.

### 2. Autonomous Tri-Agent LangGraph State Machine
* **Agent 1 (Query Specialist):** Reformulates casual student questions into precise academic search queries, preserves faculty/role expansions, and extracts structured `keywords` passed to hybrid retrieval.
* **Tool (Hybrid Retrieval):** Queries Port `8001` with fast connect timeouts (`3s`), builds Candidate #1, Candidate #2, and a prioritized Candidate #3 bundle surfacing unseen documents `#3–#6` first.
* **Agent 2 (Context Auditor):** Audits up to `4,500` chars of candidate context before generation. Employs a self-correcting fallback loop: returns `SUFFICIENT`, `TRY_FALLBACK` (evaluates next candidate), or `NOT_FOUND`.
* **Agent 3 (Response Synthesizer):** Drafts concise answers strictly bounded by the audited facts, returning `vetted_context` for accurate downstream RAGAS faithfulness scoring.
* **Fast Paths:** Instant greeting handler (`<30ms`) for conversational greetings (`"hi"`, `"hello"`) and direct unconstrained synthesis for non-BMU queries when guardrails are toggled OFF.

### 3. Dual-Stage JEV Guardrails (Zero-Trust Security)
* **Pre-Inference Input Guardrail (`jev-cloud` + Local System-One Fallback):** Runs TypeSafe AI's live SystemOne `Noul`/`Choice` classifiers with BMU assistant context so implicit university queries (`"Who is Dean?"`, `"hostel fees?"`, `"hello"`) pass accurately while blocking prompt injection, XSS/SQLi, toxicity ($\ge 0.70$), and out-of-scope requests. Multi-word/punctuated terms (`b.tech`, `bba-llb`, `vice chancellor`, `cricket score`) use boundary-safe matching in local fallback, controlled via `TYPESAFE_ENABLED`.
* **Post-Inference Output Guardrail:** Verifies answer grounding and safety against `vetted_context`—blocking toxic outputs (`safe < 0.60`) and severely ungrounded hallucinations (`grounding < 0.15`), and appending an official BMU portal verification disclaimer for borderline grounding (`0.15–0.40`).

### 4. Dual LLM Provider Architecture with Automatic Failover
* **Primary (Cloud):** Groq LPU acceleration (`openai/gpt-oss-120b` & `openai/gpt-oss-20b`) delivering ~400 tokens/sec.
* **Secondary (Local):** Ollama (`llama3.2:3b` on Port `11434` via `openai` SDK) with a fast `1.2s` reachability probe (`15s` TTL cache) that **automatically fails over to Groq Cloud** if local Ollama is offline—preventing request hangs.

### 5. Unified Ingestion Microservice & Frontend Hardening
* **Ingestion Service (`ingestion_service.py`, Port `8002`):** Supports `target_engine` (`bge` primary `bmu_bge_knowledge`, `voyage`, or `both`), `content_hash` change detection, `collection.upsert()` (safe `force_refresh=True` updates), and optional `INGESTION_API_KEY` header authentication.
* **Frontend & Observatory Security:** HTML-escaped DOM rendering (`escapeHtml`, `safeHttpUrl`) eliminates XSS across chat references and evaluation tables, renders safe Markdown (`**bold**`, bullets) in chat responses, and displays live-computed guardrail/category metrics (`N/A` when unmeasured).

---

## 🛡️ CI/CD Pipeline & Automated Quality Gate

Our deployment pipeline runs on **GitHub Actions** (`.github/workflows/ci-cd.yml`). Every commit triggers an automated **7-Suite Quality Gate** containing **20 unit, integration, and security tests** (plus the standalone 23-case JEV Guardrail suite in `test_jev_guardrails.py`):

1. **Suite 1: JEV Input Security & Scope Guardrails** — Simulates adversarial prompt injections, XSS attempts, out-of-scope blocking, and valid academic pass-through.
2. **Suite 2: JEV Output Safety & Factual Grounding** — Enforces factual grounding thresholds and blocks toxic outputs.
3. **Suite 3: BGE-1024 Vector Dimensions** — Verifies embedding dimension == 1,024 (`BAAI/bge-large-en-v1.5`).
4. **Suite 4: Hybrid Search Lexical Overlap** — Validates lexical matching logic.
5. **Suite 5: ChromaDB Cloud Integrity** — Verifies the live `bmu_bge_knowledge` collection (1,258 docs).
6. **Suite 6: Phoenix Observability & Health Gate** — Confirms OpenTelemetry tracer init and `/health` (`HTTP 200`, optional `?deep=true`).
7. **Suite 7: LLM-as-a-Judge Quality Gate** — Independent LLM judge verifies factual grounding and catches hallucinations.

> **Pre-Deployment Block:** If any single test fails (e.g. 19/20), deployment is **instantly blocked**, protecting the live production AWS server from breaking regressions.

---

## 📁 Repository Structure

```text
BMU_WEBSITE_CHATBOT-main/
├── .github/workflows/
│   ├── ci-cd.yml                 # Automated 20-test CI/CD quality gate & deploy
│   └── keep-alive-cron.yml       # 5-minute health ping verification
├── frontend/                     # Web Chat UI & Obsidian Telemetry Dashboard
│   ├── index.html                # Main conversational chat interface
│   ├── evaluation.html           # 100-Question benchmark analytics dashboard
│   ├── app.js                    # XSS-safe Markdown chat UI & agent trace renderer
│   └── evaluation.js             # Live-computed metrics visualization & export logic
├── evaluation_outputs/           # Benchmark datasets & RAGAS evaluation runs
├── bmu_rag_graph.py              # LangGraph 3-Agent state machine + failover/fallback
├── semantic.py                   # FastAPI Orchestrator (Port 8000)
├── retrieval_service.py          # BGE-1024 Retrieval microservice (Port 8001)
├── ingestion_service.py          # BGE/Voyage Web Crawler & Upsert service (Port 8002)
├── phoenix_service.py            # Arize Phoenix tracing service (Port 6006)
├── phoenix_tracer.py             # OpenTelemetry batch span instrumentation
├── jev_guardrails.py             # Dual-stage JEV security & grounding engine
├── evaluate_metrics.py           # RAGAS quality evaluation & scoring formulas
├── run_100_evaluation.py         # 100-Question automated benchmark runner
├── benchmark_100_questions.py    # 100-Question benchmark dataset (20 categories)
├── test_ci_suite.py              # 7-Suite / 20-Test automated CI quality gate
├── test_jev_guardrails.py        # 23-Test JEV cloud + local fallback guardrail suite
├── start_services.py             # Stack supervisor with process auto-recovery
├── Dockerfile                    # Multi-port containerization specification
├── requirements.txt              # Production Python dependencies
└── run.bat                       # Local one-click stack launcher
```

---

## ⚡ Quickstart (Local Development)

### 1. Prerequisites
* Python 3.10 or 3.11
* Git

### 2. Clone & Install
```bash
git clone https://github.com/projectsbydevgupta/bmu_website_chatbot_IDT.git
cd bmu_website_chatbot_IDT
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Configure Environment
Copy `.env.example` to `.env` and populate your API credentials:
```bash
cp .env.example .env
```
Key variables:
```ini
GROQ_API_KEY=your_groq_api_key
CHROMA_API_KEY=your_chroma_api_key
CHROMA_TENANT=your_tenant_id
CHROMA_DATABASE=BMU_WEBSITE_CHATBOT
CHROMA_COLLECTION_NAME=bmu_bge_knowledge
EMBEDDING_MODEL_NAME=BAAI/bge-large-en-v1.5
EMBEDDING_DIMENSION=1024

# Live TypeSafe JEV Guardrails (optional; falls back to local System-One if unset)
TYPESAFE_ENABLED=true
TYPESAFE_API_KEY=your_typesafe_api_key
TYPESAFE_BASE_URL=https://api.typesafe.ai
TYPESAFE_MODEL=systemone-v0
```

### 4. Run Locally
**Option A: One-Click Windows Launcher**
```bat
run.bat
```

**Option B: Python Process Supervisor**
```bash
python start_services.py
```

Open [http://localhost:8000/dashboard/](http://localhost:8000/dashboard/) to interact with the chatbot.

---

## ☁️ Deploying Updates to Live AWS EC2

SSH into your Ubuntu EC2 server and update the running stack cleanly:

```bash
cd ~/bmu_website_chatbot_2/bmu_website_chatbot_2
source venv/bin/activate

# 1. Pull latest commits from main
git pull origin main

# 2. Install any new/updated dependencies (including openai & typesafe-sdk)
pip install -r requirements.txt

# 3. Ensure .env contains GROQ_API_KEY, CHROMA_*, and TYPESAFE_* (if using live jev-cloud)

# 4. Restart all services cleanly
pkill -f "start_services|uvicorn|retrieval_service|phoenix_service" || true
sleep 2
nohup python3 -u start_services.py > chatbot.log 2>&1 &

# 5. Verify live health & guardrail status after ~10 seconds
sleep 10
curl -s "http://localhost:8000/health?deep=true" && echo ""
curl -s "http://localhost:8000/guardrails/status" && echo ""
curl -s "http://localhost:8000/agents/status" && echo ""
tail -n 25 chatbot.log
```

---

## 🏛️ Institutional Attribution

Developed as an academic capstone initiative for **BML Munjal University** (School of Engineering & Technology).

# BMU Academic Assistant — React Frontend

University-grade React + TypeScript frontend for **BML Munjal University (BMU) Chatbot 2.0**, connected directly to the FastAPI Multi-Agent RAG orchestrator (`semantic.py`).

## Key Capabilities

- **Institutional Academic Chat**: Grounded Q&A over BMU programs, admissions, fees, scholarships, hostels, placements, and faculty with Markdown rendering, verified BMU source links + similarity scores, and copy/save actions.
- **Multi-Turn Chat Summary (Context Compression Engine)**: Dynamically compresses prior dialogue turns into semantic state memory (topics, trajectory, token savings %) and injects bounded context into follow-up questions.
- **Persistent User Storage**: Persists multi-session chat history, **bookmarked university queries**, **thumbs up/down feedback scores**, and an exportable **Audit Trail** across browser sessions.
- **Auth & Role-Based Access (RBAC)**: OAuth2 / Google Workspace (`@bmu.edu.in`) role switcher across **Prospective Applicant**, **Enrolled Student**, **Faculty & Researcher**, and **University Administrator** tiers.
- **Phoenix & Ingestion Admin-Only Gateway**: Restricts Port `6006` (Arize Phoenix), Port `8002` (Ingestion), JEV Guardrail toggles, Architecture Diagnostics, and Audit Logs strictly to the **University Administrator** role.
- **100-Question Benchmark Observatory**: Live RAGAS quality breakdown, 20-category performance chart, searchable evaluation table with drilldown modal, and CSV export.

## Quick Start

```bash
cd BMU_WEBSITE_CHATBOT-main/frontend-react
npm install
npm run dev
```

Open `http://localhost:5173`. By default, Vite proxies `/api/*` to `http://127.0.0.1:8000` (local FastAPI backend). Click **Backend Connection** in the bottom-left sidebar at any time to switch between Local FastAPI, the live AWS EC2 instance (`http://13.51.178.39:8000`), or a custom URL.

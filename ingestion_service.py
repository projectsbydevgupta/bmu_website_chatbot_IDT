"""
BMU Knowledge Ingestion Microservice (Voyage AI + ChromaDB Cloud)
==================================================================
Standalone FastAPI microservice providing:
- Web crawling and link discovery across BMU web properties (bmu.edu.in)
- HTML cleaning and boiler-plate removal (Trafilatura)
- Paragraph-aware semantic text chunking
- Content-hash SHA-256 deduplication (skips redundant embeddings)
- Dense 1024-dim vector generation via Voyage AI API (ai.mongodb.com)
- Separate ChromaDB Cloud vector indexing (bmu_voyage_knowledge)
- Full health monitoring, retry handling, and migration verification
"""

from collections import deque
from datetime import datetime, timezone
import hashlib
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import urljoin, urlparse

import chromadb
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import requests
import trafilatura

from voyage_client import mask_key, voyage_client

# ---------------------------------------------------------------------------
# Environment & Configuration Setup
# ---------------------------------------------------------------------------
ENV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
load_dotenv(ENV_PATH)

# Logging configuration
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [BMU-Ingestion] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("ingestion_service")

# ChromaDB Cloud Settings
CHROMA_API_KEY = os.getenv("CHROMA_API_KEY")
CHROMA_TENANT = os.getenv("CHROMA_TENANT")
CHROMA_DATABASE = os.getenv("CHROMA_DATABASE")

# Collection Names
BGE_COLLECTION_NAME = os.getenv("CHROMA_COLLECTION_NAME", "bmu_bge_knowledge")
BGE_MODEL_NAME = os.getenv("EMBEDDING_MODEL_NAME", "BAAI/bge-large-en-v1.5")
PROD_COLLECTION_NAME = "bmu_summaries"
VOYAGE_COLLECTION_NAME = os.getenv("VOYAGE_COLLECTION_NAME", "bmu_voyage_knowledge")
DEFAULT_INGESTION_ENGINE = os.getenv("INGESTION_TARGET_ENGINE", "bge").strip().lower()
INGESTION_API_KEY = os.getenv("INGESTION_API_KEY", "").strip()

# Microservice Port
INGESTION_PORT = int(os.getenv("INGESTION_SERVICE_PORT", "8002"))

# ---------------------------------------------------------------------------
# FastAPI App Setup
# ---------------------------------------------------------------------------
app = FastAPI(
    title="BMU Knowledge Ingestion Microservice",
    description="Dedicated microservice for BMU web crawling, chunking, BGE/Voyage embeddings, and ChromaDB Cloud indexing.",
    version="2.0.0",
)

_raw_origins = os.getenv("CORS_ALLOW_ORIGINS", "*").strip()
ALLOWED_ORIGINS = [o.strip() for o in _raw_origins.split(",") if o.strip()] or ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials="*" not in ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# ChromaDB Connection Management & Optional Auth
# ---------------------------------------------------------------------------
_chroma_client = None
_voyage_collection = None
_bge_collection = None
_bge_embedder = None


def _verify_ingestion_auth(
    x_api_key: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
) -> None:
    """Optional API key check for /ingest/* write endpoints when INGESTION_API_KEY is set."""
    if not INGESTION_API_KEY:
        return
    bearer = ""
    if authorization and authorization.lower().startswith("bearer "):
        bearer = authorization[7:].strip()
    if x_api_key != INGESTION_API_KEY and bearer != INGESTION_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing ingestion API key.",
        )


def _get_or_create_cosine_collection(client: chromadb.CloudClient, name: str, description: str):
    try:
        return client.get_collection(name=name)
    except Exception:
        return client.create_collection(
            name=name,
            metadata={"hnsw:space": "cosine", "description": description},
        )


def get_chroma_client() -> chromadb.CloudClient:
    """Returns cached ChromaDB CloudClient."""
    global _chroma_client
    if _chroma_client is None:
        if not all([CHROMA_API_KEY, CHROMA_TENANT, CHROMA_DATABASE]):
            raise RuntimeError("Missing required ChromaDB Cloud configuration in .env.")
        _chroma_client = chromadb.CloudClient(
            api_key=CHROMA_API_KEY,
            tenant=CHROMA_TENANT,
            database=CHROMA_DATABASE,
        )
    return _chroma_client


def get_voyage_collection():
    """Returns the dedicated Voyage AI collection (bmu_voyage_knowledge)."""
    global _voyage_collection
    if _voyage_collection is None:
        client = get_chroma_client()
        _voyage_collection = _get_or_create_cosine_collection(
            client,
            VOYAGE_COLLECTION_NAME,
            "BMU Website knowledge indexed with Voyage AI 1024-dim embeddings.",
        )
    return _voyage_collection


def get_bge_collection():
    """Returns the primary live chatbot BGE collection (bmu_bge_knowledge)."""
    global _bge_collection
    if _bge_collection is None:
        client = get_chroma_client()
        _bge_collection = _get_or_create_cosine_collection(
            client,
            BGE_COLLECTION_NAME,
            "BMU Website knowledge indexed with BAAI/bge-large-en-v1.5 1024-dim embeddings.",
        )
    return _bge_collection


def get_bge_embedder():
    """Lazily loads BAAI/bge-large-en-v1.5 for primary live collection ingestion."""
    global _bge_embedder
    if _bge_embedder is None:
        from sentence_transformers import SentenceTransformer

        _bge_embedder = SentenceTransformer(BGE_MODEL_NAME)
        if hasattr(_bge_embedder, "eval"):
            _bge_embedder.eval()
    return _bge_embedder


# ---------------------------------------------------------------------------
# Text Cleaning, Chunking & Deduplication
# ---------------------------------------------------------------------------
def compute_sha256(text: str) -> str:
    """Computes SHA-256 hash of normalized text for deduplication."""
    normalized = " ".join(text.strip().lower().split())
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def clean_text(raw_text: str) -> str:
    """Removes non-printable characters and redundant whitespace."""
    if not raw_text:
        return ""
    cleaned = re.sub(r"[\r\t\f\v]", " ", raw_text)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    cleaned = re.sub(r" {2,}", " ", cleaned)
    return cleaned.strip()


def chunk_document(
    text: str,
    url: str,
    title: str = "",
    chunk_size: int = 800,
    chunk_overlap: int = 150,
    id_prefix: str = "doc",
) -> List[Dict[str, Any]]:
    """
    Splits text into context-preserving, overlapping semantic chunks.
    Preserves paragraph and sentence boundaries wherever possible.
    """
    clean_content = clean_text(text)
    if not clean_content or len(clean_content) < 80:
        return []

    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()[:10]
    paragraphs = clean_content.split("\n\n")

    chunks_text: List[str] = []
    current_chunk: List[str] = []
    current_len = 0

    for para in paragraphs:
        para_clean = para.strip()
        if not para_clean:
            continue

        if current_len + len(para_clean) <= chunk_size:
            current_chunk.append(para_clean)
            current_len += len(para_clean) + 2
        else:
            # If current chunk has content, commit it
            if current_chunk:
                chunks_text.append("\n\n".join(current_chunk))
                # Retain overlap from end of previous chunk if possible
                overlap_text = current_chunk[-1] if len(current_chunk[-1]) <= chunk_overlap else ""
                current_chunk = [overlap_text, para_clean] if overlap_text else [para_clean]
                current_len = sum(len(p) for p in current_chunk) + len(current_chunk) * 2
            else:
                # Single paragraph is larger than chunk_size: split by sentences
                sentences = re.split(r"(?<=[.!?])\s+", para_clean)
                for sent in sentences:
                    if current_len + len(sent) <= chunk_size:
                        current_chunk.append(sent)
                        current_len += len(sent) + 1
                    else:
                        if current_chunk:
                            chunks_text.append(" ".join(current_chunk))
                        current_chunk = [sent]
                        current_len = len(sent)

    if current_chunk:
        chunks_text.append("\n\n".join(current_chunk))

    # Build chunk objects with metadata and content hashes
    doc_chunks: List[Dict[str, Any]] = []
    total = len(chunks_text)
    now_iso = datetime.now(timezone.utc).isoformat()

    for idx, c_text in enumerate(chunks_text):
        c_clean = c_text.strip()
        if len(c_clean) < 60:
            continue  # Skip trivial fragments

        c_hash = compute_sha256(c_clean)
        chunk_id = f"{id_prefix}_{url_hash}_{idx:03d}"

        doc_chunks.append({
            "id": chunk_id,
            "url_hash": url_hash,
            "text": c_clean,
            "url": url,
            "title": title or "BMU Web Document",
            "chunk_index": idx,
            "total_chunks": total,
            "content_hash": c_hash,
            "char_length": len(c_clean),
            "timestamp": now_iso,
            "model": BGE_MODEL_NAME if id_prefix == "bge" else voyage_client.model_name,
        })

    return doc_chunks


# ---------------------------------------------------------------------------
# BMU Web Crawler
# ---------------------------------------------------------------------------
class BMUWebCrawler:
    """Bounded crawler for BMU official web domains with robots and extension filtering."""

    DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) BMU-IngestionBot/1.0"
    EXCLUDED_EXTENSIONS = (
        ".pdf", ".jpg", ".jpeg", ".png", ".gif", ".svg", ".css", ".js",
        ".zip", ".tar", ".gz", ".mp4", ".mp3", ".doc", ".docx", ".xls", ".xlsx"
    )

    def __init__(self, request_timeout: int = 12):
        self.timeout = request_timeout
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": self.DEFAULT_USER_AGENT})

    def is_valid_bmu_url(self, url: str) -> bool:
        """Verifies URL belongs to bmu.edu.in and is not a media/binary asset."""
        try:
            parsed = urlparse(url)
            if not parsed.netloc or "bmu.edu.in" not in parsed.netloc:
                return False
            path_lower = parsed.path.lower()
            if any(path_lower.endswith(ext) for ext in self.EXCLUDED_EXTENSIONS):
                return False
            return True
        except Exception:
            return False

    def normalize_url(self, raw_url: str, base_url: str = "https://www.bmu.edu.in/") -> Optional[str]:
        """Normalizes and canonicalizes internal URL."""
        try:
            full = urljoin(base_url, raw_url.strip())
            parsed = urlparse(full)
            if not self.is_valid_bmu_url(full):
                return None
            # Standardize scheme and strip query/fragment
            path = parsed.path.rstrip("/")
            if not path:
                path = "/"
            return f"https://{parsed.netloc.lower()}{path}"
        except Exception:
            return None

    def fetch_page(self, url: str) -> Optional[Tuple[str, str, str]]:
        """
        Fetches web page, extracts title and clean main content.
        Returns: (clean_text, page_title, raw_html) or None
        """
        try:
            resp = self.session.get(url, timeout=self.timeout)
            if resp.status_code != 200:
                logger.warning(f"Failed to fetch {url} - HTTP {resp.status_code}")
                return None

            html = resp.text
            # Extract page title
            title_match = re.search(r"<title>(.*?)</title>", html, re.IGNORECASE | re.DOTALL)
            title = ""
            if title_match:
                title = re.sub(r"\s+", " ", title_match.group(1)).strip()
                title = re.sub(r"[\r\n|–-].*$", "", title).strip()

            # Extract clean main content with trafilatura
            extracted = trafilatura.extract(
                html,
                include_comments=False,
                include_tables=True,
                no_fallback=False,
                favor_recall=True,
            )

            if not extracted or len(extracted.strip()) < 80:
                logger.info(f"Trafilatura extracted insufficient text from {url} ({len(extracted or '')} chars)")
                return None

            return extracted.strip(), title or "BMU Academic Information", html

        except Exception as exc:
            logger.error(f"Error fetching page {url}: {exc}")
            return None

    def extract_links(self, html: str, page_url: str) -> List[str]:
        """Extracts valid internal BMU hyperlinks from HTML."""
        links: Set[str] = set()
        pattern = r'href=["\'](/[^"\'#\s>]+|https?://(?:www\.)?bmu\.edu\.in[^"\'#\s>]*)["\']'
        for match in re.findall(pattern, html, re.IGNORECASE):
            norm = self.normalize_url(match, page_url)
            if norm and norm != page_url:
                links.add(norm)
        return list(links)

    def crawl(
        self,
        seed_urls: List[str],
        max_pages: int = 5,
    ) -> List[Dict[str, Any]]:
        """
        Crawls up to max_pages BMU pages using BFS.
        Returns list of page dictionaries with clean text and metadata.
        """
        queue: deque[str] = deque()
        visited: Set[str] = set()
        pages: List[Dict[str, Any]] = []

        for seed in seed_urls:
            norm = self.normalize_url(seed)
            if norm and norm not in visited:
                queue.append(norm)
                visited.add(norm)

        logger.info(f"Starting BMU crawler with {len(queue)} seeds, max_pages={max_pages}")

        while queue and len(pages) < max_pages:
            current_url = queue.popleft()
            logger.info(f"Crawling ({len(pages) + 1}/{max_pages}): {current_url}")

            result = self.fetch_page(current_url)
            if not result:
                continue

            clean_content, title, raw_html = result
            pages.append({
                "url": current_url,
                "title": title,
                "text": clean_content,
                "char_count": len(clean_content),
            })

            # Discover links if more pages needed
            if len(pages) < max_pages:
                discovered = self.extract_links(raw_html, current_url)
                for link in discovered:
                    if link not in visited:
                        visited.add(link)
                        queue.append(link)

        logger.info(f"Crawl completed. Retrieved {len(pages)} pages.")
        return pages


# ---------------------------------------------------------------------------
# Ingestion Pipeline Core
# ---------------------------------------------------------------------------
def _distance_to_similarity(dist: float, collection: Any) -> float:
    space = ((getattr(collection, "metadata", None) or {}).get("hnsw:space") or "l2").lower()
    if space == "cosine":
        return max(0.0, min(1.0, 1.0 - float(dist)))
    return max(0.0, min(1.0, 1.0 - (float(dist) / 2.0)))


def _upsert_into_target(
    chunks: List[Dict[str, Any]],
    engine: str,
    force_refresh: bool,
) -> Dict[str, Any]:
    collection = get_bge_collection() if engine == "bge" else get_voyage_collection()
    col_name = BGE_COLLECTION_NAME if engine == "bge" else VOYAGE_COLLECTION_NAME
    model_name = BGE_MODEL_NAME if engine == "bge" else voyage_client.model_name

    # Build target-scoped IDs so 'both' never collides or mixes prefixes
    prepared = []
    for c in chunks:
        url_hash = c.get("url_hash") or hashlib.sha256(c["url"].encode("utf-8")).hexdigest()[:10]
        target_id = f"{engine}_{url_hash}_{c['chunk_index']:03d}"
        prepared.append({**c, "target_id": target_id})

    existing_hashes: Dict[str, Optional[str]] = {}
    if not force_refresh:
        try:
            target_ids = [c["target_id"] for c in prepared]
            get_res = collection.get(ids=target_ids, include=["metadatas"])
            for eid, emeta in zip(get_res.get("ids", []), get_res.get("metadatas", [])):
                existing_hashes[eid] = (emeta or {}).get("content_hash")
        except Exception as exc:
            logger.warning(f"Could not check existing hashes in '{col_name}': {exc}")

    # Deduplicate by BOTH chunk ID presence AND identical content_hash
    to_embed = [
        c for c in prepared
        if force_refresh
        or c["target_id"] not in existing_hashes
        or (existing_hashes[c["target_id"]] and existing_hashes[c["target_id"]] != c["content_hash"])
    ]
    skipped_count = len(prepared) - len(to_embed)

    if not to_embed:
        logger.info(f"Deduplication ({col_name}): all {len(prepared)} chunks unchanged. Skipped.")
        return {
            "collection": col_name,
            "model": model_name,
            "total": len(prepared),
            "indexed": 0,
            "skipped": skipped_count,
            "status": "deduplicated",
        }

    texts_to_embed = [c["text"] for c in to_embed]
    start_emb = time.perf_counter()
    if engine == "bge":
        embedder = get_bge_embedder()
        embeddings = embedder.encode(texts_to_embed, normalize_embeddings=True).tolist()
    else:
        embeddings = voyage_client.embed_documents(texts_to_embed, batch_size=16)
    emb_latency_ms = round((time.perf_counter() - start_emb) * 1000, 2)

    ids = [c["target_id"] for c in to_embed]
    documents = [c["text"] for c in to_embed]
    metadatas = [
        {
            "url": c["url"],
            "title": c["title"],
            "chunk_index": c["chunk_index"],
            "total_chunks": c["total_chunks"],
            "content_hash": c["content_hash"],
            "char_length": c["char_length"],
            "timestamp": c["timestamp"],
            "model": model_name,
        }
        for c in to_embed
    ]

    logger.info(f"Upserting {len(ids)} chunks into '{col_name}'...")
    batch_sz = 32
    for b_idx in range(0, len(ids), batch_sz):
        collection.upsert(
            ids=ids[b_idx : b_idx + batch_sz],
            embeddings=embeddings[b_idx : b_idx + batch_sz],
            documents=documents[b_idx : b_idx + batch_sz],
            metadatas=metadatas[b_idx : b_idx + batch_sz],
        )

    return {
        "collection": col_name,
        "model": model_name,
        "total": len(prepared),
        "indexed": len(to_embed),
        "skipped": skipped_count,
        "embedding_latency_ms": emb_latency_ms,
        "sample_ids": ids[:3],
        "status": "success",
    }


def ingest_document_chunks(
    chunks: List[Dict[str, Any]],
    force_refresh: bool = False,
    target_engine: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Ingests pre-computed chunks into ChromaDB Cloud with content-hash deduplication & upsert:
    Supports 'bge' (primary live chatbot collection bmu_bge_knowledge), 'voyage', or 'both'.
    """
    if not chunks:
        return {"total": 0, "indexed": 0, "skipped": 0, "status": "no_chunks"}

    engine = (target_engine or DEFAULT_INGESTION_ENGINE or "bge").lower()
    if engine not in {"bge", "voyage", "both"}:
        engine = "bge"

    if engine == "both":
        bge_res = _upsert_into_target(chunks, "bge", force_refresh)
        voy_res = _upsert_into_target(chunks, "voyage", force_refresh)
        return {
            **bge_res,
            "target_engine": "both",
            "collections": {"bge": bge_res, "voyage": voy_res},
        }

    res = _upsert_into_target(chunks, engine, force_refresh)
    res["target_engine"] = engine
    return res


# ---------------------------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------------------------
class IngestUrlRequest(BaseModel):
    url: str = Field(..., description="BMU page URL to ingest")
    force_refresh: bool = Field(default=False, description="Re-embed even if chunk hash exists")
    chunk_size: int = Field(default=800, ge=300, le=2000)
    chunk_overlap: int = Field(default=150, ge=50, le=500)
    target_engine: Optional[str] = Field(default=None, description="'bge' | 'voyage' | 'both'")


class IngestCrawlRequest(BaseModel):
    seed_urls: List[str] = Field(
        default_factory=lambda: [
            "https://www.bmu.edu.in/courses/b-tech/",
            "https://www.bmu.edu.in/courses/mba/",
            "https://www.bmu.edu.in/admission/",
        ],
        description="Starting BMU URLs for crawler",
    )
    max_pages: int = Field(default=3, ge=1, le=20, description="Maximum number of pages to crawl")
    chunk_size: int = Field(default=800, ge=300, le=2000)
    chunk_overlap: int = Field(default=150, ge=50, le=500)
    force_refresh: bool = Field(default=False)
    target_engine: Optional[str] = Field(default=None, description="'bge' | 'voyage' | 'both'")


class IngestRawRequest(BaseModel):
    url: str = Field(..., description="Source URL reference")
    title: str = Field(default="BMU Academic Entry")
    text: str = Field(..., min_length=20, description="Raw content to clean, chunk, and index")
    force_refresh: bool = Field(default=False)
    target_engine: Optional[str] = Field(default=None, description="'bge' | 'voyage' | 'both'")


class HealthResponse(BaseModel):
    status: str
    service: str
    default_target_engine: str = "bge"
    bge_collection: str = BGE_COLLECTION_NAME
    bge_document_count: Optional[int] = None
    voyage_model: str
    voyage_endpoint: str
    voyage_dimension: int
    voyage_key_preview: str
    voyage_collection: str
    voyage_document_count: Optional[int] = None
    production_collection: str
    production_document_count: Optional[int] = None
    latency_ms: float


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------
@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Comprehensive health check verifying BGE primary & Voyage collections in ChromaDB Cloud."""
    start_t = time.perf_counter()

    probe = voyage_client.test_connection() if voyage_client.is_configured else {"status": "unconfigured", "dimension": 1024, "key_preview": "[UNSET]"}
    voyage_ok = probe.get("status") == "ok"

    bge_count = None
    voyage_count = None
    prod_count = None
    chroma_status = "ok"

    try:
        client = get_chroma_client()
        bge_col = get_bge_collection()
        bge_count = bge_col.count()

        voyage_col = get_voyage_collection()
        voyage_count = voyage_col.count()

        prod_col = client.get_collection(name=PROD_COLLECTION_NAME)
        prod_count = prod_col.count()
    except Exception as exc:
        chroma_status = f"chroma_error: {exc}"

    active_ok = (bge_count is not None) if DEFAULT_INGESTION_ENGINE == "bge" else voyage_ok
    overall_status = "ok" if (active_ok and chroma_status == "ok") else f"degraded (bge: {bge_count is not None}, voyage: {probe.get('status')}, chroma: {chroma_status})"
    latency_ms = round((time.perf_counter() - start_t) * 1000, 2)

    return HealthResponse(
        status=overall_status,
        service="BMU Knowledge Ingestion Microservice",
        default_target_engine=DEFAULT_INGESTION_ENGINE,
        bge_collection=BGE_COLLECTION_NAME,
        bge_document_count=bge_count,
        voyage_model=voyage_client.model_name,
        voyage_endpoint=voyage_client.endpoint,
        voyage_dimension=probe.get("dimension", 1024),
        voyage_key_preview=probe.get("key_preview", "[MASKED]"),
        voyage_collection=VOYAGE_COLLECTION_NAME,
        voyage_document_count=voyage_count,
        production_collection=PROD_COLLECTION_NAME,
        production_document_count=prod_count,
        latency_ms=latency_ms,
    )


@app.post("/ingest/url")
def ingest_url(req: IngestUrlRequest, _auth: None = Depends(_verify_ingestion_auth)) -> Dict[str, Any]:
    """Fetches a single BMU page, cleans, chunks, embeds, and upserts into ChromaDB."""
    start_t = time.perf_counter()
    crawler = BMUWebCrawler()
    norm_url = crawler.normalize_url(req.url)
    if not norm_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"URL '{req.url}' is not a valid bmu.edu.in web page.",
        )

    page_data = crawler.fetch_page(norm_url)
    if not page_data:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Could not extract meaningful content from {norm_url}.",
        )

    clean_content, title, _ = page_data
    chunks = chunk_document(
        text=clean_content,
        url=norm_url,
        title=title,
        chunk_size=req.chunk_size,
        chunk_overlap=req.chunk_overlap,
    )

    ingest_result = ingest_document_chunks(chunks, force_refresh=req.force_refresh, target_engine=req.target_engine)
    latency_ms = round((time.perf_counter() - start_t) * 1000, 2)

    return {
        "url": norm_url,
        "title": title,
        "raw_char_count": len(clean_content),
        "chunks_generated": len(chunks),
        "ingest_result": ingest_result,
        "collection": ingest_result.get("collection", BGE_COLLECTION_NAME),
        "latency_ms": latency_ms,
    }


@app.post("/ingest/crawl")
def ingest_crawl(req: IngestCrawlRequest, _auth: None = Depends(_verify_ingestion_auth)) -> Dict[str, Any]:
    """Crawls BMU pages starting from seeds, chunks all discovered pages, and indexes them."""
    start_t = time.perf_counter()
    crawler = BMUWebCrawler()
    pages = crawler.crawl(seed_urls=req.seed_urls, max_pages=req.max_pages)

    if not pages:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Crawler could not retrieve any pages from the provided seeds.",
        )

    all_chunks: List[Dict[str, Any]] = []
    page_summaries = []

    for p in pages:
        p_chunks = chunk_document(
            text=p["text"],
            url=p["url"],
            title=p["title"],
            chunk_size=req.chunk_size,
            chunk_overlap=req.chunk_overlap,
        )
        all_chunks.extend(p_chunks)
        page_summaries.append({
            "url": p["url"],
            "title": p["title"],
            "char_count": p["char_count"],
            "chunks": len(p_chunks),
        })

    ingest_res = ingest_document_chunks(all_chunks, force_refresh=req.force_refresh, target_engine=req.target_engine)
    latency_ms = round((time.perf_counter() - start_t) * 1000, 2)

    return {
        "pages_crawled": len(pages),
        "total_chunks_prepared": len(all_chunks),
        "page_summaries": page_summaries,
        "ingest_result": ingest_res,
        "collection": ingest_res.get("collection", BGE_COLLECTION_NAME),
        "latency_ms": latency_ms,
    }


@app.post("/ingest/raw")
def ingest_raw(req: IngestRawRequest, _auth: None = Depends(_verify_ingestion_auth)) -> Dict[str, Any]:
    """Ingests raw text with metadata directly (useful for batch CSV or custom additions)."""
    start_t = time.perf_counter()
    chunks = chunk_document(
        text=req.text,
        url=req.url,
        title=req.title,
    )
    if not chunks:
        raise HTTPException(status_code=400, detail="Provided text is too short or empty.")

    ingest_res = ingest_document_chunks(chunks, force_refresh=req.force_refresh, target_engine=req.target_engine)
    latency_ms = round((time.perf_counter() - start_t) * 1000, 2)

    return {
        "url": req.url,
        "title": req.title,
        "chunks_generated": len(chunks),
        "ingest_result": ingest_res,
        "collection": ingest_res.get("collection", BGE_COLLECTION_NAME),
        "latency_ms": latency_ms,
    }


@app.get("/ingest/stats")
def ingest_stats(engine: Optional[str] = None) -> Dict[str, Any]:
    """Returns storage and document statistics for the selected collection (default: primary BGE)."""
    target = (engine or DEFAULT_INGESTION_ENGINE or "bge").lower()
    if target not in {"bge", "voyage"}:
        target = "bge"
    try:
        col = get_bge_collection() if target == "bge" else get_voyage_collection()
        col_name = BGE_COLLECTION_NAME if target == "bge" else VOYAGE_COLLECTION_NAME
        model_name = BGE_MODEL_NAME if target == "bge" else voyage_client.model_name
        total_count = col.count()

        sample_urls = set()
        if total_count > 0:
            peek = col.peek(limit=min(total_count, 50))
            for meta in peek.get("metadatas", []):
                if meta and "url" in meta:
                    sample_urls.add(meta["url"])

        return {
            "collection": col_name,
            "document_count": total_count,
            "model": model_name,
            "dimension": 1024,
            "sample_urls_indexed": list(sample_urls)[:10],
            "status": "active",
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/ingest/preview")
def ingest_preview(
    query: str = "B.Tech CSE fees eligibility",
    top_k: int = 3,
    engine: Optional[str] = None,
) -> Dict[str, Any]:
    """Tests semantic retrieval against the primary BGE or Voyage collection."""
    start_t = time.perf_counter()
    target = (engine or DEFAULT_INGESTION_ENGINE or "bge").lower()
    if target not in {"bge", "voyage"}:
        target = "bge"
    try:
        col = get_bge_collection() if target == "bge" else get_voyage_collection()
        col_name = BGE_COLLECTION_NAME if target == "bge" else VOYAGE_COLLECTION_NAME
        model_name = BGE_MODEL_NAME if target == "bge" else voyage_client.model_name
        if col.count() == 0:
            return {
                "query": query,
                "collection": col_name,
                "results": [],
                "message": "Collection is currently empty. Run /ingest/url or /ingest/crawl first.",
            }

        if target == "bge":
            q_text = f"Represent this sentence for searching relevant passages: {query.strip()}"
            q_emb = get_bge_embedder().encode([q_text], normalize_embeddings=True).tolist()[0]
        else:
            q_emb = voyage_client.embed_query(query)

        res = col.query(query_embeddings=[q_emb], n_results=top_k)

        docs = res.get("documents", [[]])[0]
        metas = res.get("metadatas", [[]])[0]
        dists = res.get("distances", [[]])[0]

        results = []
        for d, m, dist in zip(docs, metas, dists):
            m = m or {}
            results.append({
                "url": m.get("url", ""),
                "title": m.get("title", ""),
                "similarity_score": round(_distance_to_similarity(dist, col), 4),
                "snippet": d[:200] + "..." if len(d) > 200 else d,
            })

        latency_ms = round((time.perf_counter() - start_t) * 1000, 2)
        return {
            "query": query,
            "collection": col_name,
            "model": model_name,
            "count": len(results),
            "results": results,
            "latency_ms": latency_ms,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("INGESTION_HOST", "0.0.0.0")
    port = int(os.getenv("INGESTION_SERVICE_PORT", "8002"))
    print(f"Starting BMU Ingestion Microservice on http://{host}:{port}...")
    uvicorn.run("ingestion_service:app", host=host, port=port, reload=False)

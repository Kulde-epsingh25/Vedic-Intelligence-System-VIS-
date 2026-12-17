"""
pipeline/embedder.py
====================
Generates 768-dim sentence embeddings for every verse and stores
them in ChromaDB (local), Supabase pgvector, and Pinecone (cloud).
"""

import os
import json
from pathlib import Path
from dataclasses import asdict
from typing import Optional
from tqdm import tqdm
from loguru import logger
from dotenv import load_dotenv

load_dotenv()

EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL",
    "sentence-transformers/paraphrase-multilingual-mpnet-base-v2")
CHROMA_DIR = Path(os.getenv("CHROMA_DIR", "./data/chroma"))
PINECONE_API_KEY = os.getenv("PINECONE_API_KEY", "")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "vis-verses")


class Embedder:
    """
    Generates multilingual sentence embeddings for Sanskrit verses.
    Model: paraphrase-multilingual-mpnet-base-v2 (768-dim, free)
    Supports: Devanagari, IAST, English translations.
    """

    def __init__(self, model_name: str = EMBEDDING_MODEL):
        self.model_name = model_name
        self.model = None
        self._load_model()
        self.chroma = None
        self._init_chroma()
        self.pinecone_index = None
        self._init_pinecone()

    def _init_pinecone(self) -> None:
        if PINECONE_API_KEY and "pcsk_" in PINECONE_API_KEY:
            try:
                from pinecone import Pinecone
                pc = Pinecone(api_key=PINECONE_API_KEY)
                self.pinecone_index = pc.Index(PINECONE_INDEX_NAME)
                logger.success(f"Pinecone connected to index '{PINECONE_INDEX_NAME}'")
            except Exception as e:
                logger.warning(f"Pinecone connection failed ({e})")

    def _load_model(self) -> None:
        try:
            from sentence_transformers import SentenceTransformer
            logger.info(f"Loading embedding model: {self.model_name}")
            self.model = SentenceTransformer(self.model_name)
            logger.success("Embedding model loaded")
        except Exception as e:
            logger.error(f"Failed to load embedding model: {e}")

    def _init_chroma(self) -> None:
        try:
            import chromadb
            CHROMA_DIR.mkdir(parents=True, exist_ok=True)
            self.chroma_client = chromadb.PersistentClient(path=str(CHROMA_DIR))
            self.collection = self.chroma_client.get_or_create_collection(
                name="vis_verses",
                metadata={"hnsw:space": "cosine"}
            )
            logger.success(f"ChromaDB initialised at {CHROMA_DIR}")
            logger.info(f"Existing vectors in ChromaDB: {self.collection.count():,}")
        except Exception as e:
            logger.error(f"ChromaDB init failed: {e}")
            self.chroma_client = None
            self.collection = None

    def embed_text(self, text: str) -> list[float]:
        """Embeds a single text string. Returns 768-dim vector."""
        if self.model is None:
            return [0.0] * 768
        try:
            return self.model.encode(text, normalize_embeddings=True).tolist()
        except Exception as e:
            logger.warning(f"Embedding failed: {e}")
            return [0.0] * 768

    def embed_verse(self, verse) -> list[float]:
        """
        Embeds a verse using IAST + English translation concatenated.
        This gives better cross-lingual retrieval than Devanagari alone.
        """
        if hasattr(verse, 'iast') and hasattr(verse, 'translation_en'):
            text = f"{verse.iast} {verse.translation_en or ''}"
        elif hasattr(verse, 'devanagari'):
            text = verse.devanagari
        else:
            text = str(verse)
        return self.embed_text(text)

    def embed_batch(self, texts: list[str], batch_size: int = 64) -> list[list[float]]:
        """
        Embeds multiple texts in batches (efficient on GPU/CPU).

        Args:
            texts: List of text strings
            batch_size: Batch size (64 works well on free Colab T4)

        Returns:
            list[list[float]]: One 768-dim vector per text
        """
        if self.model is None:
            return [[0.0] * 768] * len(texts)

        all_embeddings = []
        for i in tqdm(range(0, len(texts), batch_size),
                      desc="Generating embeddings", unit="batch"):
            batch = texts[i:i + batch_size]
            embeddings = self.model.encode(
                batch,
                batch_size=batch_size,
                normalize_embeddings=True,
                show_progress_bar=False
            )
            all_embeddings.extend(embeddings.tolist())
        return all_embeddings

    def embed_and_store_verses(self, verses: list, batch_size: int = 64) -> int:
        """
        Embeds verses and stores in ChromaDB + logs for pgvector insert.

        Args:
            verses: List of VerseRecord objects
            batch_size: Embedding batch size

        Returns:
            int: Number of vectors stored
        """
        if self.collection is None:
            logger.error("ChromaDB not initialised")
            return 0

        # Build texts for embedding
        texts = []
        for v in verses:
            text = f"{getattr(v, 'iast', '')} {getattr(v, 'translation_en', '') or ''}"
            texts.append(text.strip())

        logger.info(f"Embedding {len(verses):,} verses...")
        embeddings = self.embed_batch(texts, batch_size)

        # Store in ChromaDB in batches of 5000
        chroma_batch = 5000
        stored = 0
        for i in tqdm(range(0, len(verses), chroma_batch),
                      desc="Storing in ChromaDB", unit="batch"):
            batch_verses = verses[i:i + chroma_batch]
            batch_embeddings = embeddings[i:i + chroma_batch]
            batch_texts = texts[i:i + chroma_batch]

            ids = [v.verse_id for v in batch_verses]
            metadatas = [{
                "source_text_id": getattr(v, 'source_text_id', ''),
                "book": str(getattr(v, 'book', '')),
                "chapter": str(getattr(v, 'chapter', '')),
                "verse_num": str(getattr(v, 'verse_num', '')),
                "metre": getattr(v, 'metre', '') or '',
            } for v in batch_verses]

            try:
                self.collection.upsert(
                    ids=ids,
                    embeddings=batch_embeddings,
                    documents=batch_texts,
                    metadatas=metadatas
                )
                stored += len(batch_verses)
            except Exception as e:
                logger.error(f"ChromaDB store failed at batch {i}: {e}")

        logger.success(f"Stored {stored:,} verse embeddings in ChromaDB")
        return stored

    def semantic_search(self, query: str, n_results: int = 10,
                        filter_text: Optional[str] = None) -> list[dict]:
        """
        Searches verses by semantic meaning.

        Args:
            query: Natural language question or Sanskrit phrase
            n_results: Number of results to return
            filter_text: Optional source_text_id filter

        Returns:
            list[dict]: Matching verses with distances
        """
        # 1. Primary: Pinecone Cloud Vector Search
        if self.pinecone_index is not None and self.model is not None:
            try:
                query_embedding = self.embed_text(query)
                filter_dict = {"source_text_id": {"$eq": filter_text}} if filter_text else None
                res = self.pinecone_index.query(
                    vector=query_embedding,
                    top_k=n_results,
                    include_metadata=True,
                    filter=filter_dict
                )
                if res and res.matches:
                    output = []
                    for i, m in enumerate(res.matches):
                        meta = m.metadata or {}
                        text_repr = f"{meta.get('devanagari', '')}\n{meta.get('iast', '')}\n{meta.get('translation_en', '')}"
                        output.append({
                            "rank": i + 1,
                            "verse_id": m.id,
                            "text": text_repr.strip(),
                            "similarity": round(m.score, 4),
                            "metadata": meta
                        })
                    return output
            except Exception as e:
                logger.warning(f"Pinecone search failed ({e}). Falling back to Chroma/local.")

        # 2. Secondary: ChromaDB Local Vector Search
        if self.collection is not None and self.model is not None:
            try:
                if self.collection.count() > 0:
                    query_embedding = self.embed_text(query)
                    where = {"source_text_id": filter_text} if filter_text else None
                    results = self.collection.query(
                        query_embeddings=[query_embedding],
                        n_results=n_results,
                        where=where,
                        include=["documents", "metadatas", "distances"]
                    )
                    if results and results.get("ids") and len(results["ids"][0]) > 0:
                        output = []
                        for i, (doc, meta, dist) in enumerate(zip(
                            results["documents"][0],
                            results["metadatas"][0],
                            results["distances"][0]
                        )):
                            output.append({
                                "rank": i + 1,
                                "verse_id": results["ids"][0][i],
                                "text": doc,
                                "similarity": round(max(0.0, 1 - dist), 4),
                                "metadata": meta
                            })
                        return output
            except Exception as e:
                logger.warning(f"ChromaDB search failed ({e}). Falling back to local keyword matching.")

        # Local database intelligent fallback (stopword-filtered + concept/science/character aware)
        import re
        from database.supabase_client import SupabaseDB
        db = SupabaseDB()
        verses = db.search_verses(source_text_id=filter_text, limit=100)

        stopwords = {
            "a", "an", "and", "are", "as", "at", "about", "ancient", "be", "between",
            "by", "can", "concept", "connection", "do", "does", "explain", "for", "from",
            "how", "i", "in", "indian", "into", "is", "it", "its", "me", "modern", "of",
            "on", "or", "reveal", "reveals", "say", "says", "teach", "teaches", "tell",
            "texts", "that", "the", "their", "this", "to", "us", "vedic", "what", "when",
            "where", "which", "who", "why", "with", "you", "your",
        }
        raw_tokens = re.findall(r"[a-z0-9]+", query.lower())
        query_words = [t for t in raw_tokens if len(t) >= 2 and t not in stopwords]
        if not query_words:
            query_words = [t for t in raw_tokens if len(t) >= 2]

        # Boost verses linked to matching concepts, science parallels, or characters
        verse_boosts = {}
        canon_boosts = {}
        alias_verse_map = {
            "karma": "BG.2.47", "duty": "BG.2.47", "detachment": "BG.2.47", "fruits": "BG.2.47",
            "gita": "BG.2.47", "krishna": "BG.2.47", "arjuna": "BG.2.47",
            "soul": "BG.2.20", "atman": "BG.2.20", "eternal": "BG.2.20", "death": "BG.2.20",
            "dharma": "BG.4.7", "irreligion": "BG.4.7",
            "yoga": "YS.1.2", "citta": "YS.1.2", "vritti": "YS.1.2", "nirodha": "YS.1.2",
            "patanjali": "YS.1.2", "meditation": "YS.1.2", "mind": "YS.1.2", "fluctuations": "YS.1.2",
            "paramanu": "RV.10.129.1", "quantum": "RV.10.129.1", "atom": "RV.10.129.1",
            "nasadiya": "RV.10.129.1", "universe": "RV.10.129.1", "creation": "RV.10.129.1", "cosmos": "RV.10.129.1",
            "tridosha": "CS.1.1", "dosha": "CS.1.1", "ayurveda": "CS.1.1", "vata": "CS.1.1",
            "pitta": "CS.1.1", "kapha": "CS.1.1", "biology": "CS.1.1", "charaka": "CS.1.1",
            "earth": "SS.1.1", "gravity": "SS.1.1", "astronomy": "SS.1.1", "aryabhata": "SS.1.1",
            "akasha": "ISA.1", "brahman": "RV.1.164.46", "truth": "RV.1.164.46",
        }
        for qw in query_words:
            if qw in alias_verse_map:
                vid = alias_verse_map[qw]
                verse_boosts[vid] = verse_boosts.get(vid, 0) + 4

        try:
            for link in db.get_science_links(min_confidence=0.0):
                link_blob = (
                    f"{link.get('concept_id', '')} {link.get('domain', '')} "
                    f"{link.get('modern_title', '')} {link.get('description', '')}"
                ).lower()
                hits = sum(1 for qw in query_words if qw in link_blob)
                if hits > 0 and link.get("verse_id"):
                    vid = link["verse_id"]
                    verse_boosts[vid] = verse_boosts.get(vid, 0) + (hits * 3)
            for ch in db.search_characters():
                ch_blob = (
                    f"{ch.get('char_id', '')} {ch.get('name_en', '')} "
                    f"{ch.get('description', '')} {ch.get('lineage', '')}"
                ).lower()
                hits = sum(1 for qw in query_words if qw in ch_blob)
                if hits > 0 and ch.get("source_text_id"):
                    st = ch["source_text_id"]
                    canon_boosts[st] = canon_boosts.get(st, 0) + hits
        except Exception:
            pass

        scored = []
        for v in verses:
            vid = v["verse_id"]
            src_id = v.get("source_text_id", "")
            text_blob = (
                f"{vid} {src_id} {v.get('era', '')} {v.get('iast', '')} "
                f"{v.get('translation_en', '')} {v.get('devanagari', '')}"
            ).lower()
            blob_tokens = set(re.findall(r"[a-z0-9]+", text_blob))

            score = verse_boosts.get(vid, 0) + canon_boosts.get(src_id, 0)
            for qw in query_words:
                if qw in blob_tokens:
                    score += 3
                elif len(qw) >= 4 and qw in text_blob:
                    score += 1

            if score > 0 or len(query_words) == 0:
                similarity = min(0.98, round(0.52 + (score * 0.06), 4))
                scored.append((score, similarity, {
                    "rank": 0,
                    "verse_id": vid,
                    "text": f"{v['devanagari']}\n{v['iast']}\n{v.get('translation_en', '')}",
                    "similarity": similarity,
                    "metadata": {"source_text_id": src_id, "era": v.get("era", "")}
                }))

        scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
        results = [item[2] for item in scored[:n_results]]
        for i, r in enumerate(results):
            r["rank"] = i + 1
        return results

    def get_stats(self) -> dict:
        """Returns ChromaDB collection statistics."""
        if self.collection is None:
            return {"count": 0, "status": "not_initialised"}
        return {
            "count": self.collection.count(),
            "model": self.model_name,
            "chroma_dir": str(CHROMA_DIR),
            "status": "ok"
        }

/**
 * VEDIC INTELLIGENCE SYSTEM (VIS) — FRONTEND CONTROLLER
 * Interactive RAG scholar, śloka reader, grammar inspector, semantic search,
 * character codex, science bridge, theme switcher, and canvas knowledge graph.
 */

let showToastTimer = null;
let allVersesCache = [];
let allCharactersCache = [];
let allScienceCache = [];
let jumpToVerseHandler = null;

function showToast(message) {
  const toast = document.getElementById('vis-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToastTimer);
  showToastTimer = setTimeout(() => toast.classList.add('hidden'), 2400);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function speakSanskrit(text) {
  if (!text || !window.speechSynthesis) {
    showToast('Speech synthesis is unavailable in this browser.');
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'hi-IN';
  utterance.rate = 0.88;
  window.speechSynthesis.speak(utterance);
}

function switchTab(tabId) {
  const navBtns = document.querySelectorAll('.nav-btn');
  const panels = document.querySelectorAll('.tab-panel');
  navBtns.forEach(b => b.classList.toggle('active', b.getAttribute('data-tab') === tabId));
  panels.forEach(p => p.classList.toggle('active', p.id === `tab-${tabId}`));
  if (tabId === 'knowledge-graph') {
    window.dispatchEvent(new Event('resize-graph'));
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initTabs();
  fetchSystemStats();
  initAIScholar();
  initVerseReader();
  initSemanticSearch();
  initCharacterCodex();
  initScienceBridge();
  initKnowledgeGraph();
});

// ─────────────────────────────────────────────────────────
// 0. DUAL HERITAGE THEME (OBSIDIAN / PARCHMENT)
// ─────────────────────────────────────────────────────────
function initTheme() {
  const toggleBtn = document.getElementById('theme-toggle-btn');
  const iconEl = document.getElementById('theme-toggle-icon');
  const labelEl = document.getElementById('theme-toggle-label');

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('vis_theme', theme);
    if (theme === 'light') {
      if (iconEl) iconEl.textContent = '🌙';
      if (labelEl) labelEl.textContent = 'Obsidian';
    } else {
      if (iconEl) iconEl.textContent = '☀️';
      if (labelEl) labelEl.textContent = 'Parchment';
    }
    window.dispatchEvent(new Event('vis-theme-change'));
  }

  const saved = localStorage.getItem('vis_theme') || 'dark';
  applyTheme(saved);

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });
  }
}

// ─────────────────────────────────────────────────────────
// 1. TABS NAVIGATION
// ─────────────────────────────────────────────────────────
function initTabs() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      if (tabId) switchTab(tabId);
    });
  });
}

// ─────────────────────────────────────────────────────────
// 2. SYSTEM STATS TICKER
// ─────────────────────────────────────────────────────────
async function fetchSystemStats() {
  try {
    const res = await fetch('/stats');
    const data = await res.json();
    if (data.status === 'ok' && data.tables) {
      const t = data.tables;
      document.getElementById('stats-text').textContent =
        `${t.verses || 0} Verses • ${t.characters || 0} Characters • ${t.concepts || 0} Concepts • ${t.science_links || 0} Science Links`;
    }
  } catch (err) {
    console.warn('Failed to fetch stats:', err);
    document.getElementById('stats-text').textContent = 'Vedic Corpus Active';
  }
}

// ─────────────────────────────────────────────────────────
// 3. AI SCHOLAR (RAG ENGINE)
// ─────────────────────────────────────────────────────────
function initAIScholar() {
  const askInput = document.getElementById('ai-query-input');
  const submitBtn = document.getElementById('btn-submit-ask');
  const clearBtn = document.getElementById('btn-clear-ask');
  const resultBox = document.getElementById('ai-result-container');
  const speakBtn = document.getElementById('btn-speak-answer');
  const copyBtn = document.getElementById('btn-copy-answer');
  const openCitedBtn = document.getElementById('btn-open-cited-verse');

  let currentSanskritText = '';
  let currentCitedVerseId = '';

  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      askInput.value = chip.getAttribute('data-q') || '';
      askQuestion();
    });
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      askInput.value = '';
      resultBox.classList.add('hidden');
      askInput.focus();
    });
  }

  submitBtn.addEventListener('click', askQuestion);
  askInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      askQuestion();
    }
  });

  async function askQuestion() {
    const q = askInput.value.trim();
    if (!q) {
      showToast('Please enter a question first.');
      askInput.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span>Consulting Corpus...</span>';
    resultBox.classList.remove('hidden');

    document.getElementById('ai-answer-text').innerHTML =
      '<div style="color: var(--text-muted); font-style: italic;">Searching sacred texts, grammar trees, and scientific parallels...</div>';
    document.getElementById('shloka-citation-box').classList.add('hidden');
    document.getElementById('science-parallel-box').classList.add('hidden');

    try {
      const res = await fetch('/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, k: 5 })
      });
      const data = await res.json();

      document.getElementById('ai-confidence').textContent = `Confidence: ${((data.confidence || 0) * 100).toFixed(0)}%`;
      document.getElementById('ai-model').textContent = data.model_used || 'Vedic-RAG Core';
      document.getElementById('ai-answer-text').textContent = data.answer || 'No direct answer retrieved.';

      if (data.source_verses && data.source_verses.length > 0) {
        const topVerse = data.source_verses[0];
        currentCitedVerseId = topVerse.verse_id;
        document.getElementById('shloka-citation-box').classList.remove('hidden');
        document.getElementById('cited-verse-id').textContent = topVerse.verse_id;

        try {
          const vRes = await fetch(`/verse/${encodeURIComponent(topVerse.verse_id)}`);
          const vData = await vRes.json();
          if (vData.verse) {
            document.getElementById('cited-devanagari').textContent = vData.verse.devanagari || topVerse.text;
            document.getElementById('cited-iast').textContent = vData.verse.iast || '';
            document.getElementById('cited-translation').textContent = `Translation: "${vData.verse.translation_en || ''}"`;
            currentSanskritText = vData.verse.devanagari || vData.verse.iast || topVerse.text;
          }
        } catch {
          document.getElementById('cited-devanagari').textContent = topVerse.text;
          document.getElementById('cited-iast').textContent = '';
          document.getElementById('cited-translation').textContent = '';
          currentSanskritText = topVerse.text;
        }
      }

      if (data.science_links && data.science_links.length > 0) {
        renderScienceParallel(data.science_links[0]);
      } else {
        checkAndInjectScience(q);
      }
    } catch (err) {
      document.getElementById('ai-answer-text').innerHTML =
        `<span style="color: var(--crimson-soft);">Error inquiring: ${escapeHtml(err.message)}</span>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Inquire</span><span class="btn-arrow">➔</span>';
    }
  }

  function renderScienceParallel(s) {
    const scBox = document.getElementById('science-parallel-box');
    scBox.classList.remove('hidden');
    document.getElementById('parallel-domain').textContent = s.domain || 'Science';
    document.getElementById('parallel-title').textContent = s.modern_title || '';
    document.getElementById('parallel-ref').textContent = s.modern_ref || '';
    document.getElementById('parallel-desc').textContent = s.description || s.modern_abstract || '';
  }

  async function checkAndInjectScience(q) {
    const qLower = q.toLowerCase();
    let concept = null;
    if (qLower.includes('paramanu') || qLower.includes('quantum') || qLower.includes('atomic')) concept = 'paramanu';
    else if (qLower.includes('yoga') || qLower.includes('mind') || qLower.includes('vritti') || qLower.includes('meditation')) concept = 'citta_vritti';
    else if (qLower.includes('ayurveda') || qLower.includes('dosha') || qLower.includes('health')) concept = 'tridosha';
    else if (qLower.includes('creation') || qLower.includes('nasadiya') || qLower.includes('cosmos')) concept = 'nasadiya';
    else if (qLower.includes('akasha') || qLower.includes('space') || qLower.includes('vacuum')) concept = 'akasha';

    if (!concept) return;
    try {
      const res = await fetch(`/science-links?concept_id=${concept}`);
      const data = await res.json();
      if (data.links && data.links.length > 0) {
        renderScienceParallel(data.links[0]);
      }
    } catch {}
  }

  speakBtn.addEventListener('click', () => speakSanskrit(currentSanskritText));

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const text = [
        document.getElementById('ai-answer-text').textContent,
        currentCitedVerseId ? `\n[${currentCitedVerseId}] ${document.getElementById('cited-devanagari').textContent}` : '',
      ].join('\n').trim();
      if (!text) return;
      await navigator.clipboard.writeText(text).catch(() => {});
      showToast('Copied answer and citation.');
    });
  }

  if (openCitedBtn) {
    openCitedBtn.addEventListener('click', () => {
      if (currentCitedVerseId && jumpToVerseHandler) {
        jumpToVerseHandler(currentCitedVerseId);
      }
    });
  }
}

// ─────────────────────────────────────────────────────────
// 4. SACRED VERSE READER & GRAMMATICAL BREAKDOWN
// ─────────────────────────────────────────────────────────
async function initVerseReader() {
  const container = document.getElementById('verses-container');
  const filter = document.getElementById('verse-source-filter');
  const quickFilter = document.getElementById('verse-quick-filter');
  const countDisplay = document.getElementById('verse-count-display');

  jumpToVerseHandler = async (verseId) => {
    switchTab('verse-reader');
    if (filter.value !== '') {
      filter.value = '';
      await loadVerses('');
    }
    if (quickFilter) {
      quickFilter.value = verseId;
      renderFilteredVerses();
    }
  };

  loadVerses();

  filter.addEventListener('change', () => loadVerses(filter.value));
  if (quickFilter) {
    quickFilter.addEventListener('input', renderFilteredVerses);
  }

  async function loadVerses(sourceText = '') {
    container.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 2rem;">Loading sacred verses...</div>';
    try {
      const url = sourceText ? `/verses?source_text_id=${sourceText}&limit=50` : `/verses?limit=50`;
      const res = await fetch(url);
      const data = await res.json();
      allVersesCache = data.verses || [];
      renderFilteredVerses();
    } catch (err) {
      container.innerHTML = `<div style="color: var(--crimson-soft); padding: 2rem;">Failed to load verses: ${escapeHtml(err.message)}</div>`;
    }
  }

  function renderFilteredVerses() {
    const q = (quickFilter?.value || '').trim().toLowerCase();
    const verses = q
      ? allVersesCache.filter(v =>
          (v.verse_id || '').toLowerCase().includes(q) ||
          (v.devanagari || '').toLowerCase().includes(q) ||
          (v.iast || '').toLowerCase().includes(q) ||
          (v.translation_en || '').toLowerCase().includes(q)
        )
      : allVersesCache;

    countDisplay.textContent = `Showing ${verses.length} verse${verses.length === 1 ? '' : 's'}`;
    container.innerHTML = '';

    if (verses.length === 0) {
      container.innerHTML = '<div class="empty-state-card">No verses match your current filter.</div>';
      return;
    }

    for (const v of verses) {
      const safeId = v.verse_id.replace(/\./g, '_');
      const card = document.createElement('div');
      card.className = 'verse-card';
      card.innerHTML = `
        <div class="verse-card-header">
          <div style="display:flex;align-items:center;gap:0.6rem;">
            <span class="verse-tag-pill">${escapeHtml(v.verse_id)}</span>
            <span class="verse-era">${escapeHtml(v.era || 'Classical')} Canon</span>
          </div>
          <div class="verse-card-actions">
            <button class="icon-action-btn recite-btn" type="button" title="Recite Sanskrit">🔊</button>
            <button class="icon-action-btn copy-btn" type="button" title="Copy śloka">📋</button>
          </div>
        </div>
        <div class="devanagari-text" style="font-size: 1.24rem;">${escapeHtml(v.devanagari).replace(/\n/g, '<br>')}</div>
        <div class="iast-text">${escapeHtml(v.iast)}</div>
        <div class="translation-text"><strong>Meaning:</strong> ${escapeHtml(v.translation_en || 'Exposition in progress')}</div>
        <div class="words-breakdown-section">
          <div class="words-header">Pāṇinian Grammatical Breakdown (Click any pada):</div>
          <div class="words-chips-container" id="padas-${safeId}">
            <span style="color: var(--text-muted); font-size: 0.85rem;">Analyzing padas...</span>
          </div>
        </div>
      `;
      card.querySelector('.recite-btn').addEventListener('click', () => speakSanskrit(v.devanagari || v.iast));
      card.querySelector('.copy-btn').addEventListener('click', async () => {
        await navigator.clipboard.writeText(`[${v.verse_id}]\n${v.devanagari}\n${v.iast}\n${v.translation_en || ''}`).catch(() => {});
        showToast(`Copied ${v.verse_id}`);
      });
      container.appendChild(card);
      loadWordsForVerse(v.verse_id);
    }
  }

  async function loadWordsForVerse(verseId) {
    const padasBox = document.getElementById(`padas-${verseId.replace(/\./g, '_')}`);
    if (!padasBox) return;

    try {
      const res = await fetch(`/verse/${encodeURIComponent(verseId)}`);
      const data = await res.json();
      const words = data.words || [];

      padasBox.innerHTML = '';
      if (words.length === 0) {
        padasBox.innerHTML = '<span style="color: var(--text-muted); font-size: 0.85rem;">Word-level decomposition parsed via Vidyut rules</span>';
        return;
      }

      words.forEach(w => {
        const chip = document.createElement('button');
        chip.className = 'pada-chip';
        chip.type = 'button';
        chip.textContent = w.surface_devanagari || w.surface_form;
        chip.title = `${w.surface_form}: ${w.meaning_en || 'Click for grammar details'}`;
        chip.addEventListener('click', () => showGrammarModal(w));
        padasBox.appendChild(chip);
      });
    } catch {}
  }
}

// ─────────────────────────────────────────────────────────
// 5. WORD GRAMMAR MODAL
// ─────────────────────────────────────────────────────────
function showGrammarModal(word) {
  const modal = document.getElementById('grammar-modal');
  const title = document.getElementById('modal-word-title');
  const content = document.getElementById('modal-grammar-content');
  const closeBtn = document.getElementById('modal-close');
  const speakPadaBtn = document.getElementById('btn-speak-pada');

  title.textContent = `${word.surface_devanagari || word.surface_form} (${word.stem || word.surface_form})`;
  content.innerHTML = `
    <div class="grammar-row">
      <span class="grammar-label">Pada ID:</span>
      <span class="grammar-value">${escapeHtml(word.pada_id)}</span>
    </div>
    <div class="grammar-row">
      <span class="grammar-label">Verbal Root (Dhātu):</span>
      <span class="grammar-value">${word.dhatu ? `√${escapeHtml(word.dhatu)}` : 'Prātipadika (Nominal base)'}</span>
    </div>
    <div class="grammar-row">
      <span class="grammar-label">Inflectional Case (Vibhakti):</span>
      <span class="grammar-value">${escapeHtml(word.vibhakti_name || (word.vibhakti ? `Case ${word.vibhakti}` : 'Avyaya (Indeclinable)'))}</span>
    </div>
    <div class="grammar-row">
      <span class="grammar-label">Grammatical Number (Vacana):</span>
      <span class="grammar-value">${escapeHtml(word.vachana_name || 'Singular / Uninflected')}</span>
    </div>
    <div class="grammar-row">
      <span class="grammar-label">Gender (Liṅga):</span>
      <span class="grammar-value">${word.linga === 'm' ? 'Masculine (Puṃliṅga)' : word.linga === 'f' ? 'Feminine (Strīliṅga)' : word.linga === 'n' ? 'Neuter (Napuṃsakaliṅga)' : 'N/A'}</span>
    </div>
    <div class="grammar-row">
      <span class="grammar-label">English Definition:</span>
      <span class="grammar-value" style="color: var(--gold-primary);">${escapeHtml(word.meaning_en || 'Root analysis complete')}</span>
    </div>
  `;

  modal.classList.remove('hidden');

  if (speakPadaBtn) {
    speakPadaBtn.onclick = () => speakSanskrit(word.surface_devanagari || word.surface_form);
  }
  const closeModal = () => modal.classList.add('hidden');
  closeBtn.onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };
  document.onkeydown = (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
  };
}

// ─────────────────────────────────────────────────────────
// 6. SEMANTIC SEARCH
// ─────────────────────────────────────────────────────────
function initSemanticSearch() {
  const input = document.getElementById('search-query-input');
  const sourceFilter = document.getElementById('search-source-filter');
  const btn = document.getElementById('btn-submit-search');
  const container = document.getElementById('search-results-container');

  document.querySelectorAll('.search-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      input.value = chip.getAttribute('data-sq') || '';
      performSearch();
    });
  });

  btn.addEventListener('click', performSearch);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') performSearch();
  });

  async function performSearch() {
    const q = input.value.trim();
    if (!q) {
      showToast('Enter a search concept first.');
      input.focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Searching...';
    container.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 2rem;">Searching conceptual matches across ślokas...</div>';

    try {
      const payload = { query: q, limit: 10 };
      if (sourceFilter?.value) {
        payload.source_text_id = sourceFilter.value;
      }

      const res = await fetch('/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      const results = data.results || [];

      container.innerHTML = '';
      if (results.length === 0) {
        container.innerHTML = '<div class="empty-state-card">No matching verses found. Try another conceptual query or select All Canons.</div>';
        return;
      }

      results.forEach(r => {
        const card = document.createElement('div');
        card.className = 'verse-card';
        card.style.marginBottom = '1.1rem';
        const similarityPct = Math.round((r.similarity || 0.85) * 100);

        card.innerHTML = `
          <div class="verse-card-header">
            <span class="verse-tag-pill">${escapeHtml(r.verse_id)}</span>
            <div class="verse-card-actions">
              <span class="badge confidence-badge">Match: ${similarityPct}%</span>
              <button class="text-link-btn open-verse-btn" type="button">Inspect →</button>
            </div>
          </div>
          <div class="devanagari-text" style="font-size: 1.12rem; white-space: pre-line;">${escapeHtml(r.text)}</div>
        `;
        card.querySelector('.open-verse-btn').addEventListener('click', () => {
          if (jumpToVerseHandler) jumpToVerseHandler(r.verse_id);
        });
        container.appendChild(card);
      });
    } catch (err) {
      container.innerHTML = `<div style="color: var(--crimson-soft); padding: 2rem;">Search failed: ${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Search';
    }
  }
}

// ─────────────────────────────────────────────────────────
// 7. CHARACTER CODEX
// ─────────────────────────────────────────────────────────
async function initCharacterCodex() {
  const container = document.getElementById('characters-container');
  const filterBar = document.getElementById('char-type-filters');
  const searchInput = document.getElementById('char-search-input');
  let activeType = '';

  try {
    const res = await fetch('/characters');
    const data = await res.json();
    allCharactersCache = data.characters || [];

    const types = [...new Set(allCharactersCache.map(c => c.char_type || 'Seer'))];
    if (filterBar) {
      types.forEach(t => {
        const pill = document.createElement('button');
        pill.className = 'filter-pill';
        pill.type = 'button';
        pill.setAttribute('data-ctype', t);
        pill.textContent = t;
        filterBar.appendChild(pill);
      });
      filterBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-pill');
        if (!btn) return;
        activeType = btn.getAttribute('data-ctype') || '';
        filterBar.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p === btn));
        renderCharacters();
      });
    }
    if (searchInput) {
      searchInput.addEventListener('input', renderCharacters);
    }

    renderCharacters();
  } catch (err) {
    container.innerHTML = `<div style="color: var(--crimson-soft);">Failed to load characters: ${escapeHtml(err.message)}</div>`;
  }

  function renderCharacters() {
    const q = (searchInput?.value || '').trim().toLowerCase();
    const list = allCharactersCache.filter(c => {
      const matchType = !activeType || (c.char_type || 'Seer') === activeType;
      const matchQ = !q ||
        (c.name_en || '').toLowerCase().includes(q) ||
        (c.name_sa || '').toLowerCase().includes(q) ||
        (c.lineage || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q);
      return matchType && matchQ;
    });

    container.innerHTML = '';
    if (list.length === 0) {
      container.innerHTML = '<div class="empty-state-card">No characters match this filter.</div>';
      return;
    }

    list.forEach(c => {
      const card = document.createElement('div');
      card.className = 'char-card';
      card.innerHTML = `
        <div class="char-header">
          <div class="char-names">
            <h3>${escapeHtml(c.name_en)}</h3>
            <div class="sa-name">${escapeHtml(c.name_sa || '')}</div>
          </div>
          <span class="char-type-badge">${escapeHtml(c.char_type || 'Seer')}</span>
        </div>
        <div class="char-desc">${escapeHtml(c.description || '')}</div>
        <div class="char-meta">
          <div><strong>Lineage:</strong> ${escapeHtml(c.lineage || 'Ancient tradition')}</div>
          <div><strong>Attributes:</strong> ${escapeHtml(c.attributes || 'Dharmic guidance')}</div>
        </div>
      `;
      container.appendChild(card);
    });
  }
}

// ─────────────────────────────────────────────────────────
// 8. SCIENCE BRIDGE
// ─────────────────────────────────────────────────────────
async function initScienceBridge() {
  const container = document.getElementById('science-links-container');
  const domainBar = document.getElementById('science-domain-filters');
  let activeDomain = '';

  try {
    const res = await fetch('/science-links');
    const data = await res.json();
    allScienceCache = data.links || [];

    const domains = [...new Set(allScienceCache.map(l => l.domain || 'Science'))];
    if (domainBar) {
      domains.forEach(d => {
        const pill = document.createElement('button');
        pill.className = 'filter-pill';
        pill.type = 'button';
        pill.setAttribute('data-domain', d);
        pill.textContent = d;
        domainBar.appendChild(pill);
      });
      domainBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-pill');
        if (!btn) return;
        activeDomain = btn.getAttribute('data-domain') || '';
        domainBar.querySelectorAll('.filter-pill').forEach(p => p.classList.toggle('active', p === btn));
        renderScience();
      });
    }

    renderScience();
  } catch (err) {
    container.innerHTML = `<div style="color: var(--crimson-soft);">Failed to load science links: ${escapeHtml(err.message)}</div>`;
  }

  function renderScience() {
    const list = activeDomain
      ? allScienceCache.filter(l => (l.domain || 'Science') === activeDomain)
      : allScienceCache;

    container.innerHTML = '';
    list.forEach(l => {
      const card = document.createElement('div');
      card.className = 'science-card';
      card.innerHTML = `
        <div class="science-header">
          <span class="atom-icon">⚛️</span>
          <h4>${escapeHtml(l.concept_id.toUpperCase())} ⇄ ${escapeHtml(l.domain)}</h4>
          <span class="domain-tag">${escapeHtml(l.domain)}</span>
        </div>
        <div class="parallel-title">${escapeHtml(l.modern_title)}</div>
        <div class="parallel-ref">${escapeHtml(l.modern_ref)}</div>
        <p class="parallel-desc">${escapeHtml(l.description || l.modern_abstract)}</p>
        <div style="margin-top: 0.9rem; display:flex; justify-content:space-between; align-items:center; gap:0.5rem; flex-wrap:wrap;">
          <span style="font-size: 0.8rem; color: var(--gold-primary);">
            Anchor: <strong>${escapeHtml(l.verse_id)}</strong> (${((l.confidence || 0.9) * 100).toFixed(0)}%)
          </span>
          <button class="text-link-btn open-anchor-btn" type="button">Read Śloka →</button>
        </div>
      `;
      card.querySelector('.open-anchor-btn').addEventListener('click', () => {
        if (jumpToVerseHandler) jumpToVerseHandler(l.verse_id);
      });
      container.appendChild(card);
    });
  }
}

// ─────────────────────────────────────────────────────────
// 9. KNOWLEDGE GRAPH (THEME-AWARE INTERACTIVE CANVAS)
// ─────────────────────────────────────────────────────────
function initKnowledgeGraph() {
  const canvas = document.getElementById('knowledge-graph-canvas');
  const inspector = document.getElementById('graph-node-inspector');
  const resetBtn = document.getElementById('btn-reset-graph');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width = canvas.width;
  let height = canvas.height;

  const basePositions = [
    { id: 'BG', label: 'Bhagavad Gita', type: 'text', rx: 0.34, ry: 0.30, r: 24, color: '#f6c453' },
    { id: 'YS', label: 'Yoga Sutras', type: 'text', rx: 0.65, ry: 0.28, r: 24, color: '#f6c453' },
    { id: 'RV', label: 'Rigveda', type: 'text', rx: 0.50, ry: 0.14, r: 26, color: '#f6c453' },
    { id: 'CS', label: 'Charaka Samhita', type: 'text', rx: 0.81, ry: 0.42, r: 22, color: '#f6c453' },

    { id: 'krishna', label: 'Krishna', type: 'char', rx: 0.17, ry: 0.22, r: 20, color: '#c084fc' },
    { id: 'arjuna', label: 'Arjuna', type: 'char', rx: 0.17, ry: 0.44, r: 18, color: '#c084fc' },
    { id: 'patanjali', label: 'Patanjali', type: 'char', rx: 0.80, ry: 0.18, r: 18, color: '#c084fc' },

    { id: 'karma', label: 'Karma', type: 'concept', rx: 0.33, ry: 0.62, r: 18, color: '#38bdf8' },
    { id: 'dharma', label: 'Dharma', type: 'concept', rx: 0.50, ry: 0.47, r: 22, color: '#38bdf8' },
    { id: 'paramanu', label: 'Paramanu (Atom)', type: 'concept', rx: 0.44, ry: 0.72, r: 20, color: '#38bdf8' },
    { id: 'citta', label: 'Citta-Vritti', type: 'concept', rx: 0.66, ry: 0.60, r: 18, color: '#38bdf8' },
    { id: 'tridosha', label: 'Tridosha', type: 'concept', rx: 0.84, ry: 0.64, r: 18, color: '#38bdf8' },

    { id: 'quantum', label: 'Quantum Physics', type: 'science', rx: 0.34, ry: 0.89, r: 22, color: '#10b981' },
    { id: 'neuro', label: 'Neuroscience (fMRI)', type: 'science', rx: 0.64, ry: 0.85, r: 22, color: '#10b981' },
    { id: 'biology', label: 'Circadian Biology', type: 'science', rx: 0.86, ry: 0.86, r: 20, color: '#10b981' },
  ];

  let nodes = [];
  function resetPositions() {
    nodes = basePositions.map(n => ({ ...n, x: width * n.rx, y: height * n.ry }));
  }

  function resizeCanvas() {
    const prevW = width || 1000;
    const prevH = height || 540;
    canvas.width = canvas.parentElement.clientWidth ? canvas.parentElement.clientWidth - 40 : 1000;
    canvas.height = window.innerWidth < 640 ? 420 : 540;
    width = canvas.width;
    height = canvas.height;
    if (nodes.length === 0) {
      resetPositions();
    } else {
      nodes.forEach(n => {
        n.x = (n.x / prevW) * width;
        n.y = (n.y / prevH) * height;
      });
    }
  }
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('resize-graph', resizeCanvas);
  resizeCanvas();

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      resetPositions();
      selectedNode = null;
      if (inspector) inspector.textContent = '💡 Click or drag any node to inspect its connected texts, seers, and scientific concepts.';
    });
  }

  const edges = [
    { from: 'BG', to: 'krishna' },
    { from: 'BG', to: 'arjuna' },
    { from: 'BG', to: 'karma' },
    { from: 'BG', to: 'dharma' },
    { from: 'YS', to: 'patanjali' },
    { from: 'YS', to: 'citta' },
    { from: 'RV', to: 'paramanu' },
    { from: 'RV', to: 'dharma' },
    { from: 'CS', to: 'tridosha' },
    { from: 'paramanu', to: 'quantum' },
    { from: 'citta', to: 'neuro' },
    { from: 'tridosha', to: 'biology' },
    { from: 'dharma', to: 'karma' },
  ];

  let draggedNode = null;
  let hoveredNode = null;
  let selectedNode = null;

  function canvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function findNodeAt(mx, my) {
    for (const node of nodes) {
      const dx = mx - node.x;
      const dy = my - node.y;
      if (Math.sqrt(dx * dx + dy * dy) <= node.r + 4) return node;
    }
    return null;
  }

  function inspectNode(node) {
    selectedNode = node;
    if (!inspector || !node) return;
    const connectedIds = edges
      .filter(e => e.from === node.id || e.to === node.id)
      .map(e => (e.from === node.id ? e.to : e.from));
    const labels = connectedIds
      .map(id => nodes.find(n => n.id === id)?.label || id)
      .join(' · ');
    inspector.innerHTML = `<strong>${escapeHtml(node.label)}</strong> (${escapeHtml(node.type.toUpperCase())}) — Connected to: ${escapeHtml(labels || 'Core Ontology')}`;
  }

  canvas.addEventListener('mousedown', (e) => {
    const { x, y } = canvasCoords(e.clientX, e.clientY);
    const hit = findNodeAt(x, y);
    if (hit) {
      draggedNode = hit;
      inspectNode(hit);
    }
  });

  window.addEventListener('mousemove', (e) => {
    const { x, y } = canvasCoords(e.clientX, e.clientY);
    if (draggedNode) {
      draggedNode.x = Math.max(draggedNode.r, Math.min(width - draggedNode.r, x));
      draggedNode.y = Math.max(draggedNode.r, Math.min(height - draggedNode.r, y));
    } else {
      hoveredNode = findNodeAt(x, y);
    }
  });

  window.addEventListener('mouseup', () => { draggedNode = null; });

  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const { x, y } = canvasCoords(e.touches[0].clientX, e.touches[0].clientY);
    const hit = findNodeAt(x, y);
    if (hit) {
      draggedNode = hit;
      inspectNode(hit);
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (!draggedNode || e.touches.length !== 1) return;
    const { x, y } = canvasCoords(e.touches[0].clientX, e.touches[0].clientY);
    draggedNode.x = Math.max(draggedNode.r, Math.min(width - draggedNode.r, x));
    draggedNode.y = Math.max(draggedNode.r, Math.min(height - draggedNode.r, y));
  }, { passive: true });

  canvas.addEventListener('touchend', () => { draggedNode = null; });

  function getThemeCanvasColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      edge: cs.getPropertyValue('--canvas-edge').trim() || 'rgba(246, 196, 83, 0.24)',
      label: cs.getPropertyValue('--canvas-label').trim() || '#f7f3e9',
      ring: document.documentElement.getAttribute('data-theme') === 'light' ? '#fffdf8' : '#0c0a14',
    };
  }

  let themeColors = getThemeCanvasColors();
  window.addEventListener('vis-theme-change', () => {
    themeColors = getThemeCanvasColors();
  });

  function drawGraph() {
    ctx.clearRect(0, 0, width, height);

    edges.forEach(e => {
      const n1 = nodes.find(n => n.id === e.from);
      const n2 = nodes.find(n => n.id === e.to);
      if (n1 && n2) {
        const isHighlighted = selectedNode && (selectedNode.id === n1.id || selectedNode.id === n2.id);
        ctx.beginPath();
        ctx.moveTo(n1.x, n1.y);
        ctx.lineTo(n2.x, n2.y);
        ctx.strokeStyle = isHighlighted ? '#f59e0b' : themeColors.edge;
        ctx.lineWidth = isHighlighted ? 2.5 : 1.5;
        ctx.stroke();
      }
    });

    nodes.forEach(node => {
      const active = hoveredNode === node || draggedNode === node || selectedNode === node;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      ctx.fillStyle = node.color;
      ctx.shadowColor = node.color;
      ctx.shadowBlur = active ? 20 : 8;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = active ? 3 : 2;
      ctx.strokeStyle = themeColors.ring;
      ctx.stroke();

      ctx.font = '600 12px Inter, sans-serif';
      ctx.fillStyle = themeColors.label;
      ctx.textAlign = 'center';
      ctx.fillText(node.label, node.x, node.y + node.r + 16);
    });

    requestAnimationFrame(drawGraph);
  }

  drawGraph();
}

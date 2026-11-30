const DB_NAME = 'GymLogDB';
const DB_VERSION = 1;
const STORE_NAME = 'sets';

const ACTIVE_SESSION_KEY = 'gymlog_active_session_id';
const ACTIVE_BLOCK_KEY = 'gymlog_active_block';

let db = null;
let allSets = [];

function getActiveSessionId() {
  return localStorage.getItem(ACTIVE_SESSION_KEY) || '';
}

function setActiveSessionId(id) {
  if (id) localStorage.setItem(ACTIVE_SESSION_KEY, id);
  else localStorage.removeItem(ACTIVE_SESSION_KEY);
}

function ensureSessionId() {
  let sid = getActiveSessionId();
  if (!sid) {
    sid = 'sess_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    setActiveSessionId(sid);
  }
  return sid;
}

function getActiveBlock() {
  try {
    return JSON.parse(localStorage.getItem(ACTIVE_BLOCK_KEY) || 'null');
  } catch {
    return null;
  }
}

function setActiveBlock(blockObj) {
  if (blockObj) localStorage.setItem(ACTIVE_BLOCK_KEY, JSON.stringify(blockObj));
  else localStorage.removeItem(ACTIVE_BLOCK_KEY);
}

function startNewBlock(exerciseName = '') {
  ensureSessionId();
  const cleanName = (exerciseName || '').trim();
  const newBlock = {
    blockId: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    exercise: cleanName
  };
  setActiveBlock(newBlock);
  renderActiveBlockBanner();
  renderCurrentSession();
}

function closeActiveBlock() {
  setActiveBlock(null);
  renderActiveBlockBanner();
  renderCurrentSession();
}

function renderActiveBlockBanner() {
  const labelEl = document.getElementById('activeBlockLabel');
  const hintEl = document.getElementById('activeBlockHint');
  const closeBtn = document.getElementById('btnCloseBlock');
  if (!labelEl || !hintEl || !closeBtn) return;

  const activeBlock = getActiveBlock();
  const sid = getActiveSessionId();

  if (!activeBlock || !sid) {
    labelEl.textContent = 'Nessun blocco attivo';
    hintEl.textContent = 'Premi "Nuovo blocco" o salva una serie';
    closeBtn.style.display = 'none';
    return;
  }

  const blockSets = allSets.filter(
    (s) => s.sessionId === sid && s.blockId === activeBlock.blockId
  );
  const title = activeBlock.exercise || (blockSets[0] && blockSets[0].exercise) || 'Blocco in corso';
  labelEl.textContent = `Blocco attivo: ${title}`;
  hintEl.textContent = `${blockSets.length} ${blockSets.length === 1 ? 'serie' : 'serie'} in questo blocco`;
  closeBtn.style.display = 'inline-block';
}

function openDB(onReady) {
  const request = indexedDB.open(DB_NAME, DB_VERSION);

  request.onupgradeneeded = (event) => {
    const database = event.target.result;
    if (!database.objectStoreNames.contains(STORE_NAME)) {
      const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      store.createIndex('timestamp', 'timestamp', { unique: false });
      store.createIndex('sessionId', 'sessionId', { unique: false });
    }
  };

  request.onsuccess = (event) => {
    db = event.target.result;
    loadAllSets(onReady);
  };

  request.onerror = () => {
    alert('Errore durante l’apertura del database locale.');
  };
}

function loadAllSets(callback) {
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readonly');
  const store = tx.objectStore(STORE_NAME);
  const req = store.getAll();

  req.onsuccess = () => {
    allSets = (req.result || []).sort((a, b) => a.timestamp - b.timestamp);
    if (callback) callback();
  };
}

function addSetToDB(record) {
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  store.put(record);

  tx.oncomplete = () => {
    loadAllSets(() => {
      refreshAllViews();
    });
  };
}

function deleteSet(id) {
  if (!db) return;
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  store.delete(id);

  tx.oncomplete = () => {
    loadAllSets(() => {
      refreshAllViews();
    });
  };
}

function handleAddSet() {
  const exInput = document.getElementById('exercise');
  const weightInput = document.getElementById('weight');
  const repsInput = document.getElementById('reps');
  const rpeInput = document.getElementById('rpe');
  const typeSelect = document.getElementById('setType');
  const notesInput = document.getElementById('notes');

  const exercise = exInput.value.trim();
  const weight = parseFloat(weightInput.value);
  const reps = parseInt(repsInput.value, 10);
  const rpe = rpeInput.value ? parseFloat(rpeInput.value) : null;
  const setType = typeSelect.value;
  const notes = notesInput.value.trim();

  if (!exercise || Number.isNaN(weight) || Number.isNaN(reps)) {
    alert('Inserisci esercizio, carico e ripetizioni.');
    return;
  }

  const sessionId = ensureSessionId();
  let activeBlock = getActiveBlock();

  if (!activeBlock) {
    activeBlock = {
      blockId: 'blk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      exercise
    };
    setActiveBlock(activeBlock);
  } else if (!activeBlock.exercise) {
    activeBlock.exercise = exercise;
    setActiveBlock(activeBlock);
  }

  const record = {
    id: 'set_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    sessionId,
    blockId: activeBlock.blockId,
    timestamp: Date.now(),
    exercise,
    weight,
    reps,
    rpe,
    setType,
    notes
  };

  addSetToDB(record);
  repsInput.value = '';
  notesInput.value = '';
}

function closeCurrentSession() {
  const sid = getActiveSessionId();
  if (!sid) return;
  const count = allSets.filter((s) => s.sessionId === sid).length;
  if (count === 0) return;

  if (!confirm('Vuoi chiudere la sessione corrente e iniziarne una nuova alla prossima serie?')) {
    return;
  }
  setActiveSessionId('');
  setActiveBlock(null);
  renderActiveBlockBanner();
  renderCurrentSession();
}

function renderExerciseSuggestions() {
  const listEl = document.getElementById('exerciseList');
  if (!listEl) return;
  const uniqueExercises = [...new Set(allSets.map((s) => s.exercise).filter(Boolean))];
  listEl.innerHTML = uniqueExercises.map((ex) => `<option value="${ex}"></option>`).join('');
}

function renderCurrentSession() {
  const container = document.getElementById('currentSessionSetsList');
  const infoLabel = document.getElementById('sessionInfoLabel');
  const closeBtn = document.getElementById('btnCloseSession');
  if (!container || !infoLabel || !closeBtn) return;

  const sid = getActiveSessionId();
  const sessionSets = sid ? allSets.filter((s) => s.sessionId === sid) : [];

  if (!sid || sessionSets.length === 0) {
    infoLabel.textContent = 'Inizia aggiungendo la prima serie';
    closeBtn.style.display = 'none';
    container.innerHTML = '<div class="set-meta">Nessuna serie nella sessione corrente.</div>';
    renderActiveBlockBanner();
    return;
  }

  closeBtn.style.display = 'inline-block';
  const startDate = new Date(Math.min(...sessionSets.map((s) => s.timestamp)));
  infoLabel.textContent = `Avviata alle ${startDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })} · ${sessionSets.length} serie`;

  const groups = [];
  const map = new Map();
  sessionSets.forEach((s) => {
    const key = s.blockId || ('legacy_' + s.exercise);
    if (!map.has(key)) {
      const grp = { key, title: s.exercise, items: [] };
      map.set(key, grp);
      groups.push(grp);
    }
    map.get(key).items.push(s);
  });

  container.innerHTML = groups
    .map((grp, idx) => {
      const rows = grp.items
        .map((s, sIdx) => {
          const warmupTag = s.setType === 'warmup' ? '<span class="tag tag-warmup">Risc.</span>' : '';
          return `
            <div class="set-item">
              <div>
                <div class="set-title">Serie ${sIdx + 1}: ${s.weight} kg × ${s.reps}${s.rpe ? ` · RPE ${s.rpe}` : ''}${warmupTag}</div>
                <div class="set-meta">${s.notes || ''}</div>
              </div>
              <button class="btn-del" onclick="deleteSet('${s.id}')" aria-label="Elimina">✕</button>
            </div>`;
        })
        .join('');
      return `
        <div class="block-group">
          <div class="block-group-title">Blocco ${idx + 1} · ${grp.title}</div>
          ${rows}
        </div>`;
    })
    .join('');

  renderActiveBlockBanner();
}

function getWeekKey(ts) {
  const d = new Date(ts);
  const day = d.getDay() || 7;
  const monday = new Date(d);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(d.getDate() - day + 1);
  return monday.toISOString().slice(0, 10);
}

function formatWeekLabel(mondayStr) {
  const start = new Date(mondayStr + 'T00:00:00');
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const opts = { day: '2-digit', month: 'short' };
  return `${start.toLocaleDateString('it-IT', opts)} – ${end.toLocaleDateString('it-IT', opts)}`;
}

function renderReport() {
  const selectEl = document.getElementById('weekSelect');
  const gridEl = document.getElementById('weekSummaryGrid');
  const detailsEl = document.getElementById('reportDetails');
  if (!selectEl || !gridEl || !detailsEl) return;

  const workingSets = allSets.filter((s) => s.setType !== 'warmup');
  const weeks = [...new Set(workingSets.map((s) => getWeekKey(s.timestamp)))].sort().reverse();

  if (weeks.length === 0) {
    selectEl.innerHTML = '<option value="">Nessun dato disponibile</option>';
    gridEl.innerHTML = '';
    detailsEl.innerHTML = '<div class="set-meta">Registra almeno una serie allenante per vedere il report.</div>';
    return;
  }

  const currentSelected = selectEl.value && weeks.includes(selectEl.value) ? selectEl.value : weeks[0];
  selectEl.innerHTML = weeks
    .map((w) => `<option value="${w}" ${w === currentSelected ? 'selected' : ''}>Settimana ${formatWeekLabel(w)}</option>`)
    .join('');

  const weekSets = workingSets.filter((s) => getWeekKey(s.timestamp) === selectEl.value);
  const totalVolume = weekSets.reduce((acc, s) => acc + s.weight * s.reps, 0);
  const totalSessions = new Set(weekSets.map((s) => s.sessionId || getWeekKey(s.timestamp) + '_' + new Date(s.timestamp).getDate())).size;

  gridEl.innerHTML = `
    <div class="stat-box">
      <div class="stat-val">${weekSets.length}</div>
      <div class="stat-lbl">Serie</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${Math.round(totalVolume)} kg</div>
      <div class="stat-lbl">Volume</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${totalSessions}</div>
      <div class="stat-lbl">Sessioni</div>
    </div>
  `;

  const prevWeek = weeks[weeks.indexOf(selectEl.value) + 1];
  const prevSets = prevWeek ? workingSets.filter((s) => getWeekKey(s.timestamp) === prevWeek) : [];

  const byExercise = new Map();
  weekSets.forEach((s) => {
    const maxW = byExercise.get(s.exercise) || 0;
    if (s.weight > maxW) byExercise.set(s.exercise, s.weight);
  });

  const prevByExercise = new Map();
  prevSets.forEach((s) => {
    const maxW = prevByExercise.get(s.exercise) || 0;
    if (s.weight > maxW) prevByExercise.set(s.exercise, s.weight);
  });

  detailsEl.innerHTML = [...byExercise.entries()]
    .map(([ex, topW]) => {
      const prevW = prevByExercise.get(ex);
      let badge = '<span class="tag tag-eq">Prima sett.</span>';
      if (prevW !== undefined) {
        if (topW > prevW) badge = `<span class="tag tag-up">+${(topW - prevW).toFixed(1)} kg</span>`;
        else if (topW < prevW) badge = `<span class="tag tag-down">${(topW - prevW).toFixed(1)} kg</span>`;
        else badge = '<span class="tag tag-eq">= Stabile</span>';
      }
      return `
        <div class="set-item">
          <div class="set-title">${ex}</div>
          <div>Max: <strong>${topW} kg</strong> ${badge}</div>
        </div>`;
    })
    .join('');
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(allSets, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gymlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleImportFile(event) {
  const file = event.target.files?.[0];
  if (!file || !db) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed)) throw new Error('Formato non valido');

      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      parsed.forEach((item) => {
        if (item && item.id) store.put(item);
      });
      tx.oncomplete = () => {
        loadAllSets(() => {
          refreshAllViews();
          alert('Backup importato con successo.');
        });
      };
    } catch {
      alert('File JSON non valido.');
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

function refreshAllViews() {
  renderExerciseSuggestions();
  renderCurrentSession();
  renderReport();
}

function setMenuOpen(isOpen) {
  const menu = document.getElementById('hamburgerMenu');
  const backdrop = document.getElementById('menuBackdrop');
  const toggleBtn = document.getElementById('btnMenuToggle');
  if (!menu || !backdrop || !toggleBtn) return;

  menu.classList.toggle('open', isOpen);
  backdrop.classList.toggle('open', isOpen);
  toggleBtn.setAttribute('aria-expanded', String(isOpen));
}

function switchView(targetId) {
  document.querySelectorAll('#hamburgerMenu button[data-target]').forEach((b) => {
    b.classList.toggle('active', b.dataset.target === targetId);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === targetId);
  });
  setMenuOpen(false);
  refreshAllViews();
}

function bindEvents() {
  const toggleBtn = document.getElementById('btnMenuToggle');
  const backdrop = document.getElementById('menuBackdrop');
  const menu = document.getElementById('hamburgerMenu');

  toggleBtn?.addEventListener('click', () => {
    const isOpen = menu?.classList.contains('open');
    setMenuOpen(!isOpen);
  });

  backdrop?.addEventListener('click', () => setMenuOpen(false));

  document.getElementById('appTitle')?.addEventListener('click', () => {
    switchView('view-log');
  });

  document.querySelectorAll('#hamburgerMenu button[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.target);
    });
  });

  document.getElementById('btnAddSet')?.addEventListener('click', handleAddSet);
  document.getElementById('btnCloseSession')?.addEventListener('click', closeCurrentSession);

  document.getElementById('btnNewBlock')?.addEventListener('click', () => {
    const exVal = document.getElementById('exercise')?.value || '';
    startNewBlock(exVal);
  });

  document.getElementById('btnCloseBlock')?.addEventListener('click', () => {
    closeActiveBlock();
  });

  document.getElementById('weekSelect')?.addEventListener('change', renderReport);
  document.getElementById('btnExport')?.addEventListener('click', exportJSON);
  document.getElementById('btnImportTrigger')?.addEventListener('click', () => {
    document.getElementById('importFile')?.click();
  });
  document.getElementById('importFile')?.addEventListener('change', handleImportFile);
}

window.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  openDB(() => {
    refreshAllViews();
  });
});
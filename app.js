const DB_NAME = 'GymLogDB';
const DB_VERSION = 1;
const STORE_NAME = 'sets';

const ACTIVE_SESSION_KEY = 'gymlog_active_session_id';
const ACTIVE_BLOCK_KEY = 'gymlog_active_block';
const ACTIVE_VIEW_KEY = 'gymlog_active_view';
const SELECTED_DAY_KEY = 'gymlog_selected_day_index';
const WEEKLY_FREQ_KEY = 'gymlog_weekly_frequency';
const WEEKLY_MUSCLES_KEY = 'gymlog_weekly_muscles';

let db = null;
let allSets = [];
let selectedDayIndex = parseInt(localStorage.getItem(SELECTED_DAY_KEY) || '0', 10) || 0;

function getWeeklyFrequency() {
  const raw = localStorage.getItem(WEEKLY_FREQ_KEY);
  const parsed = parseInt(raw || '', 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 14 ? parsed : null;
}

function setWeeklyFrequency(freq) {
  if (freq && freq >= 1 && freq <= 14) {
    localStorage.setItem(WEEKLY_FREQ_KEY, String(freq));
  } else {
    localStorage.removeItem(WEEKLY_FREQ_KEY);
  }
}

function getWeeklyMuscles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(WEEKLY_MUSCLES_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setWeeklyMuscles(list) {
  localStorage.setItem(WEEKLY_MUSCLES_KEY, JSON.stringify(list));
}

function renderMuscleSplitInputs(count, existingValues = []) {
  const container = document.getElementById('muscleSplitContainer');
  if (!container) return;

  if (!Number.isInteger(count) || count < 1 || count > 14) {
    container.innerHTML = '';
    return;
  }

  const placeholders = [
    'Es. Petto, Tricipiti',
    'Es. Dorso, Bicipiti',
    'Es. Gambe, Addome',
    'Es. Spalle, Braccia'
  ];

  container.innerHTML = Array.from({ length: count }, (_, idx) => {
    const val = existingValues[idx] || '';
    const ph = placeholders[idx] || 'Es. Gruppi muscolari del giorno';
    return `
      <div class="split-day-box">
        <label for="muscleDay_${idx}">Giorno ${idx + 1} — Gruppi muscolari</label>
        <input
          id="muscleDay_${idx}"
          class="muscle-day-input"
          type="text"
          value="${val.replace(/"/g, '&quot;')}"
          placeholder="${ph}"
        />
      </div>`;
  }).join('');
}

function handleFrequencyChange() {
  const input = document.getElementById('weeklyFrequencyInput');
  if (!input) return;

  const currentInputs = [...document.querySelectorAll('.muscle-day-input')].map((el) => el.value);
  const savedMuscles = getWeeklyMuscles();
  const baseValues = currentInputs.length > 0 ? currentInputs : savedMuscles;

  const val = parseInt(input.value, 10);
  if (Number.isNaN(val) || val < 1) {
    renderMuscleSplitInputs(0, baseValues);
    return;
  }

  const clamped = Math.min(val, 14);
  if (val > 14) input.value = String(clamped);
  renderMuscleSplitInputs(clamped, baseValues);
}

function renderSettings() {
  const input = document.getElementById('weeklyFrequencyInput');
  if (!input) return;

  const freq = getWeeklyFrequency();
  const savedMuscles = getWeeklyMuscles();
  input.value = freq !== null ? String(freq) : '';
  renderMuscleSplitInputs(freq || 0, savedMuscles);
}

function handleSaveSettings() {
  const input = document.getElementById('weeklyFrequencyInput');
  const statusEl = document.getElementById('settingsStatus');
  if (!input) return;

  const val = parseInt(input.value, 10);
  if (Number.isNaN(val) || val < 1 || val > 14) {
    alert('Inserisci un numero di allenamenti a settimana valido (da 1 a 14).');
    return;
  }

  const dayInputs = [...document.querySelectorAll('.muscle-day-input')];
  const musclesByDay = dayInputs.map((el) => el.value.trim());

  setWeeklyFrequency(val);
  setWeeklyMuscles(musclesByDay);

  if (statusEl) {
    statusEl.textContent = `Salvati ${val} ${val === 1 ? 'giorno' : 'giorni'} e relativi gruppi muscolari.`;
    setTimeout(() => {
      statusEl.textContent = '';
    }, 2500);
  }
  renderReport();
}

function getSessionsOrdered() {
  const groups = [];
  const map = new Map();
  allSets.forEach((s) => {
    const sid = s.sessionId || ('day_' + new Date(s.timestamp).toISOString().slice(0, 10));
    if (!map.has(sid)) {
      const grp = { sessionId: sid, sets: [], startTs: s.timestamp };
      map.set(sid, grp);
      groups.push(grp);
    }
    const grp = map.get(sid);
    grp.sets.push(s);
    if (s.timestamp < grp.startTs) grp.startTs = s.timestamp;
  });
  return groups.sort((a, b) => a.startTs - b.startTs);
}

function renderTrainingDayTabs() {
  const tabsEl = document.getElementById('trainingDayTabs');
  if (!tabsEl) return;

  const freq = getWeeklyFrequency();
  const muscles = getWeeklyMuscles();

  if (!freq) {
    tabsEl.innerHTML = '<div class="set-meta">Imposta il numero di allenamenti settimanali in <strong>Impostazioni</strong> per visualizzare i tab dei giorni.</div>';
    return;
  }

  tabsEl.innerHTML = Array.from({ length: freq }, (_, idx) => {
    const m = muscles[idx] || 'Gruppi non impostati';
    return `
      <button class="day-tab-btn" type="button" data-day-index="${idx}">
        <span class="day-tab-title">Giorno ${idx + 1}</span>
        <span class="day-tab-sub">${m}</span>
      </button>`;
  }).join('');

  tabsEl.querySelectorAll('.day-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.dayIndex, 10);
      openDayReport(idx);
    });
  });
}

function openDayReport(dayIndex) {
  const freq = getWeeklyFrequency() || 1;
  selectedDayIndex = Math.max(0, Math.min(dayIndex, freq - 1));
  localStorage.setItem(SELECTED_DAY_KEY, String(selectedDayIndex));
  switchView('view-day-report');
}

function renderDayReport() {
  const titleEl = document.getElementById('dayReportTitle');
  const musclesEl = document.getElementById('dayReportMuscles');
  const selectEl = document.getElementById('daySessionSelect');
  const statsEl = document.getElementById('dayReportStats');
  const blocksEl = document.getElementById('dayReportBlocks');
  if (!titleEl || !musclesEl || !selectEl || !statsEl || !blocksEl) return;

  const freq = getWeeklyFrequency() || 1;
  if (selectedDayIndex >= freq) {
    selectedDayIndex = 0;
    localStorage.setItem(SELECTED_DAY_KEY, '0');
  }

  const muscles = getWeeklyMuscles();
  titleEl.textContent = `Report · Giorno ${selectedDayIndex + 1}`;
  musclesEl.textContent = muscles[selectedDayIndex]
    ? `Gruppi muscolari: ${muscles[selectedDayIndex]}`
    : 'Gruppi muscolari non impostati';

  const allSessions = getSessionsOrdered();
  const daySessions = allSessions
    .filter((_, sIdx) => sIdx % freq === selectedDayIndex)
    .reverse();

  if (daySessions.length === 0) {
    selectEl.innerHTML = '<option value="">Nessuna sessione registrata</option>';
    statsEl.innerHTML = '';
    blocksEl.innerHTML = '<div class="set-meta">Non ci sono ancora allenamenti associati a questo giorno.</div>';
    return;
  }

  const prevVal = selectEl.value;
  const hasPrev = daySessions.some((s) => s.sessionId === prevVal);
  const chosenId = hasPrev ? prevVal : daySessions[0].sessionId;

  selectEl.innerHTML = daySessions
    .map((s) => {
      const dt = new Date(s.startTs).toLocaleString('it-IT', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      return `<option value="${s.sessionId}" ${s.sessionId === chosenId ? 'selected' : ''}>${dt} (${s.sets.length} serie)</option>`;
    })
    .join('');

  const currentSession = daySessions.find((s) => s.sessionId === selectEl.value) || daySessions[0];
  const sets = currentSession.sets;
  const working = sets.filter((s) => s.setType !== 'warmup');
  const totalVolume = working.reduce((acc, s) => acc + s.weight * s.reps, 0);
  const maxWeight = working.reduce((max, s) => (s.weight > max ? s.weight : max), 0);

  statsEl.innerHTML = `
    <div class="stat-box">
      <div class="stat-val">${sets.length}</div>
      <div class="stat-lbl">Serie totali</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${Math.round(totalVolume)} kg</div>
      <div class="stat-lbl">Volume</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${maxWeight} kg</div>
      <div class="stat-lbl">Carico max</div>
    </div>
  `;

  const groups = [];
  const map = new Map();
  sets.forEach((s) => {
    const key = s.blockId || ('legacy_' + s.exercise);
    if (!map.has(key)) {
      const grp = { key, title: s.exercise, items: [] };
      map.set(key, grp);
      groups.push(grp);
    }
    map.get(key).items.push(s);
  });

  blocksEl.innerHTML = groups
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
}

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

function getMonthKey(ts) {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatMonthLabel(monthStr) {
  const [yearStr, monthStrPart] = monthStr.split('-');
  const d = new Date(Number(yearStr), Number(monthStrPart) - 1, 1);
  return d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
}

function renderReport() {
  renderTrainingDayTabs();

  const selectEl = document.getElementById('monthSelect');
  const gridEl = document.getElementById('monthSummaryGrid');
  const detailsEl = document.getElementById('reportDetails');
  if (!selectEl || !gridEl || !detailsEl) return;

  const workingSets = allSets.filter((s) => s.setType !== 'warmup');
  const months = [...new Set(workingSets.map((s) => getMonthKey(s.timestamp)))].sort().reverse();

  if (months.length === 0) {
    selectEl.innerHTML = '<option value="">Nessun dato disponibile</option>';
    gridEl.innerHTML = '';
    detailsEl.innerHTML = '<div class="set-meta">Registra almeno una serie allenante per vedere il report mensile.</div>';
    return;
  }

  const currentSelected = selectEl.value && months.includes(selectEl.value) ? selectEl.value : months[0];
  selectEl.innerHTML = months
    .map((m) => `<option value="${m}" ${m === currentSelected ? 'selected' : ''}>${formatMonthLabel(m)}</option>`)
    .join('');

  const monthSets = workingSets.filter((s) => getMonthKey(s.timestamp) === selectEl.value);
  const totalVolume = monthSets.reduce((acc, s) => acc + s.weight * s.reps, 0);
  const totalSessions = new Set(
    monthSets.map((s) => s.sessionId || new Date(s.timestamp).toISOString().slice(0, 10))
  ).size;

  gridEl.innerHTML = `
    <div class="stat-box">
      <div class="stat-val">${monthSets.length}</div>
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

  const prevMonth = months[months.indexOf(selectEl.value) + 1];
  const prevSets = prevMonth ? workingSets.filter((s) => getMonthKey(s.timestamp) === prevMonth) : [];

  const byExercise = new Map();
  monthSets.forEach((s) => {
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
      let badge = '<span class="tag tag-eq">Primo mese</span>';
      if (prevW !== undefined) {
        const diff = topW - prevW;
        if (diff > 0) badge = `<span class="tag tag-up">+${diff.toFixed(1)} kg</span>`;
        else if (diff < 0) badge = `<span class="tag tag-down">${diff.toFixed(1)} kg</span>`;
        else badge = '<span class="tag tag-eq">= Invariato</span>';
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
  renderDayReport();
  renderSettings();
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

function switchView(targetId, persist = true) {
  const validViews = ['view-log', 'view-report', 'view-day-report', 'view-backup', 'view-settings'];
  const resolvedId = validViews.includes(targetId) ? targetId : 'view-log';
  const activeMenuTarget = resolvedId === 'view-day-report' ? 'view-report' : resolvedId;

  if (persist) {
    localStorage.setItem(ACTIVE_VIEW_KEY, resolvedId);
  }

  document.querySelectorAll('#hamburgerMenu button[data-target]').forEach((b) => {
    b.classList.toggle('active', b.dataset.target === activeMenuTarget);
  });
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === resolvedId);
  });
  setMenuOpen(false);
  refreshAllViews();
}

function restoreSavedView() {
  const savedView = localStorage.getItem(ACTIVE_VIEW_KEY) || 'view-log';
  switchView(savedView, false);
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

  document.getElementById('monthSelect')?.addEventListener('change', renderReport);
  document.getElementById('btnBackToReport')?.addEventListener('click', () => {
    switchView('view-report');
  });
  document.getElementById('daySessionSelect')?.addEventListener('change', renderDayReport);

  document.getElementById('btnExport')?.addEventListener('click', exportJSON);
  document.getElementById('btnImportTrigger')?.addEventListener('click', () => {
    document.getElementById('importFile')?.click();
  });
  document.getElementById('importFile')?.addEventListener('change', handleImportFile);

  document.getElementById('weeklyFrequencyInput')?.addEventListener('input', handleFrequencyChange);
  document.getElementById('weeklyFrequencyInput')?.addEventListener('change', handleFrequencyChange);
  document.getElementById('btnSaveSettings')?.addEventListener('click', handleSaveSettings);
}

window.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  restoreSavedView();
  openDB(() => {
    refreshAllViews();
  });
});
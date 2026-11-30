const DB_NAME = 'GymLogDB';
const DB_VERSION = 1;
const STORE_NAME = 'sets';
const ACTIVE_SESSION_KEY = 'gymlog_active_session_id';

let db = null;
let allSets = [];

// --- GESTIONE SESSIONE ATTIVA ---
function getActiveSessionId() {
  return localStorage.getItem(ACTIVE_SESSION_KEY);
}

function getOrCreateActiveSessionId() {
  let id = localStorage.getItem(ACTIVE_SESSION_KEY);
  if (!id) {
    id = 'sess_' + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    localStorage.setItem(ACTIVE_SESSION_KEY, id);
  }
  return id;
}

function clearActiveSession() {
  localStorage.removeItem(ACTIVE_SESSION_KEY);
}

// --- INIZIALIZZAZIONE INDEXEDDB ---
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
        store.createIndex('exercise', 'exercise', { unique: false });
      }
    };
    req.onsuccess = () => {
      db = req.result;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

function getAllSetsFromDB() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.timestamp - a.timestamp));
    req.onerror = () => reject(req.error);
  });
}

function addSetToDB(setObj) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.add(setObj);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

function deleteSetFromDB(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// --- UTILITÀ DATE E SETTIMANE (LUNEDÌ - DOMENICA) ---
function getMondayISO(timestamp) {
  const d = new Date(timestamp);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  monday.setHours(0, 0, 0, 0);
  return monday.toISOString().slice(0, 10);
}

function formatWeekLabel(mondayISO) {
  const start = new Date(mondayISO + 'T00:00:00');
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (d) => d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
  return `${fmt(start)} - ${fmt(end)}`;
}

function getPreviousWeekISO(mondayISO) {
  const d = new Date(mondayISO + 'T00:00:00');
  d.setDate(d.getDate() - 7);
  return d.toISOString().slice(0, 10);
}

// --- CALCOLO METRICHE PER ESERCIZIO ---
function computeExerciseStats(sets) {
  const working = sets.filter(s => s.setType !== 'warmup');
  if (working.length === 0) return null;

  let maxWeight = 0;
  let bestE1RM = 0;
  let totalVolume = 0;
  let totalReps = 0;
  let rpeSum = 0;
  let rpeCount = 0;

  working.forEach(s => {
    const w = Number(s.weight) || 0;
    const r = Number(s.reps) || 0;
    const e1rm = w > 0 ? w * (1 + r / 30) : r;
    if (w > maxWeight) maxWeight = w;
    if (e1rm > bestE1RM) bestE1RM = e1rm;
    totalVolume += (w > 0 ? w * r : r);
    totalReps += r;
    if (s.rpe !== null && s.rpe !== '' && !isNaN(Number(s.rpe))) {
      rpeSum += Number(s.rpe);
      rpeCount++;
    }
  });

  return {
    setsCount: working.length,
    maxWeight,
    bestE1RM,
    totalVolume,
    totalReps,
    avgRpe: rpeCount > 0 ? +(rpeSum / rpeCount).toFixed(1) : null
  };
}

function compareExerciseWeeks(curr, prev) {
  if (!prev) {
    return { status: 'new', label: 'Nuovo / Prima settimana', reason: 'Nessun dato nella settimana precedente' };
  }

  const e1rmDiffPct = prev.bestE1RM > 0 ? ((curr.bestE1RM - prev.bestE1RM) / prev.bestE1RM) * 100 : 0;
  const volDiffPct = prev.totalVolume > 0 ? ((curr.totalVolume - prev.totalVolume) / prev.totalVolume) * 100 : 0;
  const rpeDiff = (curr.avgRpe !== null && prev.avgRpe !== null) ? +(curr.avgRpe - prev.avgRpe).toFixed(1) : 0;

  if (e1rmDiffPct >= 1.5 || (volDiffPct >= 5 && rpeDiff <= 0.5) || (Math.abs(e1rmDiffPct) < 1.5 && Math.abs(volDiffPct) < 5 && rpeDiff <= -0.7)) {
    const reasons = [];
    if (curr.maxWeight > prev.maxWeight) reasons.push(`carico max ${prev.maxWeight}→${curr.maxWeight} kg`);
    else if (e1rmDiffPct >= 1.5) reasons.push(`1RM stimato +${e1rmDiffPct.toFixed(1)}%`);
    if (volDiffPct >= 5) reasons.push(`volume +${volDiffPct.toFixed(0)}%`);
    if (rpeDiff <= -0.5) reasons.push(`RPE medio ${prev.avgRpe}→${curr.avgRpe}`);
    return { status: 'up', label: 'Migliorato', reason: reasons.join(', ') || 'Progressione positiva' };
  }

  if (e1rmDiffPct <= -2 || (volDiffPct <= -7 && rpeDiff >= -0.3) || (Math.abs(e1rmDiffPct) < 2 && rpeDiff >= 1.0)) {
    const reasons = [];
    if (curr.maxWeight < prev.maxWeight) reasons.push(`carico max ${prev.maxWeight}→${curr.maxWeight} kg`);
    else if (e1rmDiffPct <= -2) reasons.push(`1RM stimato ${e1rmDiffPct.toFixed(1)}%`);
    if (volDiffPct <= -7) reasons.push(`volume ${volDiffPct.toFixed(0)}%`);
    if (rpeDiff >= 0.7) reasons.push(`fatica più alta (RPE ${prev.avgRpe}→${curr.avgRpe})`);
    return { status: 'down', label: 'Peggiorato', reason: reasons.join(', ') || 'Calo prestazione/fatica alta' };
  }

  return { status: 'eq', label: 'Stabile', reason: `Volume ${volDiffPct >= 0 ? '+' : ''}${volDiffPct.toFixed(0)}%, prestazione in linea` };
}

// --- RENDER INTERFACCIA ---
function renderExerciseAutocomplete() {
  const uniqueNames = [...new Set(allSets.map(s => s.exercise.trim()))].sort();
  const dl = document.getElementById('exerciseList');
  dl.innerHTML = uniqueNames.map(name => `<option value="${escapeHtml(name)}"></option>`).join('');
}

function renderCurrentSessionSets() {
  const activeId = getActiveSessionId();
  const sessionSets = activeId
    ? allSets.filter(s => s.sessionId === activeId).reverse()
    : [];

  const container = document.getElementById('currentSessionSetsList');
  const infoLabel = document.getElementById('sessionInfoLabel');
  const closeBtn = document.getElementById('btnCloseSession');

  if (sessionSets.length === 0) {
    infoLabel.textContent = 'Inizia aggiungendo la prima serie';
    closeBtn.style.display = 'none';
    container.innerHTML = '<p class="hint" style="margin-top:8px;">Nessuna serie nella sessione corrente.</p>';
    return;
  }

  const startDate = new Date(sessionSets[0].timestamp);
  const dateStr = startDate.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
  const timeStr = startDate.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  infoLabel.textContent = `Avviata il ${dateStr} alle ${timeStr} • ${sessionSets.length} serie`;
  closeBtn.style.display = 'inline-block';

  const counts = {};
  container.innerHTML = sessionSets.map(s => {
    const key = s.exercise.toLowerCase();
    counts[key] = (counts[key] || 0) + 1;
    const warmupTag = s.setType === 'warmup' ? '<span class="tag tag-warmup">Risc.</span>' : '';
    const rpeText = s.rpe ? ` • RPE ${s.rpe}` : '';
    const noteText = s.notes ? ` • "${escapeHtml(s.notes)}"` : '';
    return `
      <div class="set-item">
        <div>
          <div class="set-title">#${counts[key]} ${escapeHtml(s.exercise)} ${warmupTag}</div>
          <div class="set-meta">${s.weight} kg × ${s.reps} reps${rpeText}${noteText}</div>
        </div>
        <button class="btn-del" onclick="handleDeleteSet('${s.id}')" title="Elimina">✕</button>
      </div>
    `;
  }).join('');
}

function populateWeekSelector() {
  const weeksSet = new Set([getMondayISO(Date.now())]);
  allSets.forEach(s => weeksSet.add(getMondayISO(s.timestamp)));
  const weeks = [...weeksSet].sort((a, b) => b.localeCompare(a));

  const sel = document.getElementById('weekSelect');
  const currentVal = sel.value;
  sel.innerHTML = weeks.map(w => `<option value="${w}">${formatWeekLabel(w)}</option>`).join('');
  if (weeks.includes(currentVal)) sel.value = currentVal;
}

function renderWeeklyReport() {
  const selectedWeek = document.getElementById('weekSelect').value || getMondayISO(Date.now());
  const prevWeek = getPreviousWeekISO(selectedWeek);

  const currSets = allSets.filter(s => getMondayISO(s.timestamp) === selectedWeek);
  const prevSets = allSets.filter(s => getMondayISO(s.timestamp) === prevWeek);

  const workingCurr = currSets.filter(s => s.setType !== 'warmup');
  // Conta le sessioni distinte (usando sessionId, oppure la data per eventuali vecchie serie)
  const sessionsCount = new Set(
    currSets.map(s => s.sessionId || new Date(s.timestamp).toDateString())
  ).size;
  const totalVol = workingCurr.reduce((acc, s) => acc + (Number(s.weight) * Number(s.reps)), 0);

  document.getElementById('weekSummaryGrid').innerHTML = `
    <div class="stat-box">
      <div class="stat-val">${sessionsCount}</div>
      <div class="stat-lbl">Sessioni</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${workingCurr.length}</div>
      <div class="stat-lbl">Serie allenanti</div>
    </div>
    <div class="stat-box">
      <div class="stat-val">${Math.round(totalVol)} kg</div>
      <div class="stat-lbl">Volume totale</div>
    </div>
  `;

  const exMap = {};
  currSets.forEach(s => {
    const key = s.exercise.trim().toLowerCase();
    if (!exMap[key]) exMap[key] = { name: s.exercise.trim(), curr: [], prev: [] };
    exMap[key].curr.push(s);
  });
  prevSets.forEach(s => {
    const key = s.exercise.trim().toLowerCase();
    if (exMap[key]) exMap[key].prev.push(s);
  });

  const reportContainer = document.getElementById('reportDetails');
  const entries = Object.values(exMap);

  if (entries.length === 0) {
    reportContainer.innerHTML = '<p class="hint">Nessun dato registrato in questa settimana.</p>';
    return;
  }

  reportContainer.innerHTML = entries.map(item => {
    const cStats = computeExerciseStats(item.curr);
    if (!cStats) return '';
    const pStats = computeExerciseStats(item.prev);
    const cmp = compareExerciseWeeks(cStats, pStats);

    let tagClass = 'tag-eq';
    if (cmp.status === 'up') tagClass = 'tag-up';
    if (cmp.status === 'down') tagClass = 'tag-down';

    const rpeStr = cStats.avgRpe !== null ? ` • RPE medio ${cStats.avgRpe}` : '';
    return `
      <div class="set-item" style="display:block;">
        <div class="set-title">
          ${escapeHtml(item.name)}
          <span class="tag ${tagClass}">${cmp.label}</span>
        </div>
        <div class="set-meta">
          Max: ${cStats.maxWeight} kg • Volume: ${Math.round(cStats.totalVolume)} kg (${cStats.setsCount} serie)${rpeStr}
        </div>
        <div class="set-meta" style="color:#cbd5e1; margin-top:4px;">${cmp.reason}</div>
      </div>
    `;
  }).join('');
}

function renderAllHistory() {
  const container = document.getElementById('allHistoryList');
  if (allSets.length === 0) {
    container.innerHTML = '<p class="hint">Storico vuoto.</p>';
    return;
  }
  container.innerHTML = allSets.slice(0, 50).map(s => {
    const d = new Date(s.timestamp).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
    return `
      <div class="set-item">
        <div>
          <div class="set-title">${d} — ${escapeHtml(s.exercise)}</div>
          <div class="set-meta">${s.weight} kg × ${s.reps} reps ${s.rpe ? `(RPE ${s.rpe})` : ''}</div>
        </div>
        <button class="btn-del" onclick="handleDeleteSet('${s.id}')">✕</button>
      </div>
    `;
  }).join('');
}

function refreshUI() {
  renderExerciseAutocomplete();
  renderCurrentSessionSets();
  populateWeekSelector();
  renderWeeklyReport();
  renderAllHistory();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

// --- EVENTI UI ---
async function handleAddSet() {
  const exercise = document.getElementById('exercise').value.trim();
  const weight = parseFloat(document.getElementById('weight').value);
  const reps = parseInt(document.getElementById('reps').value, 10);
  const rpeVal = document.getElementById('rpe').value;
  const setType = document.getElementById('setType').value;
  const notes = document.getElementById('notes').value.trim();

  if (!exercise || isNaN(weight) || isNaN(reps) || reps <= 0) {
    alert('Inserisci almeno esercizio, carico (anche 0) e ripetizioni.');
    return;
  }

  const sessionId = getOrCreateActiveSessionId();

  const newSet = {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
    sessionId,
    timestamp: Date.now(),
    exercise,
    weight,
    reps,
    rpe: rpeVal !== '' ? parseFloat(rpeVal) : null,
    setType,
    notes
  };

  await addSetToDB(newSet);
  allSets = await getAllSetsFromDB();

  document.getElementById('notes').value = '';
  refreshUI();
}

function handleCloseSession() {
  if (!confirm('Vuoi chiudere la sessione attuale? Le serie restano salvate nello storico e nel report.')) {
    return;
  }
  clearActiveSession();
  document.getElementById('exercise').value = '';
  document.getElementById('weight').value = '';
  document.getElementById('reps').value = '';
  document.getElementById('rpe').value = '';
  document.getElementById('notes').value = '';
  refreshUI();
}

window.handleDeleteSet = async function(id) {
  if (!confirm('Eliminare questa serie?')) return;
  await deleteSetFromDB(id);
  allSets = await getAllSetsFromDB();
  refreshUI();
};

// Navigazione tab
document.querySelectorAll('nav button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.target).classList.add('active');
    if (btn.dataset.target === 'view-report') renderWeeklyReport();
  });
});

document.getElementById('btnAddSet').addEventListener('click', handleAddSet);
document.getElementById('btnCloseSession').addEventListener('click', handleCloseSession);
document.getElementById('weekSelect').addEventListener('change', renderWeeklyReport);

// Export / Import JSON
document.getElementById('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(allSets, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gymlog-backup-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

document.getElementById('btnImportTrigger').addEventListener('click', () => {
  document.getElementById('importFile').click();
});

document.getElementById('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const imported = JSON.parse(text);
    if (!Array.isArray(imported)) throw new Error('Formato non valido');
    for (const item of imported) {
      if (item.id && item.exercise && item.timestamp) {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(item);
      }
    }
    allSets = await getAllSetsFromDB();
    refreshUI();
    alert(`Importate ${imported.length} serie!`);
  } catch (err) {
    alert('Errore durante l’importazione del file JSON.');
  }
});

// Stato rete e registrazione Service Worker
function updateNetworkBadge() {
  const el = document.getElementById('netStatus');
  if (navigator.onLine) {
    el.textContent = 'Online (Cache OK)';
    el.style.color = '#22c55e';
  } else {
    el.textContent = 'Offline (Locale)';
    el.style.color = '#eab308';
  }
}
window.addEventListener('online', updateNetworkBadge);
window.addEventListener('offline', updateNetworkBadge);

(async function init() {
  await openDB();
  allSets = await getAllSetsFromDB();
  refreshUI();
  updateNetworkBadge();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(console.error);
  }
})();

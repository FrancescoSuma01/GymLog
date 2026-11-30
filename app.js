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

  // Se non c'è un blocco aperto, ne crea uno automaticamente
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

  // Raggruppa in ordine di apparizione per blockId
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
        .map(
          (s, sIdx) => `
          <div class="set-item">
            <div>
              <div class="set-title">Serie ${sIdx + 1}: ${s.weight} kg × ${s.reps}${s.rpe ? ` · RPE ${s.rpe}` : ''}</div>
              <div class="set-meta">${s.notes || ''}</div>
            </div>
            <button class="btn-del" onclick="deleteSet('${s.id}')" aria-label="Elimina">✕</button>
          </div>`
        )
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

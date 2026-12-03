(function (global) {
/** 選手カードの同乗入力を開いている ID（再描画でも維持） */
const openChildCompanionEditors = new Set();

const CHILD_SORT_KEY = 'cp_child_sort';
const CHILD_SORT_MODES = new Set(['default', 'kana', 'grade', 'position']);
const POS_ORDER = {
  '投手': 1, 'ピッチャー': 1,
  '捕手': 2, 'キャッチャー': 2,
  '内野': 3, '内野手': 3,
  '外野': 4, '外野手': 4,
  '未定': 9, '': 9
};

/** 選手一覧の表示ソート（配列本体は破壊しない） */
let childSortMode = 'default';

function readChildSortMode() {
  try {
    const raw = sessionStorage.getItem(CHILD_SORT_KEY);
    if (CHILD_SORT_MODES.has(raw)) return raw;
  } catch (e) { /* ignore */ }
  return 'default';
}

function writeChildSortMode(mode) {
  const next = CHILD_SORT_MODES.has(mode) ? mode : 'default';
  childSortMode = next;
  try {
    sessionStorage.setItem(CHILD_SORT_KEY, next);
  } catch (e) { /* ignore */ }
  const select = document.getElementById('childSortModeSelect');
  if (select && select.value !== next) select.value = next;
}

function positionSortScore(pos) {
  const raw = typeof pos === 'string' ? pos.trim() : '';
  if (Object.prototype.hasOwnProperty.call(POS_ORDER, raw)) return POS_ORDER[raw];
  const keys = Object.keys(POS_ORDER).filter((k) => k);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (raw.includes(key) || key.includes(raw)) return POS_ORDER[key];
  }
  return 9;
}

function compareChildrenForSort(a, b, mode) {
  if (mode === 'kana') {
    return a.name.localeCompare(b.name, 'ja');
  }
  if (mode === 'grade') {
    const ga = parseInt(a.grade, 10) || 0;
    const gb = parseInt(b.grade, 10) || 0;
    if (gb !== ga) return gb - ga;
    return a.name.localeCompare(b.name, 'ja');
  }
  if (mode === 'position') {
    const pa = positionSortScore(a.pos);
    const pb = positionSortScore(b.pos);
    if (pa !== pb) return pa - pb;
    const ga = parseInt(a.grade, 10) || 0;
    const gb = parseInt(b.grade, 10) || 0;
    if (gb !== ga) return gb - ga;
    return a.name.localeCompare(b.name, 'ja');
  }
  // default: 登録順（id 昇順、同値なら配列安定のため 0）
  const ia = Number(a.id) || 0;
  const ib = Number(b.id) || 0;
  if (ia !== ib) return ia - ib;
  return 0;
}

function getSortedChildrenForRender() {
  const mode = CHILD_SORT_MODES.has(childSortMode) ? childSortMode : 'default';
  return [...children].sort((a, b) => compareChildrenForSort(a, b, mode));
}

function setChildSortMode(mode) {
  writeChildSortMode(mode);
  renderChildren();
}

const CAR_SORT_KEY = 'cp_car_sort';
const CAR_SORT_MODES = new Set(['default', 'kana']);

/** 車両一覧の表示ソート。default は配列順、kana だけコピーを並べる */
let carSortMode = 'default';

function readCarSortMode() {
  try {
    const raw = sessionStorage.getItem(CAR_SORT_KEY);
    if (CAR_SORT_MODES.has(raw)) return raw;
  } catch (e) { /* ignore */ }
  return 'default';
}

function writeCarSortMode(mode) {
  const next = CAR_SORT_MODES.has(mode) ? mode : 'default';
  carSortMode = next;
  try {
    sessionStorage.setItem(CAR_SORT_KEY, next);
  } catch (e) { /* ignore */ }
  updateCarSortToggleButton();
}

function updateCarSortToggleButton() {
  const btn = document.getElementById('carSortToggleBtn');
  if (!btn) return;
  if (carSortMode === 'kana') {
    btn.textContent = '📋 登録順';
    btn.title = '登録順に切り替える';
    btn.setAttribute('aria-pressed', 'true');
  } else {
    btn.textContent = '🔤 50音順';
    btn.title = 'あいうえお順に切り替える';
    btn.setAttribute('aria-pressed', 'false');
  }
}

function getSortedCarsForRender() {
  const mode = CAR_SORT_MODES.has(carSortMode) ? carSortMode : 'default';
  const list = [...cars];
  if (mode === 'kana') {
    list.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  }
  return list;
}

function commitCarOrder(nextCars) {
  cars.splice(0, cars.length, ...nextCars);
  writeCarSortMode('default');
  saveData();
  renderCars();
}

function moveCar(id, direction) {
  if (direction !== 'up' && direction !== 'down') return;
  const index = cars.findIndex((c) => String(c.id) === String(id));
  if (index < 0) return;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= cars.length) return;
  const next = cars.slice();
  const current = next[index];
  next[index] = next[target];
  next[target] = current;
  commitCarOrder(next);
}

function reorderCar(fromId, toId) {
  const fromKey = String(fromId);
  const toKey = String(toId);
  if (!fromKey || !toKey || fromKey === toKey) return;
  const ids = cars.map((c) => String(c.id));
  const from = ids.indexOf(fromKey);
  const to = ids.indexOf(toKey);
  if (from < 0 || to < 0) return;
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  const byId = new Map(cars.map((c) => [String(c.id), c]));
  commitCarOrder(ids.map((carId) => byId.get(carId)).filter(Boolean));
}

let carDragSourceId = null;
let carTouchDrag = null;
let carReorderLockedUntil = 0;

function clearCarDragVisuals() {
  document.querySelectorAll('#carList .car-card.is-dragging, #carList .car-card.is-drag-over').forEach((el) => {
    el.classList.remove('is-dragging', 'is-drag-over');
  });
}

function carCardFromPoint(x, y) {
  const el = document.elementFromPoint(x, y);
  if (!el || typeof el.closest !== 'function') return null;
  const card = el.closest('.car-card');
  if (!card || !card.closest('#carList')) return null;
  return card;
}

function markCarDropTarget(card, sourceId) {
  document.querySelectorAll('#carList .car-card.is-drag-over').forEach((el) => {
    if (el !== card) el.classList.remove('is-drag-over');
  });
  if (card && card.dataset.carId !== String(sourceId)) card.classList.add('is-drag-over');
}

function eventElement(target) {
  if (!target) return null;
  if (target.nodeType === 1) return target;
  return target.parentElement || null;
}

function onCarDragStart(event) {
  const source = eventElement(event.target);
  const handle = source && source.closest('.car-drag-handle');
  if (!handle) return;
  carDragSourceId = String(handle.dataset.id || '');
  if (!carDragSourceId) return;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    try { event.dataTransfer.setData('text/plain', carDragSourceId); } catch (e) { /* ignore */ }
  }
  const card = handle.closest('.car-card');
  if (card) card.classList.add('is-dragging');
}

function onCarDragOver(event) {
  if (!carDragSourceId) return;
  const source = eventElement(event.target);
  const card = source && source.closest('#carList .car-card');
  if (!card) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  markCarDropTarget(card, carDragSourceId);
}

function onCarDrop(event) {
  const source = eventElement(event.target);
  const card = source && source.closest('#carList .car-card');
  const fromId = carDragSourceId;
  if (!card || !fromId) return;
  if (Date.now() < carReorderLockedUntil) return;
  event.preventDefault();
  carDragSourceId = null;
  clearCarDragVisuals();
  reorderCar(fromId, card.dataset.carId);
}

function onCarDragEnd() {
  carDragSourceId = null;
  clearCarDragVisuals();
}

function onCarTouchStart(event) {
  if (carTouchDrag) return;
  const source = eventElement(event.target);
  const handle = source && source.closest('.car-drag-handle');
  if (!handle || !event.touches || event.touches.length !== 1) return;
  const touch = event.touches[0];
  carTouchDrag = {
    id: String(handle.dataset.id || ''),
    x: touch.clientX,
    y: touch.clientY,
    moved: false
  };
  const card = handle.closest('.car-card');
  if (card) card.classList.add('is-dragging');
  document.addEventListener('touchmove', onCarTouchMove, { passive: false });
  document.addEventListener('touchend', onCarTouchEnd);
  document.addEventListener('touchcancel', onCarTouchCancel);
}

function onCarTouchMove(event) {
  if (!carTouchDrag || !event.touches || event.touches.length !== 1) return;
  const touch = event.touches[0];
  const dx = Math.abs(touch.clientX - carTouchDrag.x);
  const dy = Math.abs(touch.clientY - carTouchDrag.y);
  if (!carTouchDrag.moved && dx < 8 && dy < 8) return;
  carTouchDrag.moved = true;
  event.preventDefault();
  const card = carCardFromPoint(touch.clientX, touch.clientY);
  carTouchDrag.overId = card ? card.dataset.carId : null;
  markCarDropTarget(card, carTouchDrag.id);
}

function finishCarTouch(commit) {
  document.removeEventListener('touchmove', onCarTouchMove);
  document.removeEventListener('touchend', onCarTouchEnd);
  document.removeEventListener('touchcancel', onCarTouchCancel);
  const drag = carTouchDrag;
  carTouchDrag = null;
  clearCarDragVisuals();
  if (!commit || !drag || !drag.moved || !drag.overId || drag.overId === drag.id) return;
  carReorderLockedUntil = Date.now() + 400;
  reorderCar(drag.id, drag.overId);
}

function onCarTouchEnd() {
  finishCarTouch(true);
}

function onCarTouchCancel() {
  finishCarTouch(false);
}

function bindCarReorderGestures() {
  if (bindCarReorderGestures.bound || typeof document === 'undefined') return;
  bindCarReorderGestures.bound = true;
  document.addEventListener('dragstart', onCarDragStart);
  document.addEventListener('dragover', onCarDragOver);
  document.addEventListener('drop', onCarDrop);
  document.addEventListener('dragend', onCarDragEnd);
  document.addEventListener('touchstart', onCarTouchStart, { passive: true });
}

function setCarSortMode(mode) {
  writeCarSortMode(mode);
  renderCars();
}

function toggleCarSortMode() {
  setCarSortMode(carSortMode === 'kana' ? 'default' : 'kana');
}

function readSectionOpenState(key, fallback) {
  try {
    const raw = sessionStorage.getItem(`cp_section_${key}`);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch (e) { /* ignore */ }
  return fallback;
}

function writeSectionOpenState(key, isOpen) {
  try {
    sessionStorage.setItem(`cp_section_${key}`, isOpen ? '1' : '0');
  } catch (e) { /* ignore */ }
}

function applySectionOpenState() {
  ['cars', 'children'].forEach((key) => {
    const panel = document.getElementById(key === 'cars' ? 'carsPanel' : 'childrenPanel');
    if (!panel) return;
    const isOpen = readSectionOpenState(key, true);
    panel.classList.toggle('is-open', isOpen);
    const toggle = panel.querySelector('.panel-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });
}

function toggleSection(sectionKey) {
  // ワイド画面では常時展開のためトグル無効
  if (window.matchMedia && window.matchMedia('(min-width: 768px)').matches) return;

  const panel = document.getElementById(sectionKey === 'cars' ? 'carsPanel' : 'childrenPanel');
  if (!panel) return;
  // 開閉は .is-open / aria-expanded / sessionStorage のみ。要約バッジのテキストは触らない
  // （sessionStorage の "0"/"1" を textContent へ流し込まない）
  const nextOpen = !panel.classList.contains('is-open');
  panel.classList.toggle('is-open', nextOpen);
  writeSectionOpenState(sectionKey, nextOpen);
  const toggle = panel.querySelector('.panel-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
}

/** 設定・バックアップ（全画面幅で開閉可能・初期閉じ） */
function toggleSettingsPanel() {
  const panel = document.getElementById('settingsPanel');
  if (!panel) return;
  const nextOpen = !panel.classList.contains('is-open');
  panel.classList.toggle('is-open', nextOpen);
  writeSectionOpenState('settings', nextOpen);
  const toggle = panel.querySelector('.panel-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
}

function applySettingsPanelState() {
  const panel = document.getElementById('settingsPanel');
  if (!panel) return;
  const isOpen = readSectionOpenState('settings', false);
  panel.classList.toggle('is-open', isOpen);
  const toggle = panel.querySelector('.panel-toggle');
  if (toggle) toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function openChildCompanionEditor(childId) {
  const id = Number(childId);
  if (!id) return;
  openChildCompanionEditors.add(id);
  renderChildren();
  const input = document.getElementById(`childCompanionInput-${id}`);
  if (input) {
    input.focus();
    if (typeof input.scrollIntoView === 'function') {
      input.scrollIntoView({ block: 'nearest' });
    }
  }
}

function updatePanelSummaries(activeCarsList, activeSeats, seatDemand, activeKids) {
  const carsSummary = document.getElementById('carsSummary');
  const childrenSummary = document.getElementById('childrenSummary');
  const carCount = Array.isArray(activeCarsList) ? activeCarsList.length : 0;
  const seatCount = Number(activeSeats) || 0;
  const kidCount = Number(activeKids) || 0;
  const remaining = seatCount - (Number(seatDemand) || 0);

  if (carsSummary) {
    // 常に文言付きテンプレート（単独の "0" を出さない）
    if (remaining < 0) {
      carsSummary.textContent = `出勤 ${carCount}台 / ${seatCount}席（${Math.abs(remaining)}席不足）`;
    } else {
      carsSummary.textContent = `出勤 ${carCount}台 / ${seatCount}席`;
    }
    carsSummary.hidden = false;
  }
  if (childrenSummary) {
    childrenSummary.textContent = `参加 ${kidCount}名`;
    childrenSummary.hidden = false;
  }
}

function updateStatusBar() {
  const activeKids = children.filter(isParticipating).length;
  const onSiteKids = children.filter(isOnSite).length;
  const activeCarsList = cars.filter(isPoolCar);
  let overflowSeats = 0;
  cars.filter(isDirectCar).forEach((car) => {
    const family = children.filter((kid) => isRiding(kid) && kid.parentCar === car.name);
    let used = carCompanionSeats(car);
    family.forEach((kid) => {
      const cost = seatCost(kid);
      const cap = parseInt(car.capacity, 10) || 0;
      if (used + cost <= cap) used += cost;
      else overflowSeats += cost;
    });
  });
  const kidSeats = children.reduce((sum, c) => sum + (needsPoolSeat(c) ? seatCost(c) : 0), 0) + overflowSeats;
  const companionDemand = activeCarsList.reduce((sum, c) => sum + carCompanionSeats(c), 0);
  const seatDemand = kidSeats + companionDemand;
  const activeSeats = activeCarsList.reduce((sum, c) => sum + (parseInt(c.capacity, 10) || 0), 0);
  const diff = activeSeats - seatDemand;

  const countKidsEl = document.getElementById('countKids');
  const countOnSiteEl = document.getElementById('countOnSite');
  const countSeatsEl = document.getElementById('countSeats');
  const bar = document.getElementById('statusBar');
  const diffEl = document.getElementById('statusDiff');
  const labelEl = document.getElementById('statusDiffLabel');

  updatePanelSummaries(activeCarsList, activeSeats, seatDemand, activeKids);

  if (!countKidsEl || !countSeatsEl || !bar || !diffEl || !labelEl) return;

  countKidsEl.innerText = `${activeKids}人`;
  if (countOnSiteEl) countOnSiteEl.innerText = `${onSiteKids}人`;
  countSeatsEl.innerText = `${activeSeats}席`;

  if (diff < 0) {
    bar.classList.add('alert');
    labelEl.innerText = "不足！";
    diffEl.innerText = `${Math.abs(diff)}席 不足`;
  } else {
    bar.classList.remove('alert');
    labelEl.innerText = "状況";
    diffEl.innerText = `+${diff}席 OK`;
  }
}

function buildFixedCarOptionsHtml(selected, child) {
  let html = `<option value="">${autoFixedLabel(child || {})}</option>`;
  const activeCars = cars.filter(isPoolCar);
  activeCars.forEach(c => {
    html += `<option value="${c.name}" ${selected === c.name ? 'selected' : ''}>${c.name}</option>`;
  });
  if (selected && !activeCars.some(c => c.name === selected)) {
    const name = escapeRoleText(selected);
    html += `<option value="${name}" selected>${name}</option>`;
  }
  return html;
}

function updateCarSelectOptions() {
  const addSelect = document.getElementById('newChildParentCar');
  const editSelect = document.getElementById('editChildParentCar');
  const editFixedSelect = document.getElementById('editChildFixedCar');
  if (!addSelect) return;

  let currentAddVal = addSelect.value;
  addSelect.innerHTML = '<option value="">親の車: なし</option>';
  cars.forEach(c => {
    addSelect.innerHTML += `<option value="${c.name}">${c.name}</option>`;
  });
  addSelect.value = currentAddVal;

  if (editSelect) {
    let currentEditVal = editSelect.value;
    editSelect.innerHTML = '<option value="">親の車: なし</option>';
    cars.forEach(c => {
      editSelect.innerHTML += `<option value="${c.name}">${c.name}</option>`;
    });
    editSelect.value = currentEditVal;
  }

  if (editFixedSelect) {
    const id = parseInt(document.getElementById('editChildId').value, 10);
    const kid = children.find(x => x.id === id);
    const selected = editFixedSelect.value || (kid ? kid.fixedCar : '') || '';
    editFixedSelect.innerHTML = buildFixedCarOptionsHtml(selected, kid);
  }
}

function buildCapacityBadgeHtml(summary) {
  if (summary.isOver) {
    return `<span class="seat-badge seat-badge-over">定員${summary.capacity}・超過${Math.abs(summary.remaining)}</span>`;
  }
  if (summary.isFull) {
    return `<span class="seat-badge seat-badge-full">定員${summary.capacity}・満席</span>`;
  }
  return `<span class="seat-badge seat-badge-ok">定員${summary.capacity}・残${summary.remaining}</span>`;
}

function escapeRoleText(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 配車見出しの括弧。運転者を先頭にし、車両の同乗者と乗車選手の同乗者を続ける。
 * 例: （父、母、はると弟）。同乗者がなければ空文字。
 */
function formatCarCompanionHeader(car, riders) {
  if (!car) return '';
  const role = typeof car.driverRole === 'string' ? car.driverRole.trim() : '';
  const carComps = (typeof companionsOf === 'function' ? companionsOf(car) : (car.companions || []))
    .map((item) => (item && item.label ? String(item.label).trim() : (typeof item === 'string' ? item.trim() : '')))
    .filter((label) => label && label !== role);
  const childComps = [];
  (riders || []).forEach((kid) => {
    if (!kid) return;
    const comps = typeof childCompanionsOf === 'function'
      ? childCompanionsOf(kid)
      : (Array.isArray(kid.companions) ? kid.companions : []);
    comps.forEach((cmp) => {
      const label = cmp && cmp.label ? String(cmp.label).trim() : (typeof cmp === 'string' ? cmp.trim() : '');
      if (!label) return;
      childComps.push(`${String(kid.name || '').trim()}${label}`);
    });
  });
  const allParts = role ? [role, ...carComps, ...childComps] : [...carComps, ...childComps];
  if (!allParts.length) return '';
  return `（${allParts.join('、')}）`;
}

function buildDriverSelectHtml(car) {
  const roles = getDriverRoles();
  const current = car && typeof car.driverRole === 'string' ? car.driverRole.trim() : '';
  const options = roles.slice();
  if (current && options.indexOf(current) === -1) options.unshift(current);
  if (!options.length) options.push(current || '父');
  const selected = options.indexOf(current) !== -1 ? current : options[0];
  const html = options.map((role) => {
    const safe = escapeRoleText(role);
    return `<option value="${safe}" ${selected === role ? 'selected' : ''}>${safe}</option>`;
  }).join('');
  return `<label class="driver-select-label"><span>運転:</span><select class="car-driver-select" data-action="set-car-driver" data-id="${car.id}" data-car-id="${car.id}" aria-label="本日の運転者">${html}</select></label>`;
}

function setCarDriverRole(id, role) {
  const car = cars.find((item) => String(item.id) === String(id));
  if (!car) return;
  const next = typeof role === 'string' ? role.trim().slice(0, 20) : '';
  if (!next || car.driverRole === next) return;
  car.driverRole = next;
  saveData();
}

function buildQuickRoleButtonsHtml(labels, action, ownerId, disabled) {
  return labels.map((label) => {
    const safe = escapeRoleText(label);
    return `<button type="button" class="companion-quick" data-action="${action}" data-id="${ownerId}" data-label="${safe}" ${disabled ? 'disabled' : ''}>${safe}</button>`;
  }).join('');
}

function renderRoleTagList(elementId, labels, action) {
  const el = document.getElementById(elementId);
  if (!el) return;
  if (!labels.length) {
    el.innerHTML = '<span class="role-tag-empty">ラベルがありません</span>';
    return;
  }
  el.innerHTML = labels.map((label) => {
    const safe = escapeRoleText(label);
    return `<span class="role-tag">${safe}<button type="button" class="role-tag-delete" data-action="${action}" data-label="${safe}" aria-label="${safe}を削除">×</button></span>`;
  }).join('');
}

function renderRoleMaster() {
  renderRoleTagList('driverRoleTags', getDriverRoles(), 'remove-driver-role');
  renderRoleTagList('companionRoleTags', getCompanionRoles(), 'remove-companion-role');
  renderPositionRoleTags();
  populatePositionSelects();
}

function renderPositionRoleTags() {
  const el = document.getElementById('positionRoleTags');
  if (!el || typeof getPositionRoles !== 'function') return;
  const labels = getPositionRoles();
  if (!labels.length) {
    el.innerHTML = '<span class="role-tag-empty">ラベルがありません</span>';
    return;
  }
  el.innerHTML = labels.map((label, index) => {
    const safe = escapeRoleText(label);
    return `<span class="role-tag">${safe}<button type="button" class="role-tag-delete" data-action="remove-position-role" data-index="${index}" aria-label="${safe}を削除">×</button></span>`;
  }).join('');
}

function populatePositionSelects(extraValue) {
  const roles = typeof getPositionRoles === 'function' ? getPositionRoles() : [];
  ['newChildPos', 'editChildPos'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const keep = id === 'editChildPos' && extraValue != null ? String(extraValue) : el.value;
    const labels = roles.slice();
    if (keep && labels.indexOf(keep) === -1) labels.push(keep);
    const options = ['<option value="">（なし）</option>'];
    labels.forEach((label) => {
      const safe = escapeRoleText(label);
      options.push('<option value="' + safe + '">' + safe + '</option>');
    });
    el.innerHTML = options.join('');
    el.value = labels.indexOf(keep) !== -1 ? keep : '';
  });
}

function toggleRoleMaster() {
  const box = document.getElementById('roleMasterContainer');
  const btn = document.getElementById('btnToggleRoleMaster');
  if (!box || !btn) return;
  const willOpen = box.hidden;
  box.hidden = !willOpen;
  btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  btn.textContent = willOpen
    ? '🏷️ 運転者・同乗者ラベルを編集 ▲'
    : '🏷️ 運転者・同乗者ラベルを編集 ▼';
}

function addRoleLabel(inputId, getter, saver, emptyMessage) {
  const input = document.getElementById(inputId);
  const name = input ? input.value.trim() : '';
  if (!name) {
    alert(emptyMessage);
    return;
  }
  const list = getter();
  if (list.indexOf(name) !== -1) {
    alert('すでに登録されています。');
    return;
  }
  list.push(name);
  saver(list);
  if (input) input.value = '';
  renderCars();
  renderChildren();
}

function addDriverRoleFromInput() {
  addRoleLabel('driverRoleInput', getDriverRoles, saveDriverRoles, '運転者ラベルを入力してください。');
}

function addCompanionRoleFromInput() {
  addRoleLabel('companionRoleInput', getCompanionRoles, saveCompanionRoles, '同乗者ラベルを入力してください。');
}

function removeRoleLabel(label, getter, saver) {
  const name = typeof label === 'string' ? label.trim() : '';
  if (!name) return;
  saver(getter().filter((item) => item !== name));
  renderCars();
  renderChildren();
}

function removeDriverRole(label) {
  removeRoleLabel(label, getDriverRoles, saveDriverRoles);
}

function removeCompanionRole(label) {
  removeRoleLabel(label, getCompanionRoles, saveCompanionRoles);
}

function resetRoleLabelsToDefault() {
  resetRoleLabels();
  const driverInput = document.getElementById('driverRoleInput');
  const companionInput = document.getElementById('companionRoleInput');
  if (driverInput) driverInput.value = '';
  if (companionInput) companionInput.value = '';
  renderCars();
  renderChildren();
}

function buildCompanionChipsHtml(car) {
  const list = companionsOf(car);
  if (list.length === 0) return '';
  return list.map(c => `
    <span class="companion-chip">
      ${c.label}
      <button type="button" class="companion-remove" data-action="remove-companion" data-car-id="${car.id}" data-companion-id="${c.id}" title="削除">✕</button>
    </span>
  `).join('');
}

function buildQuickCompanionButtonsHtml(car, disabled) {
  return buildQuickRoleButtonsHtml(getCompanionRoles(), 'add-companion', car.id, disabled);
}

function buildChildQuickCompanionButtonsHtml(child, disabled) {
  return buildQuickRoleButtonsHtml(getCompanionRoles(), 'add-child-companion', child.id, disabled);
}

function syncDispatchPeriodSelect() {
  const el = document.getElementById('dispatchPeriodSelect');
  if (!el) return;
  el.value = String(getDispatchPeriod());
}

function syncPlanDayBar() {
  if (typeof getPlanSlotView !== 'function') return;
  const view = getPlanSlotView();
  const input = document.getElementById('planDateInput');
  if (input && document.activeElement !== input) input.value = view.date || '';
  const label = document.getElementById('planDateLabel');
  if (label) label.textContent = view.longLabel || '日付を選択';
  const title = document.getElementById('carsPanelTitle');
  if (title) title.textContent = view.panelTitle;
  const heading = document.getElementById('resultHeading');
  if (heading) heading.textContent = view.resultHeading;
}

function renderCars() {
  const list = document.getElementById('carList');
  if (!list) return;
  syncDispatchPeriodSelect();
  syncPlanDayBar();
  renderRoleMaster();
  list.innerHTML = '';
  updateCarSortToggleButton();
  getSortedCarsForRender().forEach((car) => {
    const summary = carSeatSummary(car);
    const inactiveClass = car.active ? '' : 'is-inactive';
    const fullBlock = summary.isFull || summary.isOver;
    const addDisabled = !car.active || fullBlock ? 'disabled' : '';
    const carChips = buildCompanionChipsHtml(car);
    const orderIndex = cars.findIndex((c) => String(c.id) === String(car.id));
    const isFirst = orderIndex <= 0;
    const isLast = orderIndex < 0 || orderIndex >= cars.length - 1;

    const displayName = car.name;
    const safeName = String(displayName || '').replace(/"/g, '&quot;');
    const dayClass = car.dayMode === 'direct' ? ' is-direct' : car.dayMode === 'individual' ? ' is-hold' : '';
    const dayBadge = car.dayMode === 'direct'
      ? '<span class="badge-day-direct">現地</span>'
      : '';
    const equipBadge = car.isEquipmentCar ? `<span class="equipment-badge" title="道具車">📦 道具車</span>` : '';
    const periodDays = getDispatchPeriod();
    const periodLabel = periodDays === 30 ? '1ヶ月' : periodDays === 90 ? '3ヶ月' : periodDays === 180 ? '半年' : `${periodDays}日`;
    const dispatchCount = getCarDispatchCount(car, periodDays);
    const dispatchBadge = `<span class="badge-dispatch" title="過去${periodDays}日間の出動回数">直近${periodLabel}: ${dispatchCount}回</span>`;
    list.innerHTML += `
      <div class="car-card ${inactiveClass}${car.isEquipmentCar ? ' is-equipment' : ''}${dayClass}" data-car-id="${car.id}">
        <div class="car-card-header">
          <label class="car-name-label">
            <input type="checkbox" data-action="toggle-car" data-id="${car.id}" ${car.active ? 'checked' : ''}>
            <input type="text" class="car-name-input" data-action="rename-car" data-id="${car.id}"
              value="${safeName}" maxlength="40" title="車両名（変更すると参照も連動更新）" aria-label="車両名">
          </label>
          ${equipBadge}
          ${dayBadge}
          ${buildCapacityBadgeHtml(summary)}
          ${dispatchBadge}
          <div class="car-reorder">
            <span class="car-drag-handle" draggable="true" data-id="${car.id}" title="ドラッグして並び替え" aria-label="並び替え">≡</span>
            <button type="button" class="btn-move-car btn-move-up" data-action="move-car-up" data-id="${car.id}" ${isFirst ? 'disabled' : ''} aria-label="上へ">▲</button>
            <button type="button" class="btn-move-car btn-move-down" data-action="move-car-down" data-id="${car.id}" ${isLast ? 'disabled' : ''} aria-label="下へ">▼</button>
          </div>
          <div class="car-card-tools">
            <label class="cap-edit">定員<input type="number" class="input-cap" data-action="update-capacity" data-id="${car.id}" value="${car.capacity}" min="0"></label>
            <button type="button" class="btn-delete" data-action="delete-car" data-id="${car.id}">✕</button>
          </div>
        </div>

        <div class="car-meta-row">
          <label class="car-equipment-label">
            <input type="checkbox" class="car-equipment-checkbox" data-action="toggle-equipment" data-id="${car.id}" data-car-id="${car.id}" ${car.isEquipmentCar ? 'checked' : ''}>
            道具車
          </label>
          ${dayModeChipsHtml('car', car.id, car.dayMode || 'normal', false)}
        </div>

        <div class="companion-bar">
          ${carChips ? `<div class="companion-chips">${carChips}</div>` : ''}
          <div class="companion-add-row">
            ${buildDriverSelectHtml(car)}
            ${buildQuickCompanionButtonsHtml(car, !!addDisabled)}
            <input type="text" class="companion-input" id="companionInput-${car.id}" placeholder="名前" ${addDisabled} maxlength="20">
            <button type="button" class="companion-add-btn" data-action="add-companion-custom" data-id="${car.id}" ${addDisabled}>＋</button>
          </div>
        </div>
      </div>
    `;
  });
  updateCarSelectOptions();
}

function buildChildCompanionChipsHtml(child) {
  const list = childCompanionsOf(child);
  if (list.length === 0) return '';
  return list.map(cmp => `
    <span class="companion-chip">
      ${cmp.label}
      <button type="button" class="companion-remove" data-action="remove-child-companion" data-child-id="${child.id}" data-companion-id="${cmp.id}" title="削除">✕</button>
    </span>
  `).join('');
}

function dayModeChipsHtml(kind, id, mode, disabled) {
  const off = disabled ? 'disabled' : '';
  const directOn = mode === 'direct';
  const holdOn = mode === 'individual';
  return `<span class="day-mode-chips">
    <button type="button" class="day-chip day-chip-direct${directOn ? ' is-on' : ''}" data-action="toggle-day-mode" data-kind="${kind}" data-mode="direct" data-id="${id}" aria-pressed="${directOn ? 'true' : 'false'}" ${off}>🚗 現地</button>
    <button type="button" class="day-chip day-chip-hold${holdOn ? ' is-on' : ''}" data-action="toggle-day-mode" data-kind="${kind}" data-mode="individual" data-id="${id}" aria-pressed="${holdOn ? 'true' : 'false'}" ${off}>👤 個人</button>
  </span>`;
}

function renderChildren() {
  const list = document.getElementById('childList');
  if (!list) return;
  list.innerHTML = '';
  const select = document.getElementById('childSortModeSelect');
  if (select && select.value !== childSortMode) select.value = childSortMode;

  getSortedChildrenForRender().forEach((c) => {
    const mode = getAttendMode(c);
    const fixedDisabled = mode !== 'ride' ? 'disabled' : '';
    const companionDisabled = mode !== 'ride' ? 'disabled' : '';
    if (mode !== 'ride') openChildCompanionEditors.delete(Number(c.id));
    const editorOpen = mode === 'ride' && openChildCompanionEditors.has(Number(c.id));
    const chipsHtml = buildChildCompanionChipsHtml(c);

    list.innerHTML += `
      <div class="item-row item-row-child">
        <div class="item-main">
          <div class="child-top-row">
            <select class="attend-select" data-action="set-attend" data-id="${c.id}">
              <option value="off" ${mode === 'off' ? 'selected' : ''}>欠席</option>
              <option value="ride" ${mode === 'ride' ? 'selected' : ''}>乗車</option>
              <option value="site" ${mode === 'site' ? 'selected' : ''}>現地</option>
              <option value="hold" ${mode === 'hold' ? 'selected' : ''}>個人</option>
            </select>
            ${dayModeChipsHtml('child', c.id, mode === 'site' ? 'direct' : mode === 'hold' ? 'individual' : 'normal', mode === 'off')}
            <span class="child-name">${c.name}</span>
            ${chipsHtml}
            ${mode === 'ride' && !editorOpen ? `
              <button type="button" class="btn-add-companion" data-action="open-child-companion" data-id="${c.id}">＋同乗</button>
            ` : ''}
            <span class="badge-sub">${c.grade ? c.grade + '年' : ''}</span>
            ${c.motionSick ? `<span class="badge-motion">🤢酔い</span>` : ''}
            ${c.parentCar ? `<span class="badge">親:${c.parentCar}</span>` : ''}
            ${mode === 'site' ? `<span class="badge-site">現地</span>` : ''}
            ${mode === 'hold' ? `<span class="badge-hold">個人</span>` : ''}
            ${c.fixedCar && mode === 'ride' ? `<span class="badge-fixed">📌${c.fixedCar}</span>` : ''}
          </div>
          ${editorOpen ? `
            <div class="child-companion-editor">
              <div class="companion-add-row">
                ${buildChildQuickCompanionButtonsHtml(c, !!companionDisabled)}
              </div>
              <input type="text" class="child-companion-input" id="childCompanionInput-${c.id}"
                placeholder="名前を入力..." ${companionDisabled} maxlength="20">
              <button type="button" class="companion-add-btn" data-action="add-child-companion" data-id="${c.id}" ${companionDisabled}>＋追加</button>
            </div>
          ` : ''}
          <label class="fixed-car-label ${mode !== 'ride' ? 'is-disabled' : ''}">
            <span>指定</span>
            <select class="fixed-car-select" data-action="set-fixed-car" data-id="${c.id}" ${fixedDisabled}>
              ${buildFixedCarOptionsHtml(c.fixedCar || '', c)}
            </select>
          </label>
        </div>
        <div class="item-right">
          <button type="button" class="btn-edit" data-action="edit-child" data-id="${c.id}">✏️</button>
          <button type="button" class="btn-delete" data-action="delete-child" data-id="${c.id}">✕</button>
        </div>
      </div>
    `;
  });
}

function refreshLists() {
  renderCars();
  renderChildren();
  updateStatusBar();
  if (typeof refreshDisplayedPlan === 'function') refreshDisplayedPlan();
  renderAvoidPairControls();
}

function renderAvoidPairControls() {
  const list = document.getElementById('avoidPairList');
  const selectA = document.getElementById('avoidKidSelectA');
  const selectB = document.getElementById('avoidKidSelectB');
  if (!list || !selectA || !selectB || typeof getAvoidPairs !== 'function') return;
  const currentA = selectA.value;
  const currentB = selectB.value;
  const options = ['<option value="">選手を選択</option>'].concat(
    children.map((child) => `<option value="${child.id}">${escapeRoleText(child.name)}</option>`)
  ).join('');
  selectA.innerHTML = options;
  selectB.innerHTML = options;
  if (currentA) selectA.value = currentA;
  if (currentB) selectB.value = currentB;
  const pairs = getAvoidPairs();
  list.innerHTML = pairs.map((pair, index) => {
    const left = children.find((child) => String(child.id) === String(pair[0]));
    const right = children.find((child) => String(child.id) === String(pair[1]));
    const label = `${left ? left.name : '登録なし'} × ${right ? right.name : '登録なし'}`;
    return `<div class="avoid-pair-row"><span>${escapeRoleText(label)}</span><button type="button" class="companion-remove" data-action="remove-avoid-pair" data-index="${index}" aria-label="この同乗配慮を解除">×</button></div>`;
  }).join('');
}

function toggleAvoidPairs() {
  const box = document.getElementById('avoidPairsContainer');
  const button = document.getElementById('btnToggleAvoidPairs');
  if (!box) return;
  const willOpen = !!box.hidden;
  box.hidden = !willOpen;
  if (button) {
    button.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    button.textContent = willOpen
      ? '🤝 同乗配慮ペアの設定（非推奨の組み合わせ） ▲'
      : '🤝 同乗配慮ペアの設定（非推奨の組み合わせ） ▼';
  }
  if (willOpen) renderAvoidPairControls();
}

function addAvoidPairFromSelect() {
  const selectA = document.getElementById('avoidKidSelectA');
  const selectB = document.getElementById('avoidKidSelectB');
  if (!selectA || !selectB || typeof addAvoidPair !== 'function') return;
  const kidA = children.find((child) => String(child.id) === String(selectA.value));
  const kidB = children.find((child) => String(child.id) === String(selectB.value));
  if (!kidA || !kidB || kidA.id === kidB.id) return;
  addAvoidPair(kidA.id, kidB.id);
  renderAvoidPairControls();
}

function removeAvoidPairAt(index) {
  if (typeof removeAvoidPair !== 'function') return;
  removeAvoidPair(Number(index));
  renderAvoidPairControls();
}

function toggleCar(id, checked) {
  const c = cars.find(x => x.id === id);
  if (!c) return;
  const next = typeof checked === 'boolean' ? checked : !c.active;
  const strandedIds = [];
  if (!next && assignmentPlanIsOpen() && currentAssignments && Array.isArray(currentAssignments[c.name])) {
    currentAssignments[c.name].forEach((kid) => {
      if (kid && typeof isRiding === 'function' && isRiding(kid)) strandedIds.push(kid.id);
    });
  }
  c.active = next;
  if (!next && assignmentPlanIsOpen()) {
    strandedIds.forEach((kidId) => {
      if (typeof stripAssignedPlayer === 'function') stripAssignedPlayer(kidId);
    });
    if (currentAssignments) delete currentAssignments[c.name];
    if (typeof reassignStrandedKids === 'function') reassignStrandedKids(strandedIds);
    else if (typeof finishManualMove === 'function') finishManualMove();
    return;
  }
  saveData();
  refreshLists();
}

function updateCapacity(id, val) {
  const c = cars.find(x => x.id === id);
  if (c) c.capacity = parseInt(val) || 0;
  saveData();
  renderCars();
  updateStatusBar();
}

function toggleEquipmentCar(id, checked) {
  const c = cars.find(x => String(x.id) === String(id));
  if (!c) return;
  c.isEquipmentCar = typeof checked === 'boolean' ? checked : !c.isEquipmentCar;
  saveData();
  renderCars();
  updateStatusBar();
}

/** 車両名変更（参照カスケード付き）。失敗時は表示を元に戻す。 */
function commitCarRename(id, newName) {
  const car = cars.find(x => String(x.id) === String(id));
  if (!car) return;
  const prev = car.name;
  const ok = renameCar(id, newName);
  if (!ok) {
    // 空・同一名・重複時は入力をマスタに戻して再描画
    renderCars();
    updateCarSelectOptions();
    return;
  }
  if (prev !== car.name) {
    refreshLists();
  }
}

function planDateKey() {
  try {
    const view = typeof getPlanSlotView === 'function' ? getPlanSlotView() : null;
    if (view && view.date) return String(view.date);
  } catch (e) { /* ignore */ }
  return '';
}

const rerunSaltByDate = {};

function showResultPattern(rerunSalt, unchanged) {
  const el = document.getElementById('resultPattern');
  if (!el) return;
  const salt = parseInt(rerunSalt, 10);
  if (!Number.isFinite(salt) || salt <= 0) {
    el.hidden = true;
    el.textContent = '';
    el.classList.remove('is-held');
    return;
  }
  el.hidden = false;
  if (unchanged) {
    el.classList.add('is-held');
    el.textContent = `パターン ${salt + 1}（現在のモードでの最適解のため維持）\n※これ以上の安全な別パターンはありません`;
    return;
  }
  el.classList.remove('is-held');
  el.textContent = `パターン ${salt + 1}（再計算）`;
}

function runPrimaryCarpool() {
  rerunSaltByDate[planDateKey()] = 0;
  generateCarpool(0);
}

function rerunCarpool(button) {
  const key = planDateKey();
  const next = (parseInt(rerunSaltByDate[key], 10) || 0) + 1;
  rerunSaltByDate[key] = next;
  if (button && !button.dataset.rerunLabel) button.dataset.rerunLabel = button.textContent;
  if (button) button.textContent = '再計算中...';
  const result = generateCarpool(next);
  if (!button) return;
  button.textContent = result && result.unchanged
    ? '最適解のため維持しました'
    : `パターン ${next + 1} を生成しました`;
  const token = String(next);
  button.dataset.rerunToken = token;
  setTimeout(() => {
    if (button.dataset.rerunToken !== token) return;
    button.textContent = button.dataset.rerunLabel || '🔄 別の組み合わせで再計算する';
  }, 1500);
}

function assignmentPlanIsOpen() {
  const card = document.getElementById('resultCard');
  return !!(card && card.style && card.style.display === 'block' && typeof currentAssignments !== 'undefined' && currentAssignments);
}

function setChildAttend(id, mode) {
  const ch = children.find(x => String(x.id) === String(id));
  if (!ch) return;
  if (assignmentPlanIsOpen() && (mode === 'site' || mode === 'off' || mode === 'hold')) {
    moveAssignedPlayer(ch.id, mode === 'site' ? 'site' : mode === 'hold' ? 'hold' : 'off');
    return;
  }
  if (assignmentPlanIsOpen() && mode === 'ride' && (ch.meetOnSite || ch.dayMode === 'individual')) {
    setAttendMode(ch, 'ride');
    finishManualMove();
    return;
  }
  setAttendMode(ch, mode);
  saveData();
  refreshLists();
}

function toggleDayMode(kind, id, mode) {
  if (mode !== 'direct' && mode !== 'individual') return;
  if (kind === 'car') {
    const car = cars.find((item) => String(item.id) === String(id));
    if (!car) return;
    if (mode === 'individual') {
      const turningOn = carDayMode(car) !== 'individual';
      const strandedIds = [];
      if (turningOn && assignmentPlanIsOpen() && currentAssignments && Array.isArray(currentAssignments[car.name])) {
        currentAssignments[car.name].forEach((kid) => {
          if (kid && !isChildOfCar(kid, car)) strandedIds.push(kid.id);
        });
      }
      applyFamilyIndividual(car, turningOn);
      if (assignmentPlanIsOpen()) {
        if (turningOn && typeof stripAssignedPlayer === 'function') {
          children.forEach((child) => {
            if (isChildOfCar(child, car)) stripAssignedPlayer(child.id);
          });
        }
        if (typeof reconcileOpenCarMode === 'function') reconcileOpenCarMode(car);
        if (turningOn && typeof reassignStrandedKids === 'function') reassignStrandedKids(strandedIds);
        else finishManualMove();
        return;
      }
      saveData();
      refreshLists();
      return;
    }
    const turningOnDirect = car.dayMode !== 'direct';
    const directStrandedIds = [];
    if (turningOnDirect && assignmentPlanIsOpen() && currentAssignments && Array.isArray(currentAssignments[car.name])) {
      currentAssignments[car.name].forEach((kid) => {
        if (!kid || (typeof isRiding === 'function' && !isRiding(kid))) return;
        if (String(kid.parentCar || '').trim() === String(car.name).trim()) return;
        directStrandedIds.push(kid.id);
      });
    }
    car.dayMode = car.dayMode === mode ? 'normal' : mode;
    car.dispatchStatus = car.dayMode;
    if (assignmentPlanIsOpen() && typeof reconcileOpenCarMode === 'function') {
      reconcileOpenCarMode(car);
      if (turningOnDirect && typeof reassignStrandedKids === 'function') reassignStrandedKids(directStrandedIds);
      else finishManualMove();
      return;
    }
    saveData();
    refreshLists();
    return;
  }
  const child = children.find((item) => String(item.id) === String(id));
  if (!child || !child.active) return;
  const current = childDayMode(child);
  const next = current === mode ? 'normal' : mode;
  const attend = next === 'direct' ? 'site' : next === 'individual' ? 'hold' : 'ride';
  setChildAttend(child.id, attend);
}

function toggleSelfDrive(id) {
  const ch = children.find(x => String(x.id) === String(id));
  if (!ch || getAttendMode(ch) === 'off') return;
  setChildAttend(ch.id, ch.meetOnSite ? 'ride' : 'site');
}

function buildRiderMoveOptions(currentCar, poolCars, kid) {
  const options = ['<option value="">移動 ▼</option>'];
  poolCars.forEach((car) => {
    if (car.name === currentCar) return;
    options.push(`<option value="car:${escapeRoleText(car.name)}">${escapeRoleText(car.name)}</option>`);
  });
  const mode = kid ? childDayMode(kid) : 'normal';
  if (mode !== 'direct') options.push('<option value="site">現地集合</option>');
  if (mode !== 'individual') options.push('<option value="hold">個人</option>');
  return options.join('');
}

function buildRiderMoveRow(kid, currentCar, poolCars, suffix) {
  const pinned = kid.fixedCar && currentCar && kid.fixedCar === currentCar ? '📌' : '';
  const sick = kid.motionSick ? '🤢' : '';
  const onParentCar = kid.parentCar && currentCar && String(kid.parentCar).trim() === String(currentCar).trim();
  const pinNote = onParentCar ? '<span class="result-rider-pin">（親車固定）</span>' : '';
  const label = `${pinned}${kid.name}${sick}${suffix || ''}`;
  return `<li class="result-rider"><span class="result-rider-name">${escapeRoleText(label)}${pinNote}</span><select class="result-move" data-action="move-rider" data-id="${escapeRoleText(kid.id)}" aria-label="${escapeRoleText(kid.name)}の移動先">${buildRiderMoveOptions(currentCar, poolCars, kid)}</select></li>`;
}

function planCarRemainingSeats(car, assignments) {
  const list = (assignments && car && assignments[car.name]) || [];
  if (typeof calculateCarRemainingSeats !== 'function') return 0;
  return calculateCarRemainingSeats(car, list);
}

function planSeatBadgeHtml(open) {
  const n = Number(open) || 0;
  if (n < 0) return `<span class="result-seat-open is-short">超過 ${Math.abs(n)}</span>`;
  if (n === 0) return '<span class="result-seat-open is-full">満席</span>';
  return `<span class="result-seat-open">空き ${n}</span>`;
}

function planSeatSummaryHtml(poolCars, assignments) {
  const total = (poolCars || []).reduce((sum, car) => sum + planCarRemainingSeats(car, assignments), 0);
  if (total < 0) {
    return `<p class="result-seat-summary is-short">全体の空き座席: ${Math.abs(total)}席不足</p>`;
  }
  const klass = total === 0 ? 'result-seat-summary is-short' : 'result-seat-summary';
  return `<p class="${klass}">全体の空き座席: 残り ${total}席</p>`;
}

function buildAssignmentMoveHtml(assignments) {
  const poolCars = cars.filter(isPoolCar);
  const placed = new Set();
  cars.filter(isDirectCar).forEach((car) => {
    const riders = typeof realAssignedPlayers === 'function'
      ? realAssignedPlayers((assignments && assignments[car.name]) || [])
      : ((assignments && assignments[car.name]) || []);
    riders.forEach((kid) => placed.add(String(kid.id)));
  });
  let html = planSeatSummaryHtml(poolCars, assignments);
  poolCars.forEach((car) => {
    const riders = typeof realAssignedPlayers === 'function'
      ? realAssignedPlayers((assignments && assignments[car.name]) || [])
      : ((assignments && assignments[car.name]) || []);
    const header = formatCarCompanionHeader(car, riders);
    const equip = car.isEquipmentCar ? ' 【道具車📦】' : '';
    const open = planCarRemainingSeats(car, assignments);
    html += `<section class="result-car"><p class="result-car-title"><span>■ ${escapeRoleText(car.name)}${escapeRoleText(header)}${equip}</span>${planSeatBadgeHtml(open)}</p>`;
    if (!riders.length) {
      html += '<p class="result-car-empty">乗車: なし</p>';
    } else {
      html += '<ul class="result-rider-list">';
      riders.forEach((kid) => {
        placed.add(String(kid.id));
        html += buildRiderMoveRow(kid, car.name, poolCars);
      });
      html += '</ul>';
    }
    html += '</section>';
  });

  const loose = children.filter((kid) => isRiding(kid) && !placed.has(String(kid.id)));
  if (loose.length) {
    html += '<section class="result-loose"><p class="result-car-title">■ 未割当</p><ul class="result-rider-list">';
    loose.forEach((kid) => { html += buildRiderMoveRow(kid, '', poolCars); });
    html += '</ul></section>';
  }

  const directCars = cars.filter(isDirectCar);
  const onSite = children.filter(isOnSite);
  if (directCars.length || onSite.length) {
    html += '<section class="result-site"><p class="result-car-title">■ 現地集合（直行）</p><ul class="result-rider-list">';
    directCars.forEach((car) => {
      const riders = typeof realAssignedPlayers === 'function'
        ? realAssignedPlayers((assignments && assignments[car.name]) || [])
        : [];
      const role = car.driverRole && String(car.driverRole).trim();
      const head = role ? `${car.name}（${role}）` : car.name;
      if (!riders.length) {
        html += `<li class="result-rider"><span class="result-rider-name">${escapeRoleText(`・${head}（自走直行）`)}</span></li>`;
      } else {
        riders.forEach((kid) => {
          html += buildRiderMoveRow(kid, car.name, poolCars, `（${head}・自走直行）`);
        });
      }
    });
    onSite.forEach((kid) => { html += buildRiderMoveRow(kid, '', poolCars, '（現地合流）'); });
    html += '</ul></section>';
  }

  const holdCars = cars.filter(isHoldCar);
  if (holdCars.length) {
    html += '<section class="result-hold"><p class="result-car-title">■ 個人（家庭送迎・自走）</p><ul class="result-rider-list">';
    holdCars.forEach((car) => {
      let headerText = car.name;
      if (typeof formatCarCompanionHeader === 'function') {
        const formatted = formatCarCompanionHeader(car).replace(/^■\s*/, '').trim();
        headerText = formatted.indexOf(String(car.name || '')) === 0 ? formatted : `${car.name}${formatted}`;
      }
      const myKids = children.filter((player) => isChildOfCar(player, car) && (player.dayMode === 'individual' || player.dispatchStatus === 'individual' || player.status === 'individual'));
      const names = myKids.map((kid) => (
        kid.parentCar && String(kid.parentCar).trim() === String(car.name).trim()
          ? `${kid.name}（親車固定）`
          : kid.name
      )).join('、');
      const label = myKids.length ? `・${headerText}：${names}` : `・${headerText}`;
      html += `<li class="result-rider"><span class="result-rider-name">${escapeRoleText(label)}</span></li>`;
    });
    html += '</ul></section>';
  }
  return html;
}

function seatCarForChild(child) {
  if (!child) return null;
  if (assignmentPlanIsOpen() && currentAssignments) {
    const names = Object.keys(currentAssignments);
    for (let i = 0; i < names.length; i++) {
      const list = currentAssignments[names[i]] || [];
      if (list.some((kid) => kid && String(kid.id) === String(child.id))) {
        return cars.find((car) => car.name === names[i]) || null;
      }
    }
  }
  if (child.fixedCar) return cars.find((car) => car.name === child.fixedCar) || null;
  return null;
}

function setChildFixedCar(id, carName) {
  const ch = children.find(x => x.id === id);
  if (!ch) return;

  if (!carName) {
    ch.fixedCar = '';
    saveData();
    refreshLists();
    return;
  }

  const car = cars.find(c => c.name === carName);
  if (!car) return;

  const cost = seatCost(Object.assign({}, ch, { active: true, meetOnSite: false, dayMode: 'normal' }));
  if (calculateCarRemainingSeats(car, ridersCountedForCar(car).filter((kid) => kid && String(kid.id) !== String(ch.id))) < cost) {
    alert(`「${car.name}」の定員を超えるため指定できません。`);
    renderChildren();
    return;
  }

  ch.fixedCar = carName;
  saveData();
  refreshLists();
  if (typeof assignmentPlanIsOpen === 'function' && assignmentPlanIsOpen()) {
    if (typeof generateCarpool === 'function') {
      generateCarpool(0);
    }
  }
}

function addChildCompanion(childId, label) {
  const ch = children.find(x => x.id === childId);
  const name = (label || '').trim();
  if (!ch || !isRiding(ch) || !name) return;

  const seatCar = seatCarForChild(ch);
  if (seatCar && calculateCarRemainingSeats(seatCar, ridersCountedForCar(seatCar)) < 1) {
    alert(`「${seatCar.name}」の定員を超えるため、同乗者を追加できません。`);
    return;
  }

  if (!Array.isArray(ch.companions)) ch.companions = [];
  ch.companions.push({ id: newCompanionId(), label: name });
  saveData();
  refreshLists();
}

function addChildCompanionCustom(childId) {
  const input = document.getElementById(`childCompanionInput-${childId}`);
  const name = input ? input.value.trim() : '';
  if (!name) {
    alert('同乗者の名前を入力してください。');
    return;
  }
  openChildCompanionEditors.add(Number(childId));
  addChildCompanion(childId, name);
}

function removeChildCompanion(childId, companionId) {
  const ch = children.find(x => x.id === childId);
  if (!ch || !Array.isArray(ch.companions)) return;
  ch.companions = ch.companions.filter(c => String(c.id) !== String(companionId));
  saveData();
  refreshLists();
}

function addCompanion(carId, label) {
  const car = cars.find(x => x.id === carId);
  const name = (label || '').trim();
  if (!car || !car.active || !name) return;

  if (!canFitOnCar(car, 1)) {
    alert(`「${car.name}」は満席です。`);
    renderCars();
    return;
  }

  if (!Array.isArray(car.companions)) car.companions = [];
  car.companions.push({ id: newCompanionId(), label: name });
  saveData();
  refreshLists();
}

function addCompanionCustom(carId) {
  const input = document.getElementById(`companionInput-${carId}`);
  const name = input ? input.value.trim() : '';
  if (!name) {
    alert('同乗者の名前を入力してください。');
    return;
  }
  addCompanion(carId, name);
}

function removeCompanion(carId, companionId) {
  const car = cars.find(x => x.id === carId);
  if (!car || !Array.isArray(car.companions)) return;
  car.companions = car.companions.filter(c => String(c.id) !== String(companionId));
  saveData();
  refreshLists();
}

function deleteCar(id) {
  const car = cars.find(x => x.id === id);
  if (car && confirm(`「${car.name}」を削除しますか？`)) {
    cars = cars.filter(x => x.id !== id);
    children.forEach(ch => {
      if (ch.parentCar === car.name) ch.parentCar = '';
      if (ch.fixedCar === car.name) ch.fixedCar = '';
    });
    saveData();
    renderCars();
    renderChildren();
    updateStatusBar();
    noteRosterEdited();
  }
}

function deleteChild(id) {
  const kid = children.find(x => x.id === id);
  if (kid && confirm(`「${kid.name}」を削除しますか？`)) {
    children = children.filter(x => x.id !== id);
    saveData();
    refreshLists();
    noteRosterEdited();
  }
}

/* 編集機能 */
function openEditModal(id) {
  const kid = children.find(x => x.id === id);
  if (!kid) return;
  document.getElementById('editChildId').value = kid.id;
  document.getElementById('editChildName').value = kid.name;
  document.getElementById('editChildGrade').value = kid.grade || 6;
  populatePositionSelects(kid.pos || '');
  document.getElementById('editChildPos').value = kid.pos || '';
  document.getElementById('editChildMotionSick').checked = !!kid.motionSick;
  updateCarSelectOptions();
  document.getElementById('editChildParentCar').value = kid.parentCar || '';
  const fixedSelect = document.getElementById('editChildFixedCar');
  if (fixedSelect) {
    fixedSelect.innerHTML = buildFixedCarOptionsHtml(kid.fixedCar || '', kid);
  }
  const editModal = document.getElementById('editModal');
  editModal.classList.add('is-open');
  editModal.style.display = '';
}

function closeEditModal() {
  const editModal = document.getElementById('editModal');
  editModal.classList.remove('is-open');
  editModal.style.display = '';
}

function saveEditChild() {
  const id = parseInt(document.getElementById('editChildId').value);
  const kid = children.find(x => x.id === id);
  if (kid) {
    kid.name = document.getElementById('editChildName').value.trim() || kid.name;
    kid.grade = parseInt(document.getElementById('editChildGrade').value);
    kid.pos = document.getElementById('editChildPos').value;
    kid.parentCar = document.getElementById('editChildParentCar').value;
    kid.motionSick = document.getElementById('editChildMotionSick').checked;

    const nextFixed = document.getElementById('editChildFixedCar').value || '';
    if (nextFixed) {
      const car = cars.find(c => c.name === nextFixed);
      const cost = seatCost(Object.assign({}, kid, { active: true, meetOnSite: false, dayMode: 'normal' }));
      if (car && calculateCarRemainingSeats(car, ridersCountedForCar(car).filter((rider) => rider && String(rider.id) !== String(kid.id))) < cost) {
        alert(`「${car.name}」の定員を超えるため指定できません。`);
        return;
      }
      kid.fixedCar = nextFixed;
    } else {
      kid.fixedCar = '';
    }

    saveData();
    refreshLists();
    noteRosterEdited();
  }
  closeEditModal();
}

/* 並び替えソート機能 */
/** @deprecated 互換: 車両50音表示トグルへ（配列は破壊しない） */
function sortCarsByName() {
  toggleCarSortMode();
}

/** @deprecated 互換: セレクトの学年順へ */
function sortChildrenByGrade() {
  setChildSortMode('grade');
}

/** @deprecated 互換: セレクトの50音順へ */
function sortChildrenByName() {
  setChildSortMode('kana');
}

function addCar() {
  const nameInput = document.getElementById('newCarName');
  const capInput = document.getElementById('newCarCapacity');
  const name = nameInput.value.trim();
  const cap = parseInt(capInput.value) || 3;
  if (name) {
    cars.push(normalizeCar({ id: Date.now(), name: name, capacity: cap, active: true, companions: [], isEquipmentCar: false }));
    renderCars();
    saveData();
    updateStatusBar();
    noteRosterEdited();
    nameInput.value = '';
    capInput.value = '3';
  } else {
    alert("車の名前を入力してください");
  }
}

function addChild() {
  const nameInput = document.getElementById('newChildName');
  const gradeInput = document.getElementById('newChildGrade');
  const posInput = document.getElementById('newChildPos');
  const parentSelect = document.getElementById('newChildParentCar');
  const motionInput = document.getElementById('newChildMotionSick');

  const name = nameInput.value.trim();
  const grade = parseInt(gradeInput.value) || 6;
  const pos = posInput.value;
  const parent = parentSelect.value;
  const motionSick = motionInput.checked;

  if (name) {
    children.push(normalizeChild({
      id: Date.now(),
      name: name,
      grade: grade,
      pos: pos,
      parentCar: parent,
      fixedCar: '',
      motionSick: motionSick,
      companions: [],
      active: true,
      meetOnSite: false,
      lastCar: '',
      rideHistory: {}
    }));
    saveData();
    refreshLists();
    noteRosterEdited();
    nameInput.value = '';
    parentSelect.value = '';
    motionInput.checked = false;
  } else {
    alert("選手の名前を入力してください");
  }
}

function openRestoreModal() {
  const input = document.getElementById('restoreJson');
  if (input) input.value = '';
  const restoreModal = document.getElementById('restoreModal');
  restoreModal.classList.add('is-open');
  restoreModal.style.display = '';
}

function closeRestoreModal() {
  const restoreModal = document.getElementById('restoreModal');
  restoreModal.classList.remove('is-open');
  restoreModal.style.display = '';
}

function applyRestore() {
  const text = document.getElementById('restoreJson').value;
  if (restoreBackupData(text)) {
    closeRestoreModal();
  }
}

/** 初回ガイド（オンボーディング） */
let tutorialSlideIndex = 0;
const TUTORIAL_SLIDE_COUNT = 3;

function syncTutorialSlideUI() {
  const modal = document.getElementById('tutorialModal');
  if (!modal) return;

  const slides = modal.querySelectorAll('.tutorial-slide');
  slides.forEach((slide, idx) => {
    const active = idx === tutorialSlideIndex;
    slide.classList.toggle('is-active', active);
    if (active) slide.removeAttribute('hidden');
    else slide.setAttribute('hidden', '');
  });

  const dots = modal.querySelectorAll('.tutorial-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('is-active', idx === tutorialSlideIndex);
  });

  const prevBtn = document.getElementById('tutorialPrevBtn');
  const nextBtn = document.getElementById('tutorialNextBtn');
  const startBtn = document.getElementById('tutorialStartBtn');
  const isLast = tutorialSlideIndex >= TUTORIAL_SLIDE_COUNT - 1;

  if (prevBtn) prevBtn.disabled = tutorialSlideIndex <= 0;
  if (nextBtn) nextBtn.hidden = isLast;
  if (startBtn) startBtn.hidden = !isLast;
}

function openTutorialModal(options) {
  const reset = !options || options.reset !== false;
  if (reset) tutorialSlideIndex = 0;
  const modal = document.getElementById('tutorialModal');
  if (!modal) return;
  syncTutorialSlideUI();
  modal.classList.add('is-open');
  modal.style.display = '';
}

function closeTutorialModal() {
  markTutorialSeen();
  const modal = document.getElementById('tutorialModal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.style.display = '';
}

function tutorialNext() {
  if (tutorialSlideIndex < TUTORIAL_SLIDE_COUNT - 1) {
    tutorialSlideIndex += 1;
    syncTutorialSlideUI();
  }
}

function tutorialPrev() {
  if (tutorialSlideIndex > 0) {
    tutorialSlideIndex -= 1;
    syncTutorialSlideUI();
  }
}

function tutorialGoto(slideIndex) {
  const idx = parseInt(slideIndex, 10);
  if (Number.isNaN(idx) || idx < 0 || idx >= TUTORIAL_SLIDE_COUNT) return;
  tutorialSlideIndex = idx;
  syncTutorialSlideUI();
}

let lastRosterImport = null;

function openImportModal() {
  const modal = document.getElementById('importModal');
  if (!modal) return;
  modal.classList.add('is-open');
  modal.style.display = '';
}

function closeImportModal() {
  const modal = document.getElementById('importModal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.style.display = '';
}

function parseRosterFromModal() {
  const input = document.getElementById('importRosterInput');
  const preview = document.getElementById('importPreviewArea');
  const parsed = parseRosterText(input ? input.value : '');
  lastRosterImport = parsed;
  if (!preview) return parsed;
  const kids = parsed.children || [];
  const carsNew = parsed.newCars || [];
  const rows = kids.map((kid) => {
    const grade = kid.grade === '' || kid.grade == null ? '' : `${kid.grade}年`;
    return `<tr><td>${escapeRoleText(kid.name)}</td><td>${escapeRoleText(grade)}</td><td>${escapeRoleText(kid.parentCar || '')}</td></tr>`;
  }).join('');
  preview.hidden = false;
  preview.innerHTML = `
    <p class="import-preview-summary">認識できた選手: ${kids.length}名、新規車両: ${carsNew.length}台</p>
    <table class="import-preview-table">
      <thead><tr><th>名前</th><th>学年</th><th>親の車</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="3">認識できた行がありません</td></tr>'}</tbody>
    </table>
  `;
  return parsed;
}

function commitRosterImport() {
  if (!lastRosterImport) parseRosterFromModal();
  const parsed = lastRosterImport;
  if (!parsed || !Array.isArray(parsed.children) || parsed.children.length === 0) {
    alert('登録できる選手が見つかりません。テキストを貼り付けて解析してください。');
    return;
  }
  const selected = document.querySelector('input[name="importRosterMode"]:checked');
  const mode = selected && selected.value === 'replace' ? 'replace' : 'append';
  if (mode === 'replace' && !confirm('既存の選手と車両を、この名簿で置き換えます。よろしいですか？')) return;
  importRosterData(parsed, mode);
  lastRosterImport = null;
  const input = document.getElementById('importRosterInput');
  if (input) input.value = '';
  const preview = document.getElementById('importPreviewArea');
  if (preview) {
    preview.hidden = true;
    preview.innerHTML = '';
  }
  refreshLists();
  closeImportModal();
}

function maybeShowTutorialOnLaunch() {
  if (!hasSeenTutorial()) {
    openTutorialModal({ reset: true });
  }
}

bindCarReorderGestures();


  const HaishaUI = {
    runPrimaryCarpool,
    rerunCarpool,
    showResultPattern,
    renderCars,
    renderChildren,
    refreshLists,
    updateStatusBar,
    openCompanionEditor: openChildCompanionEditor,
    openChildCompanionEditor,
    toggleSection,
    toggleSettingsPanel,
    applySectionOpenState,
    applySettingsPanelState,
    toggleCar,
    updateCapacity,
    toggleEquipmentCar,
    commitCarRename,
    setChildAttend,
    toggleDayMode,
    toggleSelfDrive,
    buildAssignmentMoveHtml,
    setChildFixedCar,
    addCompanion,
    addCompanionCustom,
    removeCompanion,
    addChildCompanion,
    addChildCompanionCustom,
    removeChildCompanion,
    addCar,
    addChild,
    deleteCar,
    deleteChild,
    openEditModal,
    closeEditModal,
    saveEditChild,
    sortCarsByName,
    sortChildrenByGrade,
    sortChildrenByName,
    setChildSortMode,
    readChildSortMode,
    writeChildSortMode,
    getSortedChildrenForRender,
    setCarSortMode,
    readCarSortMode,
    writeCarSortMode,
    toggleCarSortMode,
    getSortedCarsForRender,
    moveCar,
    reorderCar,
    formatCarCompanionHeader,
    setCarDriverRole,
    renderRoleMaster,
    populatePositionSelects,
    syncPlanDayBar,
    toggleRoleMaster,
    renderAvoidPairControls,
    toggleAvoidPairs,
    addAvoidPairFromSelect,
    removeAvoidPairAt,
    addDriverRoleFromInput,
    addCompanionRoleFromInput,
    removeDriverRole,
    removeCompanionRole,
    resetRoleLabelsToDefault,
    syncDispatchPeriodSelect,
    get childSortMode() { return childSortMode; },
    get carSortMode() { return carSortMode; },
    openRestoreModal,
    closeRestoreModal,
    applyRestore,
    openTutorialModal,
    closeTutorialModal,
    tutorialNext,
    tutorialPrev,
    tutorialGoto,
    maybeShowTutorialOnLaunch,
    updateCarSelectOptions,
    openImportModal,
    closeImportModal,
    parseRosterFromModal,
    commitRosterImport,
    get openChildCompanionEditors() { return openChildCompanionEditors; }
  };
  global.HaishaUI = HaishaUI;

  const uiCompatFns = Object.keys(HaishaUI).filter((k) => typeof HaishaUI[k] === 'function');
  uiCompatFns.forEach((name) => { global[name] = HaishaUI[name]; });
  // 明示エイリアス
  global.openCompanionEditor = openChildCompanionEditor;
  global.openChildCompanionEditors = openChildCompanionEditors;

})(typeof window !== 'undefined' ? window : globalThis);

(function (global) {
function createDefaultCars() {
  return [
    { id: 1, name: '佐藤号', capacity: 3, active: true, companions: [], isEquipmentCar: false },
    { id: 2, name: '鈴木号', capacity: 3, active: true, companions: [], isEquipmentCar: false },
    { id: 3, name: '田中号', capacity: 2, active: true, companions: [], isEquipmentCar: false }
  ];
}

function normalizeCompanion(item, fallbackId) {
  if (!item || typeof item !== 'object') return null;
  const label = typeof item.label === 'string' ? item.label.trim() : '';
  if (!label) return null;
  return {
    id: item.id != null ? item.id : fallbackId,
    label: label
  };
}

const DEFAULT_DRIVER_ROLES = ['父', '母', '祖父', '祖母', '指導者', 'その他'];
const DEFAULT_COMPANION_ROLES = ['母', '父', '兄', '弟', '妹'];
const PREVIOUS_DRIVER_ROLES = ['父', '母', '祖父', '祖母', 'その他'];
const PREVIOUS_COMPANION_ROLES = ['父', '母', '兄', '弟', '妹'];
const LEGACY_TEST_ROLE_LABELS = ['看護師', '添乗員', '職員'];
const DRIVER_ROLES_KEY = 'cp_driver_roles';
const COMPANION_ROLES_KEY = 'cp_companion_roles';
const POSITION_ROLES_KEY = 'cp_position_roles';
const DEFAULT_POSITION_ROLES = ['投手', '捕手', '内野手', '外野手'];
const ROLE_LABEL_MAX = 20;

function sanitizeRoleList(value) {
  if (!Array.isArray(value)) return null;
  const seen = new Set();
  const list = [];
  value.forEach((item) => {
    const label = typeof item === 'string' ? item.trim() : '';
    if (!label || label.length > ROLE_LABEL_MAX || seen.has(label)) return;
    seen.add(label);
    list.push(label);
  });
  return list;
}

function readRoleList(key, defaults) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null || raw === '') return defaults.slice();
    const parsed = JSON.parse(raw);
    const list = sanitizeRoleList(parsed);
    if (!list) return defaults.slice();
    return list;
  } catch (e) {
    return defaults.slice();
  }
}

function writeRoleList(key, list) {
  const clean = sanitizeRoleList(list) || [];
  try {
    localStorage.setItem(key, JSON.stringify(clean));
  } catch (e) { /* 容量不足などは無視 */ }
  return clean;
}

function getDriverRoles() {
  return readRoleList(DRIVER_ROLES_KEY, DEFAULT_DRIVER_ROLES);
}

function saveDriverRoles(list) {
  return writeRoleList(DRIVER_ROLES_KEY, list);
}

function getCompanionRoles() {
  return readRoleList(COMPANION_ROLES_KEY, DEFAULT_COMPANION_ROLES);
}

function saveCompanionRoles(list) {
  return writeRoleList(COMPANION_ROLES_KEY, list);
}

function resetRoleLabels() {
  saveDriverRoles(DEFAULT_DRIVER_ROLES);
  saveCompanionRoles(DEFAULT_COMPANION_ROLES);
}

function canonicalPosition(pos) {
  if (!pos) return '';
  const label = String(pos).trim();
  if (['未定', 'なし', '未設定', '-', 'ー', 'null', 'undefined'].indexOf(label) !== -1) return '';
  if (label === '内野手') return '内野';
  if (label === '外野手') return '外野';
  return label;
}

function getPositionRoles() {
  const list = readRoleList(POSITION_ROLES_KEY, DEFAULT_POSITION_ROLES);
  return list.length ? list : DEFAULT_POSITION_ROLES.slice();
}

function savePositionRoles(roles) {
  const clean = writeRoleList(POSITION_ROLES_KEY, roles);
  return clean.length ? clean : writeRoleList(POSITION_ROLES_KEY, DEFAULT_POSITION_ROLES);
}

function addPositionRole(label) {
  const name = typeof label === 'string' ? label.trim() : '';
  const list = getPositionRoles();
  if (!name || name.length > ROLE_LABEL_MAX || list.indexOf(name) !== -1) return list;
  list.push(name);
  return savePositionRoles(list);
}

function removePositionRole(index) {
  const list = getPositionRoles();
  const at = parseInt(index, 10);
  if (!isFinite(at) || at < 0 || at >= list.length) return list;
  list.splice(at, 1);
  return savePositionRoles(list);
}

function roleListsEqual(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function migrateStoredRoleList(key, previousDefault, nextDefault) {
  let raw = null;
  try {
    raw = localStorage.getItem(key);
  } catch (e) {
    return;
  }
  if (raw == null || raw === '') return;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return;
  }
  const list = sanitizeRoleList(parsed);
  if (!list) return;
  const cleaned = list.filter((label) => LEGACY_TEST_ROLE_LABELS.indexOf(label) === -1);
  const next = roleListsEqual(cleaned, previousDefault) ? nextDefault.slice() : cleaned;
  if (roleListsEqual(next, list)) return;
  writeRoleList(key, next);
}

function migrateRoleLabels() {
  migrateStoredRoleList(DRIVER_ROLES_KEY, PREVIOUS_DRIVER_ROLES, DEFAULT_DRIVER_ROLES);
  migrateStoredRoleList(COMPANION_ROLES_KEY, PREVIOUS_COMPANION_ROLES, DEFAULT_COMPANION_ROLES);
}

function normalizeDriverRole(value) {
  const role = typeof value === 'string' ? value.trim() : '';
  if (!role) return '父';
  return role.slice(0, ROLE_LABEL_MAX);
}

function normalizeCar(car) {
  let companions = [];
  if (Array.isArray(car.companions)) {
    companions = car.companions
      .map((item, idx) => normalizeCompanion(item, `cmp-${car.id}-${idx}`))
      .filter(Boolean);
  }

  // 旧 familySeats（人数のみ）からの移行
  const legacyFamily = Math.max(0, parseInt(car.familySeats, 10) || 0);
  if (companions.length === 0 && legacyFamily > 0) {
    for (let i = 0; i < legacyFamily; i++) {
      companions.push({ id: `legacy-family-${car.id}-${i}`, label: '身内' });
    }
  }

  return {
    id: car.id,
    name: typeof car.name === 'string' ? car.name : '',
    capacity: Math.max(0, parseInt(car.capacity, 10) || 0),
    active: !!car.active,
    companions: companions,
    isEquipmentCar: !!car.isEquipmentCar,
    driverRole: normalizeDriverRole(car.driverRole),
    dayMode: normalizeDayMode(car.dayMode),
    dispatchHistory: normalizeDispatchHistory(car.dispatchHistory)
  };
}

function normalizeDayMode(value) {
  return value === 'direct' || value === 'individual' ? value : 'normal';
}

function carDayMode(car) {
  if (!car || !car.active) return 'normal';
  return normalizeDayMode(car.dayMode);
}

function isPoolCar(car) {
  return !!car && !!car.active && carDayMode(car) === 'normal';
}

function isDirectCar(car) {
  return !!car && !!car.active && carDayMode(car) === 'direct';
}

function isHoldCar(car) {
  return !!car && !!car.active && carDayMode(car) === 'individual';
}

function isChildOfCar(child, car) {
  if (!child || !car) return false;
  const carName = String(car.name || '').trim();
  if (!carName) return false;
  if (child.parentCar && String(child.parentCar).trim() === carName) return true;
  if (child.fixedCar && String(child.fixedCar).trim() === carName) return true;
  const baseFamilyName = carName.replace(/号$/, '').trim();
  const childName = String(child.name || '').trim();
  if (baseFamilyName) {
    if (childName.startsWith(baseFamilyName)) return true;
    if (child.familyName && String(child.familyName).trim() === baseFamilyName) return true;
  }
  return false;
}

let familyLinkLock = false;

function applyFamilyIndividual(car, on) {
  if (!car || familyLinkLock) return;
  familyLinkLock = true;
  try {
    car.dayMode = on ? 'individual' : 'normal';
    car.dispatchStatus = car.dayMode;
    children.forEach((child) => {
      if (!isChildOfCar(child, car)) return;
      const keptFixed = child.fixedCar;
      const keptParent = child.parentCar;
      setAttendMode(child, on ? 'hold' : 'ride');
      child.fixedCar = keptFixed;
      child.parentCar = keptParent;
      child.dispatchStatus = on ? 'individual' : 'normal';
      child.status = on ? 'individual' : 'attend';
    });
  } finally {
    familyLinkLock = false;
  }
}

function excludePlayersOfIndividualCars() {
  const individualCars = cars.filter((car) => carDayMode(car) === 'individual' || car.dispatchStatus === 'individual');
  individualCars.forEach((car) => {
    children.forEach((child) => {
      if (!isChildOfCar(child, car)) return;
      if (childDayMode(child) === 'individual') {
        child.dispatchStatus = 'individual';
        child.status = 'individual';
        return;
      }
      const keptFixed = child.fixedCar;
      const keptParent = child.parentCar;
      setAttendMode(child, 'hold');
      child.fixedCar = keptFixed;
      child.parentCar = keptParent;
      child.dispatchStatus = 'individual';
      child.status = 'individual';
    });
  });
}

const DISPATCH_PERIOD_KEY = 'cp_dispatch_period';
const DISPATCH_PERIODS = new Set([30, 90, 180]);

function localDateString(date) {
  const d = date instanceof Date ? date : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function normalizeDispatchDate(entry) {
  if (typeof entry === 'number' && Number.isFinite(entry)) {
    const date = new Date(entry);
    if (Number.isNaN(date.getTime())) return null;
    return localDateString(date);
  }
  if (typeof entry === 'string') {
    const match = entry.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  if (entry && typeof entry === 'object') {
    if (entry.date != null) return normalizeDispatchDate(entry.date);
    if (entry.ts != null) return normalizeDispatchDate(entry.ts);
  }
  return null;
}

function normalizeDispatchHistory(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  list.forEach((entry) => {
    const ymd = normalizeDispatchDate(entry);
    if (ymd) out.push(ymd);
  });
  return out;
}

function getDispatchPeriod() {
  try {
    const n = Number(localStorage.getItem(DISPATCH_PERIOD_KEY));
    if (DISPATCH_PERIODS.has(n)) return n;
  } catch (e) { /* ignore */ }
  return 90;
}

function setDispatchPeriod(days) {
  const n = Number(days);
  const next = DISPATCH_PERIODS.has(n) ? n : 90;
  try {
    localStorage.setItem(DISPATCH_PERIOD_KEY, String(next));
  } catch (e) { /* ignore */ }
  return next;
}

function dispatchAgeDays(ymd, todayYmd) {
  const [y1, m1, d1] = ymd.split('-').map(Number);
  const [y2, m2, d2] = todayYmd.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function getCarDispatchCount(car, days) {
  try {
    const period = Number(days);
    if (!car || !Number.isFinite(period) || period <= 0) return 0;
    const history = Array.isArray(car.dispatchHistory) ? car.dispatchHistory : [];
    const today = localDateString();
    let count = 0;
    history.forEach((entry) => {
      const ymd = normalizeDispatchDate(entry);
      if (!ymd) return;
      const age = dispatchAgeDays(ymd, today);
      if (age >= 0 && age < period) count += 1;
    });
    return count;
  } catch (e) {
    return 0;
  }
}

function companionsOf(car) {
  if (!car || !Array.isArray(car.companions)) return [];
  return car.companions;
}

function carCompanionSeats(car) {
  if (!car || !Array.isArray(car.companions)) return 0;
  return car.companions.length;
}

function companionSeatsOf(car) {
  return carCompanionSeats(car);
}

// 互換エイリアス（旧コード参照用）
function familySeatsOf(car) {
  return companionSeatsOf(car);
}

function createDefaultChildren() {
  return [
    { id: 1, name: 'ゆうと', grade: 6, pos: '投手', parentCar: '佐藤号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} },
    { id: 2, name: 'そうた', grade: 6, pos: '捕手', parentCar: '鈴木号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} },
    { id: 3, name: 'れん', grade: 5, pos: '内野', parentCar: '', fixedCar: '', motionSick: true, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} },
    { id: 4, name: 'はると', grade: 5, pos: '外野', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} },
    { id: 5, name: 'こうき', grade: 4, pos: '内野', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} },
    { id: 6, name: '大和', grade: 3, pos: '外野', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, companions: [], lastCar: '', rideHistory: {} }
  ];
}

function normalizeChildCompanions(child) {
  const meetOnSite = !!child.meetOnSite;
  if (Array.isArray(child.companions)) {
    return child.companions
      .map((item, idx) => normalizeCompanion(item, `ch-cmp-${child.id}-${idx}`))
      .filter(Boolean);
  }

  // 旧 guardianRide / guardianName（1人）からの移行
  if (!meetOnSite && child.guardianRide) {
    const label = (typeof child.guardianName === 'string' ? child.guardianName : '').trim() || '母';
    return [{ id: `legacy-guardian-${child.id}`, label: label }];
  }
  return [];
}

function normalizeChild(child) {
  let dayMode = normalizeDayMode(child.dayMode);
  let meetOnSite = !!child.meetOnSite;
  if (dayMode === 'normal' && meetOnSite) dayMode = 'direct';
  if (dayMode === 'direct') meetOnSite = true;
  if (dayMode === 'individual') meetOnSite = false;
  const companions = meetOnSite || dayMode === 'individual' ? [] : normalizeChildCompanions(child);
  return {
    ...child,
    active: !!child.active,
    meetOnSite: meetOnSite,
    dayMode: dayMode,
    companions: companions,
    motionSick: !!child.motionSick,
    parentCar: typeof child.parentCar === 'string' ? child.parentCar : '',
    fixedCar: typeof child.fixedCar === 'string' ? child.fixedCar : '',
    lastCar: typeof child.lastCar === 'string' ? child.lastCar : '',
    rideHistory: child.rideHistory && typeof child.rideHistory === 'object' && !Array.isArray(child.rideHistory) ? child.rideHistory : {}
  };
}

function childCompanionsOf(child) {
  if (!child || !Array.isArray(child.companions)) return [];
  return child.companions;
}

function childCompanionSeatsOf(child) {
  return childCompanionsOf(child).length;
}

function isParticipating(child) {
  return !!child && !!child.active;
}

function childDayMode(child) {
  if (!isParticipating(child)) return 'off';
  if (child.dayMode === 'individual') return 'individual';
  if (child.dayMode === 'direct' || child.meetOnSite) return 'direct';
  return 'normal';
}

function isOnSite(child) {
  return childDayMode(child) === 'direct';
}

function isHoldKid(child) {
  return childDayMode(child) === 'individual';
}

function isRiding(child) {
  return childDayMode(child) === 'normal';
}

function needsPoolSeat(child) {
  if (!isRiding(child)) return false;
  if (cars.some((car) => (carDayMode(car) === 'individual' || car.dispatchStatus === 'individual') && isChildOfCar(child, car))) return false;
  const home = cars.find((car) => car.name === child.parentCar);
  return !(home && isDirectCar(home));
}

function seatCost(child) {
  if (!child || !isRiding(child)) return 0;
  const companionCount = Array.isArray(child.companions) ? child.companions.length : 0;
  return 1 + companionCount;
}

function calculateCarRemainingSeats(car, assignedKids) {
  const cap = parseInt(car && car.capacity, 10) || 0;
  const companionUsed = carCompanionSeats(car);
  const kidsUsed = (assignedKids || []).reduce((sum, kid) => sum + seatCost(kid), 0);
  return cap - companionUsed - kidsUsed;
}

function ridersCountedForCar(car) {
  if (!car) return [];
  const assignments = typeof currentAssignments !== 'undefined' ? currentAssignments : null;
  let planOpen = false;
  if (typeof document !== 'undefined' && document.getElementById && assignments) {
    const card = document.getElementById('resultCard');
    planOpen = !!(card && card.style && card.style.display === 'block');
  }
  if (planOpen) {
    const list = assignments[car.name];
    return Array.isArray(list) ? list : [];
  }
  return getFixedRidersForCar(car.name);
}

function formatRiderLabel(child, carName, options) {
  const showPin = !options || options.showPin !== false;
  const pinned = showPin && child.fixedCar && carName && child.fixedCar === carName ? '📌' : '';
  const sick = child.motionSick ? '🤢' : '';
  const comps = childCompanionsOf(child);
  const companion = comps.length > 0 ? `（＋${comps.map(c => c.label).join('、')}）` : '';
  return `${pinned}${child.name}${sick}${companion}`;
}

function autoFixedLabel(child) {
  if (child && child.parentCar) return `自動（親:${child.parentCar}）`;
  return '自動（指定なし）';
}

function getAttendMode(child) {
  const mode = childDayMode(child);
  if (mode === 'off') return 'off';
  if (mode === 'direct') return 'site';
  if (mode === 'individual') return 'hold';
  return 'ride';
}

function setAttendMode(child, mode) {
  const wasIndividual = childDayMode(child) === 'individual';
  if (mode === 'off') {
    child.active = false;
    child.meetOnSite = false;
    child.dayMode = 'normal';
    child.companions = [];
    child.fixedCar = '';
    child.dispatchStatus = 'absent';
    child.status = 'absent';
  } else if (mode === 'site') {
    child.active = true;
    child.meetOnSite = true;
    child.dayMode = 'direct';
    child.companions = [];
    child.fixedCar = '';
    child.dispatchStatus = 'direct';
    child.status = 'direct';
  } else if (mode === 'hold') {
    child.active = true;
    child.meetOnSite = false;
    child.dayMode = 'individual';
    child.companions = [];
    child.dispatchStatus = 'individual';
    child.status = 'individual';
  } else {
    child.active = true;
    child.meetOnSite = false;
    child.dayMode = 'normal';
    child.dispatchStatus = 'normal';
    child.status = 'attend';
  }
  if (familyLinkLock) return;
  if (mode === 'hold') {
    cars.filter((car) => isChildOfCar(child, car)).forEach((car) => applyFamilyIndividual(car, true));
  } else if (wasIndividual && mode === 'ride') {
    cars.filter((car) => isChildOfCar(child, car) && (carDayMode(car) === 'individual' || car.dispatchStatus === 'individual')).forEach((car) => applyFamilyIndividual(car, false));
  }
}

function getFixedRidersForCar(carName) {
  if (!carName) return [];
  return children.filter(c => isRiding(c) && c.fixedCar === carName);
}

function fixedSeatsUsed(carName) {
  return getFixedRidersForCar(carName).reduce((sum, c) => sum + seatCost(c), 0);
}

function carSeatSummary(car) {
  const capacity = parseInt(car && car.capacity, 10) || 0;
  const companions = carCompanionSeats(car);
  const riders = ridersCountedForCar(car);
  const guests = riders.reduce((sum, kid) => sum + seatCost(kid), 0);
  const remaining = calculateCarRemainingSeats(car, riders);
  return {
    capacity,
    companions,
    guests,
    used: companions + guests,
    remaining,
    isFull: remaining <= 0,
    isOver: remaining < 0
  };
}

function canFitOnCar(car, extraSeats, excludeChildId) {
  if (!car) return false;
  let riders = ridersCountedForCar(car);
  if (excludeChildId != null) {
    riders = riders.filter((kid) => kid && String(kid.id) !== String(excludeChildId));
  }
  return calculateCarRemainingSeats(car, riders) >= (Number(extraSeats) || 0);
}

function getAvoidPairs() {
  try {
    const parsed = JSON.parse(localStorage.getItem('cp_avoid_pairs') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveAvoidPairs(pairs) {
  localStorage.setItem('cp_avoid_pairs', JSON.stringify(pairs));
}

function addAvoidPair(idA, idB) {
  if (!idA || !idB || idA === idB) return;
  const pairs = getAvoidPairs();
  const exists = pairs.some((p) => (p[0] === idA && p[1] === idB) || (p[0] === idB && p[1] === idA));
  if (!exists) {
    pairs.push([idA, idB]);
    saveAvoidPairs(pairs);
    noteRosterEdited();
  }
}

function removeAvoidPair(index) {
  const pairs = getAvoidPairs();
  pairs.splice(index, 1);
  saveAvoidPairs(pairs);
  noteRosterEdited();
}

function isAvoidPair(kidA, kidB) {
  if (!kidA || !kidB) return false;
  const pairs = getAvoidPairs();
  const idA = String(kidA.id);
  const idB = String(kidB.id);
  return pairs.some((p) => (String(p[0]) === idA && String(p[1]) === idB) || (String(p[0]) === idB && String(p[1]) === idA));
}

function newCompanionId() {
  return `cmp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

/**
 * 車両改名時の参照カスケード:
 * 全選手の parentCar / fixedCar / rideHistory / lastCar を oldName → newName に同期する。
 */
function renamePlanSlotCarName(oldName, newName) {
  if (!planStore || !planStore.sessions || !oldName || !newName || oldName === newName) return;
  Object.keys(planStore.sessions).forEach((ymd) => {
    const slot = planStore.sessions[ymd];
    if (!slot) return;
    Object.keys(slot.children || {}).forEach((childId) => {
      const daily = slot.children[childId];
      if (daily && daily.fixedCar === oldName) daily.fixedCar = newName;
    });
    if (slot.result && slot.result.assignments && slot.result.assignments[oldName]) {
      slot.result.assignments[newName] = slot.result.assignments[oldName];
      delete slot.result.assignments[oldName];
    }
  });
}

function renameCarCascade(car, oldName, newName) {
  if (!car || !oldName || !newName || oldName === newName) return;
  renamePlanSlotCarName(oldName, newName);

  children.forEach((child) => {
    if (child.parentCar === oldName) child.parentCar = newName;
    if (child.fixedCar === oldName) child.fixedCar = newName;
    if (child.lastCar === oldName) child.lastCar = newName;

    if (child.rideHistory && typeof child.rideHistory === 'object' && !Array.isArray(child.rideHistory)) {
      if (Object.prototype.hasOwnProperty.call(child.rideHistory, oldName)) {
        const migrated = child.rideHistory[oldName] || 0;
        child.rideHistory[newName] = (child.rideHistory[newName] || 0) + migrated;
        delete child.rideHistory[oldName];
      }
    }
  });

  // メモリ上の直近配車結果キーも追随（永続化対象外）
  if (typeof currentAssignments !== 'undefined' && currentAssignments && currentAssignments[oldName]) {
    currentAssignments[newName] = currentAssignments[oldName];
    delete currentAssignments[oldName];
  }

  car.name = newName;
}

/**
 * 車両名を更新し、選手側の名前参照をすべて連動更新して保存する。
 * @returns {boolean} 実際に改名した場合 true
 */
function renameCar(carId, newName) {
  const car = cars.find((c) => String(c.id) === String(carId));
  if (!car) return false;

  const oldName = car.name;
  const trimmed = typeof newName === 'string' ? newName.trim() : '';
  if (!trimmed || trimmed === oldName) return false;

  if (cars.some((c) => String(c.id) !== String(carId) && c.name === trimmed)) {
    alert(`「${trimmed}」は既に別の車両で使われています。別の名前にしてください。`);
    return false;
  }

  renameCarCascade(car, oldName, trimmed);
  saveData();
  noteRosterEdited();
  return true;
}

let cars = [];
let children = [];
let planStore = null;
let planResultDirty = false;

const PLAN_SLOTS_KEY = 'cp_day_slots';
const PLAN_INDEX_KEY = 'cp_plan_sessions';
const PLAN_WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function asLocalDate(base) {
  if (base && typeof base.getFullYear === 'function' && typeof base.getMonth === 'function' && typeof base.getDate === 'function') {
    const date = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    if (!Number.isNaN(date.getTime())) return date;
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function weekendDates(base) {
  const today = asLocalDate(base);
  const sat = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const delta = today.getDay() === 0 ? -1 : (6 - today.getDay());
  sat.setDate(sat.getDate() + delta);
  const sun = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate() + 1);
  return { sat: localDateString(sat), sun: localDateString(sun) };
}

function migrationSlotFor(base) {
  return asLocalDate(base).getDay() === 0 ? 'sun' : 'sat';
}

function isPlanYmd(value) {
  return typeof value === 'string' && normalizeDispatchDate(value) === value;
}

function formatPlanDateLabel(ymd) {
  if (!isPlanYmd(ymd)) return '';
  const parts = ymd.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return `${date.getMonth() + 1}月${date.getDate()}日(${PLAN_WEEKDAYS[date.getDay()]})`;
}

function cloneData(value) {
  return JSON.parse(JSON.stringify(value == null ? null : value));
}

function defaultCarDaily() {
  return { active: true, companions: [], isEquipmentCar: false, driverRole: '父', dayMode: 'normal' };
}

function defaultChildDaily() {
  return { active: true, meetOnSite: false, dayMode: 'normal', companions: [], fixedCar: '' };
}

function captureCarDaily(car) {
  return {
    active: !!car.active,
    companions: cloneData(Array.isArray(car.companions) ? car.companions : []),
    isEquipmentCar: !!car.isEquipmentCar,
    driverRole: normalizeDriverRole(car.driverRole),
    dayMode: normalizeDayMode(car.dayMode)
  };
}

function captureChildDaily(child) {
  return {
    active: !!child.active,
    meetOnSite: childDayMode(child) === 'direct',
    dayMode: childDayMode(child) === 'off' ? 'normal' : childDayMode(child),
    companions: cloneData(Array.isArray(child.companions) ? child.companions : []),
    fixedCar: typeof child.fixedCar === 'string' ? child.fixedCar : ''
  };
}

function normalizeCarpoolMode(value) {
  return value === 'grade_same' || value === 'grade_diff' || value === 'pos_diff' || value === 'pos_same'
    ? value
    : 'balance';
}

function getCarpoolMode() {
  try {
    if (typeof document !== 'undefined' && document.getElementById) {
      const el = document.getElementById('carpoolMode');
      if (el) return normalizeCarpoolMode(el.value);
    }
  } catch (e) { /* ignore */ }
  return 'balance';
}

function applyCarpoolMode(value) {
  const mode = normalizeCarpoolMode(value);
  try {
    if (typeof document !== 'undefined' && document.getElementById) {
      const el = document.getElementById('carpoolMode');
      if (el) el.value = mode;
    }
  } catch (e) { /* ignore */ }
  return mode;
}

function emptyPlanSlot(date) {
  return {
    date: isPlanYmd(date) ? date : '',
    cars: {},
    children: {},
    result: null,
    sessionCommit: null,
    dispatchCommit: null,
    carpoolMode: 'balance'
  };
}

function isResultShown() {
  if (typeof document === 'undefined' || !document.getElementById) return false;
  const card = document.getElementById('resultCard');
  return !!(card && card.style && card.style.display === 'block');
}

function captureLiveResult() {
  if (!isResultShown()) return null;
  let src = null;
  try {
    if (typeof currentAssignments !== 'undefined') src = currentAssignments;
  } catch (e) {
    src = null;
  }
  if (!src || typeof src !== 'object') return null;
  const assignments = {};
  Object.keys(src).forEach((name) => {
    if (!Array.isArray(src[name])) return;
    assignments[name] = src[name]
      .map((kid) => (kid && kid.id != null ? kid.id : null))
      .filter((id) => id != null);
  });
  const warnings = (typeof HaishaCarpool !== 'undefined' && HaishaCarpool && Array.isArray(HaishaCarpool.assignmentWarnings))
    ? HaishaCarpool.assignmentWarnings.slice()
    : [];
  return { assignments, warnings };
}

function readSessionCommitPack() {
  if (typeof exportPlanSessionCommits !== 'function') {
    return { sessionCommit: null, dispatchCommit: null };
  }
  const pack = exportPlanSessionCommits() || {};
  return {
    sessionCommit: pack.sessionCommit ? cloneData(pack.sessionCommit) : null,
    dispatchCommit: pack.dispatchCommit ? cloneData(pack.dispatchCommit) : null
  };
}

function writeSessionCommitPack(slot) {
  if (typeof importPlanSessionCommits !== 'function') return;
  importPlanSessionCommits({
    sessionCommit: slot && slot.sessionCommit ? slot.sessionCommit : null,
    dispatchCommit: slot && slot.dispatchCommit ? slot.dispatchCommit : null
  });
}

function applyCarDaily(car, daily) {
  const source = daily || defaultCarDaily();
  car.active = !!source.active;
  const list = Array.isArray(source.companions) ? source.companions : [];
  car.companions = list
    .map((item, idx) => normalizeCompanion(item, `cmp-${car.id}-${idx}`))
    .filter(Boolean);
  car.isEquipmentCar = !!source.isEquipmentCar;
  car.driverRole = normalizeDriverRole(typeof source.driverRole === 'string' ? source.driverRole : '');
  car.dayMode = normalizeDayMode(source.dayMode);
  car.dispatchStatus = car.dayMode;
}

function applyChildDaily(child, daily) {
  const source = daily || defaultChildDaily();
  child.active = !!source.active;
  child.dayMode = normalizeDayMode(source.dayMode);
  if (child.dayMode === 'normal' && source.meetOnSite) child.dayMode = 'direct';
  child.meetOnSite = child.dayMode === 'direct';
  child.fixedCar = typeof source.fixedCar === 'string' ? source.fixedCar : '';
  const list = Array.isArray(source.companions) ? source.companions : [];
  child.companions = child.dayMode === 'direct' || child.dayMode === 'individual'
    ? []
    : list
      .map((item, idx) => normalizeCompanion(item, `ch-cmp-${child.id}-${idx}`))
      .filter(Boolean);
  child.dispatchStatus = child.dayMode === 'individual' ? 'individual'
    : child.dayMode === 'direct' ? 'direct'
    : 'normal';
  child.status = child.dayMode === 'individual' ? 'individual'
    : child.dayMode === 'direct' ? 'direct'
    : 'attend';
}

function applySlotToLive(slot) {
  const dailyCars = slot && slot.cars ? slot.cars : {};
  const dailyChildren = slot && slot.children ? slot.children : {};
  cars.forEach((car) => applyCarDaily(car, dailyCars[String(car.id)]));
  children.forEach((child) => applyChildDaily(child, dailyChildren[String(child.id)]));
  applyCarpoolMode(slot && slot.carpoolMode);
}

function slotHasDaily(slot) {
  return !!(slot && slot.cars && Object.keys(slot.cars).length > 0);
}

function sanitizeStoredSlot(raw, fallbackDate) {
  const slot = emptyPlanSlot(fallbackDate);
  if (!raw || typeof raw !== 'object') return slot;
  slot.date = isPlanYmd(raw.date) ? raw.date : slot.date;
  if (raw.cars && typeof raw.cars === 'object' && !Array.isArray(raw.cars)) slot.cars = raw.cars;
  if (raw.children && typeof raw.children === 'object' && !Array.isArray(raw.children)) slot.children = raw.children;
  if (raw.result && typeof raw.result === 'object' && raw.result.assignments && typeof raw.result.assignments === 'object') {
    slot.result = {
      assignments: raw.result.assignments,
      warnings: Array.isArray(raw.result.warnings) ? raw.result.warnings.filter((item) => typeof item === 'string') : []
    };
  }
  if (raw.sessionCommit && typeof raw.sessionCommit === 'object' && !Array.isArray(raw.sessionCommit)) {
    slot.sessionCommit = raw.sessionCommit;
  }
  if (raw.dispatchCommit && typeof raw.dispatchCommit === 'object' && Array.isArray(raw.dispatchCommit.carIds)) {
    slot.dispatchCommit = raw.dispatchCommit;
  }
  slot.carpoolMode = normalizeCarpoolMode(raw.carpoolMode);
  return slot;
}

function snapshotLiveIntoSlot(slot) {
  cars.forEach((car) => { slot.cars[String(car.id)] = captureCarDaily(car); });
  children.forEach((child) => { slot.children[String(child.id)] = captureChildDaily(child); });
  slot.carpoolMode = getCarpoolMode();
}

function todayYmd() {
  const date = asLocalDate();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysYmd(ymd, delta) {
  const base = isPlanYmd(ymd) ? ymd : todayYmd();
  const parts = base.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  date.setDate(date.getDate() + (Number(delta) || 0));
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatPlanDateLong(ymd) {
  if (!isPlanYmd(ymd)) return '';
  const parts = ymd.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return `${parts[0]}年${date.getMonth() + 1}月${date.getDate()}日(${PLAN_WEEKDAYS[date.getDay()]})`;
}

function sessionStorageKey(ymd) {
  return isPlanYmd(ymd) ? `cp_session_${ymd}` : '';
}

function readSessionAssignments(ymd) {
  const live = planStore && planStore.sessions ? planStore.sessions[ymd] : null;
  const liveMap = live && live.result && live.result.assignments;
  if (liveMap && typeof liveMap === 'object') return liveMap;
  try {
    const raw = localStorage.getItem(sessionStorageKey(ymd));
    if (!raw) return null;
    const slot = JSON.parse(raw);
    const stored = slot && slot.result && slot.result.assignments;
    if (stored && typeof stored === 'object') return stored;
  } catch (e) { /* ignore */ }
  return null;
}

/**
 * 直近の乗車履歴を解析し、選手ごとの車両乗車回数と直前乗車車名を取得する。
 * 過去データが空でも空オブジェクトを返し、配車計算は止めない。
 */
function getRideHistoryStats(currentDateStr, maxSessions) {
  const empty = { lastCar: {}, carRideCount: {} };
  try {
    const limit = Math.max(0, parseInt(maxSessions, 10) || 0);
    const current = typeof currentDateStr === 'string' ? currentDateStr : '';
    if (!limit || !isPlanYmd(current)) return empty;
    const dates = {};
    const remember = (ymd) => {
      if (!isPlanYmd(ymd) || ymd >= current) return;
      dates[ymd] = true;
    };
    if (planStore && planStore.sessions) {
      Object.keys(planStore.sessions).forEach(remember);
    }
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key.indexOf('cp_session_') !== 0) continue;
      remember(key.slice('cp_session_'.length));
    }
    const picked = Object.keys(dates).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)).slice(0, limit);
    const lastCar = {};
    const carRideCount = {};
    picked.forEach((ymd) => {
      const assignments = readSessionAssignments(ymd);
      if (!assignments) return;
      const seen = {};
      Object.keys(assignments).forEach((carName) => {
        const ids = assignments[carName];
        if (!Array.isArray(ids) || !carName) return;
        ids.forEach((id) => {
          if (id == null || id === '') return;
          const pid = String(id);
          const mark = `${pid}\0${carName}`;
          if (seen[mark]) return;
          seen[mark] = true;
          if (!lastCar[pid]) lastCar[pid] = carName;
          if (!carRideCount[pid]) carRideCount[pid] = {};
          carRideCount[pid][carName] = (carRideCount[pid][carName] || 0) + 1;
        });
      });
    });
    return { lastCar, carRideCount };
  } catch (e) {
    return empty;
  }
}

function readStoredSession(ymd) {
  const key = sessionStorageKey(ymd);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return sanitizeStoredSlot(JSON.parse(raw), ymd);
  } catch (e) {
    return null;
  }
}

function persistPlanStore() {
  if (!planStore || !planStore.sessions) return;
  const dates = Object.keys(planStore.sessions).filter(isPlanYmd).sort();
  localStorage.setItem(PLAN_INDEX_KEY, JSON.stringify({
    version: 2,
    active: planStore.active,
    dates: dates
  }));
  dates.forEach((ymd) => {
    const slot = planStore.sessions[ymd];
    slot.date = ymd;
    localStorage.setItem(sessionStorageKey(ymd), JSON.stringify(slot));
  });
}

function clearPlanStorage() {
  let dates = [];
  try {
    const raw = JSON.parse(localStorage.getItem(PLAN_INDEX_KEY) || 'null');
    if (raw && Array.isArray(raw.dates)) dates = raw.dates;
  } catch (e) { /* ignore */ }
  dates.forEach((ymd) => {
    const key = sessionStorageKey(ymd);
    if (key) {
      try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
    }
  });
  try { localStorage.removeItem(PLAN_INDEX_KEY); } catch (e) { /* ignore */ }
  try { localStorage.removeItem(PLAN_SLOTS_KEY); } catch (e) { /* ignore */ }
}

function readPlanIndex() {
  let stored = null;
  try {
    const raw = localStorage.getItem(PLAN_INDEX_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch (e) {
    stored = null;
  }
  if (!stored || typeof stored !== 'object' || !Array.isArray(stored.dates)) return null;
  const sessions = {};
  stored.dates.forEach((ymd) => {
    if (!isPlanYmd(ymd)) return;
    const slot = readStoredSession(ymd);
    if (slot) sessions[ymd] = slot;
  });
  const active = isPlanYmd(stored.active) && sessions[stored.active] ? stored.active : '';
  if (!active && !Object.keys(sessions).length) return null;
  return {
    version: 2,
    active: active || Object.keys(sessions).sort()[0],
    sessions: sessions
  };
}

function sessionsFromWeekendSlots(stored) {
  const dates = weekendDates();
  const sessions = {};
  ['sat', 'sun'].forEach((slotId) => {
    const raw = stored.slots[slotId];
    const fallback = dates[slotId];
    const slot = sanitizeStoredSlot(raw, fallback);
    if (!isPlanYmd(slot.date)) slot.date = fallback;
    const ymd = slot.date;
    const existing = sessions[ymd];
    const prefer = stored.active === slotId || (!slotHasDaily(existing) && slotHasDaily(slot));
    if (!existing || prefer) sessions[ymd] = slot;
  });
  const activeId = stored.active === 'sun' ? 'sun' : 'sat';
  const activeRaw = stored.slots[activeId];
  const activeDate = activeRaw && isPlanYmd(activeRaw.date) ? activeRaw.date : dates[activeId];
  return {
    version: 2,
    active: sessions[activeDate] ? activeDate : (Object.keys(sessions).sort()[0] || dates.sat),
    sessions: sessions
  };
}

function readLegacyWeekendStore() {
  let stored = null;
  try {
    const raw = localStorage.getItem(PLAN_SLOTS_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch (e) {
    stored = null;
  }
  if (!stored || typeof stored !== 'object' || !stored.slots || typeof stored.slots !== 'object') return null;
  return sessionsFromWeekendSlots(stored);
}

function activateLoadedStore() {
  const slot = planStore.sessions[planStore.active];
  if (slot && slotHasDaily(slot)) applySlotToLive(slot);
}

function ensurePlanStore() {
  if (planStore && planStore.sessions && isPlanYmd(planStore.active) && planStore.sessions[planStore.active]) {
    return planStore;
  }
  const indexed = readPlanIndex();
  if (indexed) {
    planStore = indexed;
    activateLoadedStore();
    return planStore;
  }
  const legacy = readLegacyWeekendStore();
  if (legacy) {
    planStore = legacy;
    activateLoadedStore();
    try {
      persistPlanStore();
      localStorage.removeItem(PLAN_SLOTS_KEY);
    } catch (e) { /* ignore */ }
    return planStore;
  }
  const today = todayYmd();
  planStore = {
    version: 2,
    active: today,
    sessions: { [today]: emptyPlanSlot(today) }
  };
  snapshotLiveIntoSlot(planStore.sessions[today]);
  try { persistPlanStore(); } catch (e) { /* ignore */ }
  return planStore;
}

function ensurePlanSlots() {
  return ensurePlanStore();
}

function captureActiveSlot() {
  ensurePlanStore();
  const slot = planStore.sessions[planStore.active];
  snapshotLiveIntoSlot(slot);
  if (isResultShown()) slot.result = captureLiveResult();
  else if (planResultDirty) slot.result = null;
  planResultDirty = false;
  const commits = readSessionCommitPack();
  slot.sessionCommit = commits.sessionCommit;
  slot.dispatchCommit = commits.dispatchCommit;
}

function markPlanResultCleared() {
  planResultDirty = true;
}

function getActivePlanDateLabel() {
  ensurePlanStore();
  return formatPlanDateLabel(planStore.active);
}

function getActivePlanResult() {
  ensurePlanStore();
  const slot = planStore.sessions[planStore.active];
  return slot && slot.result ? slot.result : null;
}

function planResultHeading() {
  const label = getActivePlanDateLabel();
  return label ? `${label}の配車結果` : '本日の配車結果';
}

function getPlanSlotView() {
  ensurePlanStore();
  const date = planStore.active;
  const label = formatPlanDateLabel(date);
  return {
    date: date,
    label: label,
    longLabel: formatPlanDateLong(date),
    panelTitle: label ? `${label}の車` : '本日の車',
    resultHeading: planResultHeading()
  };
}

function showPlanDate(ymd) {
  writeSessionCommitPack(planStore.sessions[ymd]);
  if (typeof openChildCompanionEditors !== 'undefined' && openChildCompanionEditors.clear) {
    openChildCompanionEditors.clear();
  }
  if (typeof clearCarpoolDiagnosis === 'function') clearCarpoolDiagnosis();
  const result = planStore.sessions[ymd] && planStore.sessions[ymd].result;
  if (typeof restoreDisplayedPlan === 'function') restoreDisplayedPlan(result);
  else markPlanResultCleared();
  saveData();
  if (typeof renderCars === 'function') renderCars();
  if (typeof renderChildren === 'function') renderChildren();
  if (typeof updateStatusBar === 'function') updateStatusBar();
}

function goToPlanDate(value) {
  const ymd = typeof value === 'string' ? value.trim() : '';
  if (!isPlanYmd(ymd)) return;
  ensurePlanStore();
  if (planStore.active === ymd && planStore.sessions[ymd]) return;
  captureActiveSlot();
  if (!planStore.sessions[ymd]) {
    planStore.sessions[ymd] = emptyPlanSlot(ymd);
    planStore.active = ymd;
    applySlotToLive(planStore.sessions[ymd]);
  } else {
    planStore.active = ymd;
    applySlotToLive(planStore.sessions[ymd]);
  }
  showPlanDate(ymd);
}

function shiftPlanDate(delta) {
  ensurePlanStore();
  goToPlanDate(addDaysYmd(planStore.active, delta));
}

function goToPlanToday() {
  goToPlanDate(todayYmd());
}

function switchPlanSlot(slotId) {
  const dates = weekendDates();
  if (slotId === 'sun') goToPlanDate(dates.sun);
  else if (slotId === 'sat') goToPlanDate(dates.sat);
}

function setActivePlanDate(value) {
  goToPlanDate(value);
}

function storageValueHasData(raw) {
  if (raw == null) return false;
  const text = String(raw).trim();
  return text !== '' && text !== 'null' && text !== '[]' && text !== '{}';
}

function hasExistingProductData() {
  try {
    const named = ['cp_cars', 'cp_children', 'cp_plan_sessions', 'cp_day_slots', 'cp_avoid_pairs'];
    for (let i = 0; i < named.length; i++) {
      if (storageValueHasData(localStorage.getItem(named[i]))) return true;
    }
    const total = localStorage.length || 0;
    for (let i = 0; i < total; i++) {
      const key = localStorage.key(i);
      if (key && key.indexOf('cp_session_') === 0 && storageValueHasData(localStorage.getItem(key))) return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}

function grantLegacyProIfExistingData() {
  try {
    if (localStorage.getItem('kurumawari_legacy_checked') === 'true') return;
    if (hasExistingProductData()) localStorage.setItem('kurumawari_legacy_pro_unlocked', 'true');
    localStorage.setItem('kurumawari_legacy_checked', 'true');
  } catch (e) { /* ignore */ }
}

const SAMPLE_MODE_KEY = 'kurumawari_is_sample_mode';

function isSampleMode() {
  try {
    return localStorage.getItem(SAMPLE_MODE_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

function setSampleMode(on) {
  try {
    if (on) localStorage.setItem(SAMPLE_MODE_KEY, 'true');
    else localStorage.removeItem(SAMPLE_MODE_KEY);
  } catch (e) { /* ignore */ }
}

function noteRosterEdited() {
  if (isSampleMode()) setSampleMode(false);
  if (typeof HaishaBilling !== 'undefined' && HaishaBilling.refreshWelcome) HaishaBilling.refreshWelcome();
}

function namedRosterCount(list) {
  return (list || []).filter((item) => item && String(item.name || '').trim() !== '').length;
}

function isFactoryRoster() {
  const starterCars = createDefaultCars().map((car) => car.name).join('\n');
  const starterKids = createDefaultChildren().map((child) => child.name).join('\n');
  const currentCars = (typeof cars !== 'undefined' ? cars : []).map((car) => car && car.name).join('\n');
  const currentKids = (typeof children !== 'undefined' ? children : []).map((child) => child && child.name).join('\n');
  return currentCars === starterCars && currentKids === starterKids;
}

function rosterIsUnregistered() {
  if (isSampleMode()) return false;
  if (namedRosterCount(cars) === 0 && namedRosterCount(children) === 0) return true;
  return isFactoryRoster();
}

function createSampleRoster() {
  const carsOut = [
    { id: 9201, name: '青木号', capacity: 5, active: true, companions: [], isEquipmentCar: false, driverRole: '父', dayMode: 'normal' },
    { id: 9202, name: '田村号', capacity: 4, active: true, companions: [], isEquipmentCar: false, driverRole: '母', dayMode: 'normal' },
    { id: 9203, name: '森号', capacity: 4, active: true, companions: [], isEquipmentCar: false, driverRole: '父', dayMode: 'normal' }
  ];
  const childrenOut = [
    { id: 9101, name: '青木 そうた', grade: 6, pos: '捕手', parentCar: '青木号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9102, name: '青木 けんと', grade: 3, pos: '外野', parentCar: '青木号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [{ id: 'sample-kyodai', label: '兄' }], lastCar: '', rideHistory: {} },
    { id: 9103, name: '田村 はると', grade: 5, pos: '内野', parentCar: '田村号', fixedCar: '', motionSick: true, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9104, name: '田村 りく', grade: 2, pos: '未定', parentCar: '田村号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9105, name: '森 ゆうと', grade: 6, pos: '投手', parentCar: '森号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9106, name: '森 大和', grade: 4, pos: '外野', parentCar: '森号', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9107, name: '小林 れん', grade: 5, pos: '内野', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9108, name: '小林 こうき', grade: 4, pos: '外野', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9109, name: '藤田 しゅん', grade: 3, pos: '捕手', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} },
    { id: 9110, name: '伊藤 みなと', grade: 1, pos: '未定', parentCar: '', fixedCar: '', motionSick: false, active: true, meetOnSite: false, dayMode: 'normal', companions: [], lastCar: '', rideHistory: {} }
  ];
  return {
    cars: carsOut,
    children: childrenOut,
    avoidPairs: [[9107, 9109]]
  };
}

function clearShownPlan() {
  currentAssignments = null;
  lastGeneratedPlan = '';
  if (typeof markPlanResultCleared === 'function') markPlanResultCleared();
  if (typeof document === 'undefined' || !document.getElementById) return;
  const resultCard = document.getElementById('resultCard');
  if (resultCard) resultCard.style.display = 'none';
  const resultText = document.getElementById('resultText');
  if (resultText) resultText.textContent = '';
}

function refreshRosterScreen() {
  saveData();
  if (typeof document === 'undefined' || !document.getElementById) return;
  if (typeof renderCars === 'function') renderCars();
  if (typeof renderChildren === 'function') renderChildren();
  if (typeof updateStatusBar === 'function') updateStatusBar();
  if (typeof HaishaBilling !== 'undefined' && HaishaBilling.refreshWelcome) HaishaBilling.refreshWelcome();
}

function loadSampleTeam() {
  const sample = createSampleRoster();
  cars = sample.cars.map(normalizeCar);
  children = sample.children.map(normalizeChild);
  saveAvoidPairs(sample.avoidPairs);
  setSampleMode(true);
  clearShownPlan();
  refreshRosterScreen();
}

function clearSampleTeam() {
  if (typeof confirm === 'function' && !confirm('サンプルの選手・車両・配慮を消して、空の名簿に戻しますか？')) return;
  cars = [];
  children = [];
  saveAvoidPairs([]);
  setSampleMode(false);
  clearShownPlan();
  refreshRosterScreen();
}

function loadData() {
  grantLegacyProIfExistingData();
  try {
    const loadedCars = JSON.parse(localStorage.getItem('cp_cars')) || createDefaultCars();
    cars = loadedCars.map(normalizeCar);
  } catch (e) {
    cars = createDefaultCars();
  }

  try {
    const loaded = JSON.parse(localStorage.getItem('cp_children')) || createDefaultChildren();
    children = loaded.map(normalizeChild);
  } catch (e) {
    children = createDefaultChildren();
  }

  // 旧 guardianRide / guardianName を companions 配列へ正規化して永続化
  let changed = false;
  children.forEach(ch => {
    if (ch.guardianRide != null || ch.guardianName != null) {
      delete ch.guardianRide;
      delete ch.guardianName;
      changed = true;
    }
    if (!Array.isArray(ch.companions)) {
      ch.companions = [];
      changed = true;
    }
  });
  if (changed) {
    try {
      localStorage.setItem('cp_children', JSON.stringify(children));
    } catch (e) { /* ignore */ }
  }
  ensurePlanSlots();
}

migrateRoleLabels();
loadData();

function saveData() {
  try {
    captureActiveSlot();
    localStorage.setItem('cp_cars', JSON.stringify(cars));
    localStorage.setItem('cp_children', JSON.stringify(children));
    persistPlanStore();
  } catch (e) {
    console.error("保存エラー:", e);
  }
}

const TUTORIAL_SEEN_KEY = 'cp_tutorial_seen';

function hasSeenTutorial() {
  try {
    return localStorage.getItem(TUTORIAL_SEEN_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function markTutorialSeen() {
  try {
    localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
  } catch (e) { /* ignore */ }
}

function manualSave() {
  saveData();
  alert("💾 現在の登録内容とチェック状態を保存しました！");
}

/**
 * 次回運用向けリセット:
 * 出欠・同乗・指定枠・車両同乗・配車結果のみクリア。
 * 選手/車両マスタと rideHistory・lastCar は保持。
 */
function resetTodaySession() {
  const label = getActivePlanDateLabel();
  const dayLabel = label || 'この日';
  const msg = `「${dayLabel}」の出欠・同乗・指定枠を初期化して、次の配車を開始しますか？\nほかの日の配車はそのまま残ります。\n（選手・車両リストと配車履歴は消えません）`;
  if (!confirm(msg)) return;

  cars.forEach(c => {
    c.active = true;
    c.dayMode = 'normal';
    c.companions = [];
    c.isEquipmentCar = false; // 道具車は週ごとに変わるため毎回クリア
  });

  children.forEach(c => {
    // 既存の初期状態に合わせ、全員「乗車」に戻す（マスタ情報は触らない）
    c.active = true;
    c.meetOnSite = false;
    c.dayMode = 'normal';
    c.companions = [];
    c.fixedCar = '';
  });

  if (typeof openChildCompanionEditors !== 'undefined' && openChildCompanionEditors.clear) {
    openChildCompanionEditors.clear();
  }

  currentAssignments = null;
  lastGeneratedPlan = '';
  markPlanResultCleared();
  if (typeof clearLastSessionCommit === 'function') clearLastSessionCommit();
  const resultCard = document.getElementById('resultCard');
  if (resultCard) resultCard.style.display = 'none';
  const resultText = document.getElementById('resultText');
  if (resultText) resultText.textContent = '';
  if (typeof clearCarpoolDiagnosis === 'function') clearCarpoolDiagnosis();

  saveData();
  renderCars();
  renderChildren();
  updateStatusBar();
}

/** @deprecated 互換: 旧「出欠チェック全解除」→ 本日リセットへ誘導 */
function clearAllChecks() {
  resetTodaySession();
}

function resetAllData() {
  if (confirm("登録した車・子供・履歴データをすべて初期状態に消去しますか？")) {
    if (typeof clearLastSessionCommit === 'function') clearLastSessionCommit();
    try { sessionStorage.removeItem('cp_lastSessionCommit'); } catch (e) { /* ignore */ }
    localStorage.clear();
    location.reload();
  }
}

function isBackupCar(car) {
  return !!car && typeof car === 'object' && typeof car.name === 'string' && car.name.trim() !== '' && car.id != null;
}

function isBackupChild(child) {
  return !!child && typeof child === 'object' && typeof child.name === 'string' && child.name.trim() !== '' && child.id != null;
}

function buildBackupPayload() {
  captureActiveSlot();
  return {
    version: 4,
    exportedAt: new Date().toISOString(),
    cars: cars,
    children: children,
    planSessions: cloneData(planStore),
    positionRoles: getPositionRoles()
  };
}

/** iOS Safari でも動くクリップボード書き込み（Clipboard API → execCommand フォールバック） */
function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).catch(() => copyTextFallback(text));
  }
  return Promise.resolve().then(() => copyTextFallback(text));
}

function copyTextFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:none;opacity:0;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (e) {
    ok = false;
  }
  document.body.removeChild(ta);
  if (!ok) throw new Error('clipboard copy failed');
}

function isShareCanceledError(err) {
  if (!err) return false;
  if (err.name === 'AbortError') return true;
  const msg = String(err.message || err.errorMessage || err);
  return /cancel/i.test(msg);
}

/**
 * 配車表テキスト共有（クリップボード退避 → Capacitor Share → Web Share → alert）
 * Capacitor ネイティブ: window.Capacitor.Plugins.Share
 */
async function shareDispatchText(text) {
  const payload = text == null ? '' : String(text);

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(payload);
    } else {
      copyTextFallback(payload);
    }
  } catch (e) {
    try {
      copyTextFallback(payload);
    } catch (fallbackErr) {
      console.error('clipboard copy failed before share:', fallbackErr);
    }
  }

  const shareOpts = {
    title: '配車表',
    text: payload,
    dialogTitle: '配車表を共有'
  };

  const CapShare = (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins)
    ? window.Capacitor.Plugins.Share
    : null;

  if (CapShare && typeof CapShare.share === 'function') {
    try {
      await CapShare.share(shareOpts);
      return;
    } catch (err) {
      if (isShareCanceledError(err)) return;
      console.error('Capacitor Share error:', err);
    }
  }

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: shareOpts.title,
        text: shareOpts.text
      });
      return;
    } catch (err) {
      if (isShareCanceledError(err)) return;
      console.error('navigator.share error:', err);
    }
  }

  alert('クリップボードにコピーしました');
}

function copyBackupData() {
  const payload = JSON.stringify(buildBackupPayload(), null, 2);
  copyTextToClipboard(payload).then(() => {
    alert('バックアップ用テキストをコピーしました！LINEの自分用トークやメモ帳に貼り付けて保管してください');
  }).catch(() => {
    alert('コピーに失敗しました。ブラウザの権限を確認するか、別のブラウザでお試しください。');
  });
}

function restoreBackupData(text) {
  const raw = (text || '').trim();
  if (!raw) {
    alert('退避テキストを貼り付けてください。');
    return false;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    alert('退避テキストの形式が正しくありません。コピーしたデータをそのまま貼り付けてください。');
    return false;
  }

  if (
    !data ||
    typeof data !== 'object' ||
    !Array.isArray(data.cars) ||
    !Array.isArray(data.children) ||
    !data.cars.every(isBackupCar) ||
    !data.children.every(isBackupChild)
  ) {
    alert('退避テキストの形式が正しくありません。コピーしたデータをそのまま貼り付けてください。');
    return false;
  }

  if (typeof confirm === 'function' && !confirm('現在のデータを退避テキストの内容で上書きします。よろしいですか？')) {
    return false;
  }

  cars = data.cars.map(normalizeCar);
  children = data.children.map(normalizeChild);
  if (Array.isArray(data.positionRoles)) savePositionRoles(data.positionRoles);
  clearPlanStorage();
  planStore = null;
  if (data.planSessions && typeof data.planSessions === 'object' && data.planSessions.sessions) {
    planStore = {
      version: 2,
      active: isPlanYmd(data.planSessions.active) ? data.planSessions.active : '',
      sessions: {}
    };
    Object.keys(data.planSessions.sessions).forEach((ymd) => {
      if (!isPlanYmd(ymd)) return;
      planStore.sessions[ymd] = sanitizeStoredSlot(data.planSessions.sessions[ymd], ymd);
    });
    if (!planStore.active || !planStore.sessions[planStore.active]) {
      const dates = Object.keys(planStore.sessions).sort();
      planStore.active = dates[0] || todayYmd();
      if (!planStore.sessions[planStore.active]) planStore.sessions[planStore.active] = emptyPlanSlot(planStore.active);
    }
    activateLoadedStore();
  } else if (data.planSlots && typeof data.planSlots === 'object' && data.planSlots.slots) {
    try {
      localStorage.setItem(PLAN_SLOTS_KEY, JSON.stringify(data.planSlots));
    } catch (e) { /* ignore */ }
    ensurePlanStore();
  } else {
    ensurePlanStore();
  }
  currentAssignments = null;
  lastGeneratedPlan = '';
  planResultDirty = false;
  if (typeof document !== 'undefined' && document.getElementById) {
    const resultCard = document.getElementById('resultCard');
    if (resultCard) resultCard.style.display = 'none';
    const resultText = document.getElementById('resultText');
    if (resultText) resultText.textContent = '';
    saveData();
    if (typeof restoreDisplayedPlan === 'function') restoreDisplayedPlan(getActivePlanResult());
    renderCars();
    renderChildren();
    updateStatusBar();
  } else {
    saveData();
    if (typeof restoreDisplayedPlan === 'function') restoreDisplayedPlan(getActivePlanResult());
  }

  if (typeof openChildCompanionEditors !== 'undefined' && openChildCompanionEditors.clear) {
    openChildCompanionEditors.clear();
  }

  if (typeof alert === 'function') alert('データを正常に復元しました');
  noteRosterEdited();
  return true;
}

/* 一括進級機能 */
function promoteAllGrades() {
  if (confirm("全選手の学年を1つ繰り上げますか？\n（現在6年生の選手はチェックが外れて卒団扱いになります）")) {
    children.forEach(c => {
      if (c.grade < 6) {
        c.grade += 1;
      } else {
        c.active = false;
        c.meetOnSite = false;
        c.dayMode = 'normal';
        c.companions = [];
        c.fixedCar = '';
      }
    });
    saveData();
    renderCars();
    renderChildren();
    updateStatusBar();
    noteRosterEdited();
  }
}


function stripRosterListMarker(line) {
  return String(line || '').trim()
    .replace(/^(?:[0-9]{1,3}\s*[\.．\)）、]\s*|[\u2460-\u2473]\s*)/, '')
    .replace(/^[\-－*＊・]\s*/, '')
    .trim();
}

function takeParentCar(line) {
  const labeled = line.match(/(?:父|母|祖父|祖母|保護者|車)\s*[:：]\s*([^\s/／,、()（）]+)/);
  if (labeled) return { car: labeled[1], line: line.replace(labeled[0], ' ') };
  const wrapped = line.match(/[（(]\s*([^\s()（）]+号)\s*[)）]/);
  if (wrapped) return { car: wrapped[1], line: line.replace(wrapped[0], ' ') };
  const bare = line.match(/(?:^|[\s/／,、])([^\s/／,、()（）]+号)(?=$|[\s/／,、])/);
  if (bare) return { car: bare[1], line: line.replace(bare[1], ' ') };
  return { car: '', line: line };
}

function takeGrade(line) {
  const wrapped = line.match(/[（(]\s*小?\s*([1-6])\s*年(?:生)?\s*[)）]/);
  if (wrapped) return { grade: Number(wrapped[1]), line: line.replace(wrapped[0], ' ') };
  const sho = line.match(/小\s*([1-6])\s*(?:年(?:生)?)?/);
  if (sho) return { grade: Number(sho[1]), line: line.replace(sho[0], ' ') };
  const nensei = line.match(/([1-6])\s*年生/);
  if (nensei) return { grade: Number(nensei[1]), line: line.replace(nensei[0], ' ') };
  const nen = line.match(/([1-6])\s*年/);
  if (nen) return { grade: Number(nen[1]), line: line.replace(nen[0], ' ') };
  const bare = line.match(/(?:^|[\s/／])([1-6])(?=$|[\s/／])/);
  if (bare) return { grade: Number(bare[1]), line: line.replace(bare[1], ' ') };
  return { grade: '', line: line };
}

function cleanupRosterName(rest) {
  return String(rest || '')
    .replace(/[（）()]/g, ' ')
    .replace(/[/／|｜,、:：]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRosterText(text) {
  const existing = new Set();
  (Array.isArray(cars) ? cars : []).forEach((car) => {
    const name = car && String(car.name || '').trim();
    if (name) existing.add(name);
  });
  const childrenOut = [];
  const newCars = [];
  String(text || '').split(/\r?\n/).forEach((raw) => {
    let line = stripRosterListMarker(raw);
    if (!line) return;
    const carPick = takeParentCar(line);
    const gradePick = takeGrade(carPick.line);
    const name = cleanupRosterName(gradePick.line);
    if (!name) return;
    const parentCar = String(carPick.car || '').trim();
    childrenOut.push({
      name: name,
      grade: gradePick.grade === '' ? '' : gradePick.grade,
      parentCar: parentCar
    });
    if (parentCar && !existing.has(parentCar) && newCars.indexOf(parentCar) === -1) newCars.push(parentCar);
  });
  return { children: childrenOut, newCars: newCars };
}

function importRosterData(parsedData, mode) {
  const incoming = parsedData && Array.isArray(parsedData.children) ? parsedData.children : [];
  if (mode === 'replace') {
    cars = [];
    children = [];
  }

  const knownCars = new Set();
  cars.forEach((car) => {
    const name = car && String(car.name || '').trim();
    if (name) knownCars.add(name);
  });
  const carsToAdd = [];
  const queueCar = (name) => {
    const trimmed = String(name || '').trim();
    if (!trimmed || knownCars.has(trimmed) || carsToAdd.indexOf(trimmed) !== -1) return;
    carsToAdd.push(trimmed);
  };
  (parsedData && Array.isArray(parsedData.newCars) ? parsedData.newCars : []).forEach(queueCar);
  incoming.forEach((row) => queueCar(row && row.parentCar));

  let seq = Date.now();
  carsToAdd.forEach((name) => {
    cars.push(normalizeCar({
      id: seq++,
      name: name,
      capacity: 3,
      active: true,
      companions: [],
      isEquipmentCar: false,
      driverRole: '父',
      dayMode: 'normal'
    }));
    knownCars.add(name);
  });

  const knownKids = new Set();
  children.forEach((child) => {
    const name = child && String(child.name || '').trim();
    if (name) knownKids.add(name);
  });
  let addedChildren = 0;
  incoming.forEach((row) => {
    const name = String(row && row.name || '').trim();
    if (!name || knownKids.has(name)) return;
    const gradeNum = parseInt(row.grade, 10);
    children.push(normalizeChild({
      id: seq++,
      name: name,
      grade: gradeNum >= 1 && gradeNum <= 6 ? gradeNum : '',
      pos: '未定',
      parentCar: String(row.parentCar || '').trim(),
      fixedCar: '',
      motionSick: false,
      companions: [],
      active: true,
      meetOnSite: false,
      dayMode: 'normal',
      lastCar: '',
      rideHistory: {}
    }));
    knownKids.add(name);
    addedChildren += 1;
  });
  saveData();
  if (addedChildren > 0 || carsToAdd.length > 0 || mode === 'replace') noteRosterEdited();
  return { addedChildren: addedChildren, addedCars: carsToAdd.length };
}

  const HaishaData = {
    get cars() { return cars; },
    set cars(v) { cars = v; },
    get children() { return children; },
    set children(v) { children = v; },
    loadData,
    saveData,
    manualSave,
    hasSeenTutorial,
    markTutorialSeen,
    renameCar,
    renameCarCascade,
    resetTodaySession,
    clearAllChecks,
    resetAllData,
    copyBackupData,
    shareDispatchText,
    restoreBackupData,
    promoteAllGrades,
    copyTextToClipboard,
    normalizeCar,
    getDispatchPeriod,
    setDispatchPeriod,
    getCarDispatchCount,
    getActivePlanDateLabel,
    getActivePlanResult,
    planResultHeading,
    getPlanSlotView,
    goToPlanDate,
    shiftPlanDate,
    goToPlanToday,
    switchPlanSlot,
    setActivePlanDate,
    markPlanResultCleared,
    weekendDates,
    migrationSlotFor,
    getDriverRoles,
    saveDriverRoles,
    getCompanionRoles,
    saveCompanionRoles,
    resetRoleLabels,
    localDateString,
    normalizeChild,
    normalizeCompanion,
    companionsOf,
    carCompanionSeats,
    calculateCarRemainingSeats,
    companionSeatsOf,
    familySeatsOf,
    childCompanionsOf,
    childCompanionSeatsOf,
    isParticipating,
    isOnSite,
    isRiding,
    seatCost,
    formatRiderLabel,
    autoFixedLabel,
    getAttendMode,
    setAttendMode,
    getFixedRidersForCar,
    fixedSeatsUsed,
    carSeatSummary,
    canFitOnCar,
    getAvoidPairs,
    saveAvoidPairs,
    addAvoidPair,
    removeAvoidPair,
    isAvoidPair,
    newCompanionId,
    buildBackupPayload,
    parseRosterText,
    importRosterData,
    getCarpoolMode,
    applyCarpoolMode,
    normalizeCarpoolMode,
    canonicalPosition,
    getPositionRoles,
    savePositionRoles,
    addPositionRole,
    removePositionRole
  };
  global.HaishaData = HaishaData;

  Object.defineProperty(global, 'cars', {
    get() { return cars; },
    set(v) { cars = v; },
    configurable: true,
    enumerable: true
  });
  Object.defineProperty(global, 'children', {
    get() { return children; },
    set(v) { children = v; },
    configurable: true,
    enumerable: true
  });

  // 後方互換: 既存のグローバル呼び出しを維持
  global.loadData = loadData;
  global.saveData = saveData;
  global.manualSave = manualSave;
  global.hasSeenTutorial = hasSeenTutorial;
  global.markTutorialSeen = markTutorialSeen;
  global.renameCar = renameCar;
  global.renameCarCascade = renameCarCascade;
  global.resetTodaySession = resetTodaySession;
  global.clearAllChecks = clearAllChecks;
  global.resetAllData = resetAllData;
  global.copyBackupData = copyBackupData;
  global.shareDispatchText = shareDispatchText;
  global.restoreBackupData = restoreBackupData;
  global.promoteAllGrades = promoteAllGrades;
  global.copyTextToClipboard = copyTextToClipboard;
  global.copyTextFallback = copyTextFallback;
  global.normalizeCar = normalizeCar;
  global.getDispatchPeriod = getDispatchPeriod;
  global.setDispatchPeriod = setDispatchPeriod;
  global.getCarDispatchCount = getCarDispatchCount;
  global.getRideHistoryStats = getRideHistoryStats;
  global.getActivePlanDateLabel = getActivePlanDateLabel;
  global.getActivePlanResult = getActivePlanResult;
  global.planResultHeading = planResultHeading;
  global.getPlanSlotView = getPlanSlotView;
  global.goToPlanDate = goToPlanDate;
  global.shiftPlanDate = shiftPlanDate;
  global.goToPlanToday = goToPlanToday;
  global.switchPlanSlot = switchPlanSlot;
  global.setActivePlanDate = setActivePlanDate;
  global.markPlanResultCleared = markPlanResultCleared;
  global.getDriverRoles = getDriverRoles;
  global.saveDriverRoles = saveDriverRoles;
  global.getCompanionRoles = getCompanionRoles;
  global.saveCompanionRoles = saveCompanionRoles;
  global.resetRoleLabels = resetRoleLabels;
  global.localDateString = localDateString;
  global.normalizeChild = normalizeChild;
  global.normalizeCompanion = normalizeCompanion;
  global.normalizeChildCompanions = normalizeChildCompanions;
  global.companionsOf = companionsOf;
  global.carCompanionSeats = carCompanionSeats;
  global.calculateCarRemainingSeats = calculateCarRemainingSeats;
  global.companionSeatsOf = companionSeatsOf;
  global.familySeatsOf = familySeatsOf;
  global.childCompanionsOf = childCompanionsOf;
  global.childCompanionSeatsOf = childCompanionSeatsOf;
  global.isParticipating = isParticipating;
  global.isOnSite = isOnSite;
  global.isHoldKid = isHoldKid;
  global.isRiding = isRiding;
  global.childDayMode = childDayMode;
  global.carDayMode = carDayMode;
  global.isPoolCar = isPoolCar;
  global.isDirectCar = isDirectCar;
  global.isHoldCar = isHoldCar;
  global.isChildOfCar = isChildOfCar;
  global.applyFamilyIndividual = applyFamilyIndividual;
  global.excludePlayersOfIndividualCars = excludePlayersOfIndividualCars;
  global.needsPoolSeat = needsPoolSeat;
  global.seatCost = seatCost;
  global.formatRiderLabel = formatRiderLabel;
  global.autoFixedLabel = autoFixedLabel;
  global.getAttendMode = getAttendMode;
  global.setAttendMode = setAttendMode;
  global.hasExistingProductData = hasExistingProductData;
  global.grantLegacyProIfExistingData = grantLegacyProIfExistingData;
  global.isSampleMode = isSampleMode;
  global.rosterIsUnregistered = rosterIsUnregistered;
  global.createSampleRoster = createSampleRoster;
  global.loadSampleTeam = loadSampleTeam;
  global.clearSampleTeam = clearSampleTeam;
  global.noteRosterEdited = noteRosterEdited;
  global.applyChildDaily = applyChildDaily;
  global.applyCarDaily = applyCarDaily;
  global.getFixedRidersForCar = getFixedRidersForCar;
  global.fixedSeatsUsed = fixedSeatsUsed;
  global.ridersCountedForCar = ridersCountedForCar;
  global.carSeatSummary = carSeatSummary;
  global.canFitOnCar = canFitOnCar;
  global.getAvoidPairs = getAvoidPairs;
  global.saveAvoidPairs = saveAvoidPairs;
  global.addAvoidPair = addAvoidPair;
  global.removeAvoidPair = removeAvoidPair;
  global.isAvoidPair = isAvoidPair;
  global.newCompanionId = newCompanionId;
  global.buildBackupPayload = buildBackupPayload;
  global.isBackupCar = isBackupCar;
  global.isBackupChild = isBackupChild;
  global.createDefaultCars = createDefaultCars;
  global.createDefaultChildren = createDefaultChildren;
  global.parseRosterText = parseRosterText;
  global.importRosterData = importRosterData;
  global.getCarpoolMode = getCarpoolMode;
  global.applyCarpoolMode = applyCarpoolMode;
  global.normalizeCarpoolMode = normalizeCarpoolMode;
  global.canonicalPosition = canonicalPosition;
  global.getPositionRoles = getPositionRoles;
  global.savePositionRoles = savePositionRoles;
  global.addPositionRole = addPositionRole;
  global.removePositionRole = removePositionRole;

})(typeof window !== 'undefined' ? window : globalThis);

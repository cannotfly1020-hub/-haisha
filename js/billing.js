(function (global) {
const API_KEY = 'appl_OCqSPVcBonpdtQtyLSuxTapqxXJ';
const PRODUCT_ID = 'kurumawari_pro_lifetime';
const ENTITLEMENT_ID = 'pro';
const LEGACY_KEY = 'kurumawari_legacy_pro_unlocked';
const TRIAL_KEY = 'kurumawari_free_trial_used';
const FALLBACK_PRICE = '¥500';

let purchasesPlugin = null;
let configured = false;
let storePro = false;
let priceString = FALLBACK_PRICE;
let lifetimePackage = null;
let storeProduct = null;

function isIosApp() {
  try {
    const cap = global.Capacitor;
    return !!(cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
  } catch (e) {
    return false;
  }
}

function isLegacyPro() {
  try {
    return localStorage.getItem(LEGACY_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

function trialUsed() {
  try {
    return localStorage.getItem(TRIAL_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

function isPro() {
  return isLegacyPro() || storePro;
}

function shouldMeter() {
  return isIosApp() && !isPro();
}

function resultCardOpen() {
  const card = document.getElementById('resultCard');
  return !!(card && card.style && card.style.display === 'block');
}

function getPurchases() {
  if (purchasesPlugin) return purchasesPlugin;
  try {
    const cap = global.Capacitor;
    if (!cap || typeof cap.registerPlugin !== 'function') return null;
    purchasesPlugin = cap.registerPlugin('Purchases');
    return purchasesPlugin;
  } catch (e) {
    return null;
  }
}

function customerOf(result) {
  if (!result) return null;
  return result.customerInfo || result;
}

function offeringsOf(result) {
  if (!result) return null;
  if (result.current || result.all) return result;
  return result.offerings || null;
}

function applyCustomerInfo(info) {
  const customer = customerOf(info);
  if (!customer) return isPro();
  const active = customer.entitlements && customer.entitlements.active
    ? customer.entitlements.active[ENTITLEMENT_ID]
    : null;
  const ids = Array.isArray(customer.allPurchasedProductIdentifiers)
    ? customer.allPurchasedProductIdentifiers
    : [];
  storePro = !!active || ids.indexOf(PRODUCT_ID) !== -1;
  return isPro();
}

async function checkProStatus() {
  if (isLegacyPro()) return true;
  if (!isIosApp() || !configured) return isPro();
  const Purchases = getPurchases();
  if (!Purchases || typeof Purchases.getCustomerInfo !== 'function') return isPro();
  try {
    const info = await Purchases.getCustomerInfo();
    return applyCustomerInfo(info);
  } catch (e) {
    return isPro();
  }
}

function refreshTrialNote() {
  const note = document.getElementById('trialNote');
  if (!note) return;
  const show = shouldMeter() && !isSampleMode() && !trialUsed();
  note.hidden = !show;
  if (show) note.textContent = 'あと1回無料でお試しいただけます';
}

function refreshWelcome() {
  const sample = isSampleMode();
  const card = document.getElementById('welcomeCard');
  const badge = document.getElementById('sampleBadge');
  const sampleBtn = document.getElementById('loadSampleBtn');
  if (card) card.hidden = isPro() || sample;
  if (badge) badge.hidden = !sample;
  if (sampleBtn) {
    const blank = typeof rosterIsUnregistered === 'function' && rosterIsUnregistered();
    sampleBtn.hidden = !blank;
  }
}

function refreshPlanUi() {
  refreshTrialNote();
  refreshSettingsPlan();
  refreshWelcome();
}

function refreshSettingsPlan() {
  const status = document.getElementById('planStatus');
  const openBtn = document.getElementById('openPaywallBtn');
  if (status) {
    status.hidden = !isPro();
    status.textContent = isPro() ? '無制限プランは有効です。配車と共有は何度でも使えます。' : '';
  }
  if (openBtn) openBtn.hidden = isPro();
}

function setPurchaseLabel() {
  const button = document.getElementById('purchaseProBtn');
  if (!button) return;
  button.textContent = '無制限プランを購入する（' + (priceString || FALLBACK_PRICE) + '）';
}

function markTrialUsed() {
  try {
    localStorage.setItem(TRIAL_KEY, 'true');
  } catch (e) { /* ignore */ }
}

function isSampleMode() {
  try {
    return localStorage.getItem('kurumawari_is_sample_mode') === 'true';
  } catch (e) {
    return false;
  }
}

function gateDispatch(run) {
  if (typeof run !== 'function') return;
  if (!shouldMeter() || isSampleMode()) {
    run();
    refreshPlanUi();
    return;
  }
  if (trialUsed()) {
    openPaywall();
    return;
  }
  run();
  if (resultCardOpen()) markTrialUsed();
  refreshPlanUi();
}

function openPaywall() {
  if (isPro()) return;
  const modal = document.getElementById('paywallModal');
  if (!modal) return;
  setPurchaseLabel();
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  loadOfferPrice();
}

function closePaywall() {
  const modal = document.getElementById('paywallModal');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
}

async function loadOfferPrice() {
  priceString = FALLBACK_PRICE;
  lifetimePackage = null;
  storeProduct = null;
  setPurchaseLabel();
  if (!isIosApp() || !configured) return;
  const Purchases = getPurchases();
  if (!Purchases) return;
  try {
    if (typeof Purchases.getOfferings === 'function') {
      const offerings = offeringsOf(await Purchases.getOfferings());
      const current = offerings && offerings.current;
      if (current && current.lifetime) {
        lifetimePackage = current.lifetime;
        const product = current.lifetime.product || {};
        if (product.priceString) priceString = product.priceString;
      }
    }
  } catch (e) { /* 価格はフォールバックのまま */ }
  if (!lifetimePackage && typeof Purchases.getProducts === 'function') {
    try {
      const listed = await Purchases.getProducts({ productIdentifiers: [PRODUCT_ID] });
      const products = (listed && (listed.products || listed)) || [];
      if (products[0]) {
        storeProduct = products[0];
        if (products[0].priceString) priceString = products[0].priceString;
      }
    } catch (e) { /* 価格はフォールバックのまま */ }
  }
  setPurchaseLabel();
}

function purchaseErrorText(error) {
  if (!error) return '購入を完了できませんでした。通信状況をご確認ください。';
  if (error.userCancelled || error.userCanceled) return '';
  const message = String(error.message || error.code || '');
  if (/cancel/i.test(message)) return '';
  return '購入を完了できませんでした。しばらくしてからもう一度お試しください。';
}

async function purchasePro() {
  if (isPro()) {
    closePaywall();
    refreshSettingsPlan();
    return;
  }
  if (!isIosApp() || !configured) {
    alert('無制限プランの購入は、iPhoneアプリの中で行えます。');
    return;
  }
  const Purchases = getPurchases();
  if (!Purchases) {
    alert('購入の準備ができていません。アプリを開き直してからお試しください。');
    return;
  }
  if (!lifetimePackage && !storeProduct) await loadOfferPrice();
  try {
    let result = null;
    if (lifetimePackage && typeof Purchases.purchasePackage === 'function') {
      result = await Purchases.purchasePackage({ aPackage: lifetimePackage });
    } else if (storeProduct && typeof Purchases.purchaseStoreProduct === 'function') {
      result = await Purchases.purchaseStoreProduct({ product: storeProduct });
    } else {
      alert('商品の読み込みが終わっていません。しばらくしてからもう一度お試しください。');
      return;
    }
    applyCustomerInfo(result);
    if (!storePro) await checkProStatus();
    if (isPro()) {
      closePaywall();
      refreshPlanUi();
      alert('無制限プランを購入しました。配車と共有は何度でも使えます。');
    }
  } catch (error) {
    const text = purchaseErrorText(error);
    if (text) alert(text);
  }
}

async function restorePurchases() {
  if (isLegacyPro()) {
    refreshPlanUi();
    alert('この端末の以前からのデータは、そのまま無制限で使えます。');
    return;
  }
  if (!isIosApp() || !configured) {
    alert('購入の復元は、iPhoneアプリの中で行えます。');
    return;
  }
  const Purchases = getPurchases();
  if (!Purchases || typeof Purchases.restorePurchases !== 'function') {
    alert('復元の準備ができていません。アプリを開き直してからお試しください。');
    return;
  }
  try {
    const result = await Purchases.restorePurchases();
    applyCustomerInfo(result);
    if (!storePro) await checkProStatus();
    refreshPlanUi();
    if (isPro()) {
      closePaywall();
      alert('購入を復元しました。無制限プランが有効です。');
    } else {
      alert('復元できる購入が見つかりませんでした。');
    }
  } catch (error) {
    const text = purchaseErrorText(error);
    if (text) alert(text);
  }
}

async function start() {
  refreshPlanUi();
  if (!isIosApp()) return;
  const Purchases = getPurchases();
  if (!Purchases || typeof Purchases.configure !== 'function') return;
  try {
    await Purchases.configure({ apiKey: API_KEY });
    configured = true;
    await checkProStatus();
  } catch (e) {
    configured = false;
  }
  refreshPlanUi();
}

global.HaishaBilling = {
  start,
  isPro,
  checkProStatus,
  gateDispatch,
  openPaywall,
  closePaywall,
  purchasePro,
  restorePurchases,
  refreshTrialNote,
  refreshWelcome
};
})(typeof window !== 'undefined' ? window : globalThis);

/* Storefront logic. Design team: restyle index.html and style.css freely; keep the element ids used here. */
const API_URL = 'https://script.google.com/macros/s/AKfycbzWZRB1Y9YyZZJPQ8uR5CIkUIHl6gJc_Wo2XJ8spXpgbzvoq3tSfBfCvtJKLSRC9V42/exec';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rd = n => Math.round(n * 100) / 100;
const peso = n => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2 });
const parse = r => r.text().then(t => {
  try { return JSON.parse(t); }
  catch (e) { return { ok: false, error: 'The store server sent an unexpected reply. Check that API_URL is correct and the Apps Script deployment is set to "Anyone".' }; }
});
const offline = () => ({ ok: false, error: 'Could not reach the store server. Check API_URL in app.js and your connection.' });
const api = {
  get: p => fetch(API_URL + '?' + new URLSearchParams(p)).then(parse).catch(offline),
  post: b => fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b) }).then(parse).catch(offline)
};

let products = [], cfg = {}, cat = 'All', voucher = '', fulfil = 'Pickup';
let q = { subtotal: 0, discount: 0, shipping: 0, total: 0 };
let cart = [];
try { cart = JSON.parse(localStorage.getItem('cart') || '[]'); } catch (e) { cart = []; }

const show = v => { document.querySelectorAll('.view').forEach(s => s.hidden = s.id !== v); scrollTo(0, 0); };

/* ---------- load ---------- */
async function init() {
  if (API_URL.includes('PASTE_')) { $('#grid').textContent = 'Setup needed: paste your Apps Script /exec URL into API_URL at the top of app.js.'; return; }
  const [p, c] = await Promise.all([api.get({ action: 'products' }), api.get({ action: 'config' })]);
  if (!p.ok || !c.ok) { $('#grid').textContent = 'The shop could not load: ' + (p.error || c.error); return; }
  products = p.products; cfg = c.config;
  cart = cart.filter(i => products.some(x => x.id === i.id));

  document.title = cfg.StoreName || 'Shop';
  $('#banner').textContent = cfg.BannerText || ''; $('#banner').hidden = !cfg.BannerText;
  const dates = String(cfg.PickupDates || '').split(';').map(s => s.trim()).filter(Boolean);
  $('[name=pickupDate]').innerHTML = dates.map(d => `<option>${esc(d)}</option>`).join('');
  $('#loc').textContent = 'Pick up at ' + (cfg.PickupLocation || 'our booth');
  $('[name=method]').innerHTML = String(cfg.PaymentMethods || 'GCash').split(',').map(m => `<option>${esc(m.trim())}</option>`).join('');
  $('#pay').innerHTML = `<div class="pay"><b>${esc(cfg.GCashName)}</b> · ${esc(cfg.GCashNumber)}` +
    (cfg.GCashQR ? `<img src="${esc(cfg.GCashQR)}" alt="Payment QR code">` : '') + `<p>${esc(cfg.PaymentInstructions)}</p></div>`;
  $('#foot').innerHTML = [['Facebook', cfg.Facebook], ['Instagram', cfg.Instagram]]
    .filter(l => l[1]).map(l => `<a href="${esc(l[1])}" target="_blank" rel="noopener">${l[0]}</a>`).join('');
  renderShop(); await refresh();
}

async function loadProducts() {
  const p = await api.get({ action: 'products' });
  if (p.ok) products = p.products;
  cart = cart.filter(i => products.some(x => x.id === i.id));
  renderShop(); await refresh();
}

/* ---------- catalogue ---------- */
function groups() {
  const g = {};
  products.forEach(p => {
    (g[p.name] = g[p.name] || { name: p.name, image: p.image, category: p.category, badge: p.badge, price: p.price, items: [] }).items.push(p);
  });
  return Object.values(g);
}

function renderShop() {
  const cats = ['All', ...new Set(products.map(p => p.category).filter(Boolean))];
  $('#cats').innerHTML = cats.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $('#grid').innerHTML = groups().filter(g => cat === 'All' || g.category === cat).map(g => {
    const out = g.items.every(p => p.stock < 1);
    const opts = g.items.map(p => `<option value="${esc(p.id)}" ${p.stock < 1 ? 'disabled' : ''}>${esc(p.option || 'One size')}${p.stock < 1 ? ' (sold out)' : ''}</option>`).join('');
    return `<article class="card">${g.badge ? `<span class="badge">${esc(g.badge)}</span>` : ''}
      <div class="img">${g.image ? `<img src="${esc(g.image)}" alt="${esc(g.name)}" loading="lazy">` : esc(g.name[0])}</div>
      <h3>${esc(g.name)}</h3><p>${peso(g.price)}</p>
      <select aria-label="Size">${opts}</select>
      <button class="btn add" ${out ? 'disabled' : ''}>${out ? 'Sold out' : 'Add to cart'}</button></article>`;
  }).join('') || '<p>No items in this collection yet.</p>';
}

/* ---------- cart + totals ---------- */
async function refresh() {
  localStorage.setItem('cart', JSON.stringify(cart));
  const sub = rd(cart.reduce((s, i) => s + products.find(p => p.id === i.id).price * i.qty, 0));
  const ship = fulfil === 'Delivery' ? Number(cfg.ShippingFee) || 0 : 0;
  q = { subtotal: sub, discount: 0, shipping: ship, total: rd(sub + ship) };
  $('#vmsg').textContent = '';
  if (voucher && cart.length) {
    const r = await api.post({ action: 'validateVoucher', code: voucher, items: cart, fulfillment: fulfil });
    if (r.ok) { q = r; $('#vmsg').className = 'ok'; $('#vmsg').textContent = `${r.voucher} applied: −${peso(r.discount)}`; }
    else { voucher = ''; $('#vmsg').className = 'err'; $('#vmsg').textContent = r.error; }
  }
  renderCart();
}

function renderCart() {
  $('#count').textContent = cart.reduce((s, i) => s + i.qty, 0);
  $('#lines').innerHTML = cart.length ? cart.map(i => {
    const p = products.find(x => x.id === i.id);
    return `<div class="line"><span>${esc(p.name)}${p.option ? ' (' + esc(p.option) + ')' : ''}<br><small>${peso(p.price)}</small></span>
      <span><button class="btn" data-q="-1" data-id="${esc(i.id)}" aria-label="Remove one">−</button> ${i.qty}
      <button class="btn" data-q="1" data-id="${esc(i.id)}" aria-label="Add one">+</button></span></div>`;
  }).join('') : '<p>Your cart is empty. Pick something from the shop.</p>';
  $('#co').hidden = !cart.length;
  $('#totals').innerHTML = `<div><span>Subtotal</span><span>${peso(q.subtotal)}</span></div>` +
    (q.discount ? `<div><span>Voucher</span><span>−${peso(q.discount)}</span></div>` : '') +
    (q.shipping ? `<div><span>Delivery</span><span>${peso(q.shipping)}</span></div>` : '') +
    `<div class="big"><span>Total to pay</span><span>${peso(q.total)}</span></div>`;
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const v = t.closest('[data-view]');
  if (v) { e.preventDefault(); show(v.dataset.view); }
  if (t.dataset.cat) { cat = t.dataset.cat; renderShop(); }
  if (t.classList.contains('add')) {
    const id = t.closest('.card').querySelector('select').value;
    const p = products.find(x => x.id === id), c = cart.find(i => i.id === id);
    if (c) c.qty = Math.min(c.qty + 1, p.stock); else cart.push({ id, qty: 1 });
    refresh(); t.textContent = 'Added'; setTimeout(() => t.textContent = 'Add to cart', 900);
  }
  if (t.dataset.q) {
    const c = cart.find(i => i.id === t.dataset.id), p = products.find(x => x.id === t.dataset.id);
    c.qty = Math.min(c.qty + Number(t.dataset.q), p.stock);
    cart = cart.filter(i => i.qty > 0); refresh();
  }
});

$('#vbtn').onclick = () => { voucher = $('#vcode').value.trim(); if (voucher) refresh(); };

document.querySelectorAll('[name=fulfil]').forEach(r => r.onchange = () => {
  fulfil = r.value;
  $('#pickup').hidden = fulfil !== 'Pickup';
  $('#delivery').hidden = fulfil !== 'Delivery';
  $('[name=address]').required = fulfil === 'Delivery';
  refresh();
});

/* shrink the screenshot in the browser so the upload stays small */
const resize = file => new Promise(res => {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1280 / img.width), c = document.createElement('canvas');
    c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    res(c.toDataURL('image/jpeg', 0.8).split(',')[1]);
  };
  img.src = URL.createObjectURL(file);
});

$('#co').onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(e.target), btn = $('#place');
  $('#err').textContent = ''; btn.disabled = true; btn.textContent = 'Placing order…';
  try {
    const r = await api.post({
      action: 'placeOrder',
      customer: { name: f.get('name'), email: f.get('email'), phone: f.get('phone'), address: f.get('address') },
      fulfillment: fulfil, pickupDate: f.get('pickupDate'), items: cart, voucher,
      paymentMethod: f.get('method'), referenceNo: f.get('ref'),
      proof: { mimeType: 'image/jpeg', data: await resize(f.get('proof')) },
      expectedTotal: q.total, website: f.get('website')
    });
    if (!r.ok) throw new Error(r.error);
    cart = []; voucher = ''; e.target.reset();
    $('#done').innerHTML = `<h2>Thank you!</h2><p>Your order ID is <b>${esc(r.orderId)}</b>. Keep it to track your order. We are checking your payment of ${peso(r.total)} and will email you once it is confirmed.</p><button class="btn" data-view="shop">Back to shop</button>`;
    show('done'); loadProducts();
  } catch (ex) {
    $('#err').textContent = ex.message || 'Could not place your order. Please try again.';
  } finally {
    btn.disabled = false; btn.textContent = 'Place order';
  }
};

$('#tf').onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(e.target);
  const r = await api.get({ action: 'orderStatus', orderId: f.get('id'), email: f.get('email') });
  $('#tres').innerHTML = r.ok
    ? `<p><b>${esc(r.order.orderId)}</b><br>${esc(r.order.items)}<br>Total: ${peso(r.order.total)}<br>Payment: ${esc(r.order.paymentStatus)}<br>Order: ${esc(r.order.orderStatus)}</p>`
    : `<p class="err">${esc(r.error)}</p>`;
};

init();

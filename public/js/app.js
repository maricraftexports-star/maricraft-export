let allProducts = [];
let allBlogs = [];
let currentCategory = 'all';
let currentSlideIndex = 0;
let slideInterval;
let activeQuoteProduct = { name: '', sku: '' };
let adminToken = sessionStorage.getItem('maricraft_admin_token') || '';
let allCategories = [];
//await loadCategories();

const WHATSAPP_NUMBER = '918077898463';
const BUSINESS_EMAIL = 'maricraftexports@gmail.com';

/// ================= INITIALIZATION =================
document.addEventListener('DOMContentLoaded', async () => {
  startHeroSlider();
  await loadProducts();
  await loadCategories();
  await loadBlogs();

  if (adminToken) {
    showAdminDashboard();
  }

  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    document.getElementById('navLinks').classList.toggle('open');
  });

  document.addEventListener('click', (event) => {
    const btn = event.target.closest('.quote-trigger-btn');
    if (!btn) return;

    const prod = allProducts.find(p => String(p.id) === String(btn.dataset.prodId));
    if (prod) {
      openQuoteModal(prod.name, prod.sku);
    } else {
      openQuoteModal('Custom / General Quote', 'CUSTOM');
    }
  });
});
// ================= HERO SLIDER TRANSITIONS =================
function startHeroSlider() {
  slideInterval = setInterval(() => {
    changeSlide(1);
  }, 5500);
}

function changeSlide(direction) {
  const slides = document.querySelectorAll('.hero-slider .slide');
  const dots = document.querySelectorAll('.slider-dots .dot');
  slides[currentSlideIndex].classList.remove('active');
  dots[currentSlideIndex].classList.remove('active');

  currentSlideIndex = (currentSlideIndex + direction + slides.length) % slides.length;

  slides[currentSlideIndex].classList.add('active');
  dots[currentSlideIndex].classList.add('active');
}

function goToSlide(index) {
  clearInterval(slideInterval);
  const slides = document.querySelectorAll('.hero-slider .slide');
  const dots = document.querySelectorAll('.slider-dots .dot');
  slides[currentSlideIndex].classList.remove('active');
  dots[currentSlideIndex].classList.remove('active');

  currentSlideIndex = index;
  slides[currentSlideIndex].classList.add('active');
  dots[currentSlideIndex].classList.add('active');
  startHeroSlider();
}

// ================= SPA NAVIGATION =================
function navigateTo(pageId, category = null) {
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.remove('active'));
  document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));

  const targetSection = document.getElementById(`page-${pageId}`);
  if (targetSection) targetSection.classList.add('active');

  const activeNav = document.querySelector(`.nav-link[data-page="${pageId}"]`);
  if (activeNav) activeNav.classList.add('active');

  document.getElementById('navLinks').classList.remove('open');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (pageId === 'products' && category) {
    filterProducts(category);
  }
}

// ================= PRODUCTS & CATALOGUE =================
async function loadProducts() {
  const res = await fetch('/api/products');
  allProducts = await res.json();
  renderProductsGrid();
}

function filterProducts(category) {
  currentCategory = category;
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cat === category);
  });
  renderProductsGrid();
}

function renderProductsGrid() {
  const grid = document.getElementById('productsGrid');
  const searchVal = (document.getElementById('productSearchInput')?.value || '').toLowerCase();

  const filtered = allProducts.filter(p => {
    const matchCat = currentCategory === 'all' || p.category === currentCategory;
    const matchSearch =
      p.name.toLowerCase().includes(searchVal) ||
      p.sku.toLowerCase().includes(searchVal) ||
      p.description.toLowerCase().includes(searchVal);
    return matchCat && matchSearch;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<p style="grid-column: 1/-1; text-align:center; padding: 40px; color:#666;">No products found matching your selection.</p>`;
    return;
  }

  grid.innerHTML = filtered
    .map(
      prod => `
      <div class="product-card">
        <div class="product-img">
          <span class="sku-badge">${prod.sku}</span>
          <img src="${prod.image}" alt="${prod.name}" />
        </div>
        <div class="product-info">
          <h3>${prod.name}</h3>
          <div class="product-meta">
            <span><i class="fas fa-sparkles"></i> ${prod.finish}</span>
            <span><i class="fas fa-boxes"></i> MOQ: ${prod.moq}</span>
          </div>
          <p>${prod.description}</p>
          <button
            type="button"
            class="btn btn-gold full-width quote-trigger-btn"
            data-prod-id="${escapeAttr(prod.id)}"
            >
             Get Quote
          </button>
        </div>
      </div>
    `
    )
    .join('');
}

// ================= CATEGORIES =================
async function loadCategories() {
  try {
    const res = await fetch('/api/categories');
    if (!res.ok) {
      allCategories = [];
      return;
    }
    allCategories = await res.json();
    renderHomeCategories();
    renderCategoryFilters();
    populateProductCategoryDropdown();
    renderAdminCategories();
  } catch (err) {
    console.error('Failed to load categories:', err);
  }
}

function renderHomeCategories() {
  const grid = document.getElementById('categoriesGrid');
  if (!grid) return;

  grid.innerHTML = allCategories
    .map(
      c => `
      <div class="category-card">
        <div class="category-img-wrap">
          <img src="${c.image}" alt="${c.name}" />
        </div>
        <div class="category-body">
          <h3>${c.name}</h3>
          <p>${c.description}</p>
          <button
            class="btn btn-catalogue"
            onclick="navigateTo('products', '${c.slug}')"
          >
            View Catalogue <i class="fas fa-arrow-right"></i>
          </button>
        </div>
      </div>
    `
    )
    .join('');
}

function renderCategoryFilters() {
  const bar = document.getElementById('categoryFilterTabs') || document.getElementById('categoryFilters');
  if (!bar) return;

  const allBtn = `<button class="filter-btn ${currentCategory === 'all' ? 'active' : ''}" data-cat="all" onclick="filterProducts('all')">All Products</button>`;
  const catBtns = allCategories
    .map(
      c => `<button class="filter-btn ${currentCategory === c.slug ? 'active' : ''}" data-cat="${c.slug}" onclick="filterProducts('${c.slug}')">${c.name}</button>`
    )
    .join('');

  bar.innerHTML = allBtn + catBtns;
}

function populateProductCategoryDropdown() {
  // Replace 'newProdCat' with the actual ID of your Add Product category <select>
  const select = document.getElementById('newProdCat');
  if (!select) return;

  select.innerHTML = allCategories
    .map(c => `<option value="${c.slug}">${c.name}</option>`)
    .join('');
}

function renderAdminCategories() {
  const countEl = document.getElementById('catCount');
  if (countEl) countEl.textContent = allCategories.length;

  const list = document.getElementById('adminCategoriesList');
  if (!list) return;

  list.innerHTML =
    allCategories.length === 0
      ? `<p style="color:#666;">No categories added yet.</p>`
      : allCategories
        .map(
          c => `
      <div class="admin-item-row">
        <div>
          <strong>${c.name}</strong><br/>
          <small>Slug: ${c.slug}</small>
        </div>
        <button class="btn-danger-sm" onclick="deleteCategory('${c.id}')">Remove</button>
      </div>
    `
        )
        .join('');
}
async function handleAddCategory(event) {
  event.preventDefault();

  const formData = new FormData();
  formData.append('name', document.getElementById('newCatName').value);
  formData.append('slug', document.getElementById('newCatSlug').value);
  formData.append('description', document.getElementById('newCatDesc').value);

  const imgInput = document.getElementById('newCatImg');
  if (imgInput?.files && imgInput.files.length > 0) {
    formData.append('image', imgInput.files[0]);
  }

  const res = await fetch('/api/admin/categories', {
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: formData
  });

  if (res.ok) {
    event.target.reset();
    await loadCategories();
    showToast('Category added!');
  } else {
    const err = await res.json().catch(() => ({}));
    showToast(err.error || 'Failed to add category.');
  }
}

async function deleteCategory(id) {
  if (!confirm('Delete this category?')) return;

  const res = await fetch(`/api/admin/categories/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-token': adminToken }
  });

  if (res.ok) {
    await loadCategories();
    showToast('Category deleted.');
  }
}

// ================= BLOGS =================
async function loadBlogs() {
  const res = await fetch('/api/blogs');
  allBlogs = await res.json();
  const blogGrid = document.getElementById('blogGrid');
  blogGrid.innerHTML = allBlogs
    .map(
      b => `
      <article class="blog-card">
        <img src="${b.image}" alt="${b.title}" />
        <div class="blog-body">
          <div class="blog-meta">${b.category} &bull; ${b.date}</div>
          <h3>${b.title}</h3>
          <p>${b.content}</p>
        </div>
      </article>
    `
    )
    .join('');
}

// ================= GET QUOTE MODAL & DISPATCH =================
function escapeAttr(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
function openQuoteModal(productName, productSku) {
  activeQuoteProduct = { name: productName, sku: productSku };

  const titleEl = document.getElementById('modalProductTitle');
  const skuEl = document.getElementById('modalProductSku');
  const modalEl = document.getElementById('quoteModal');

  if (titleEl) titleEl.textContent = productName;
  if (skuEl) skuEl.textContent = productSku;
  if (modalEl) modalEl.classList.add('open');
}

function closeQuoteModal() {
  const modalEl = document.getElementById('quoteModal');
  if (modalEl) modalEl.classList.remove('open');
}
async function handleQuoteSubmit(event) {
  event.preventDefault();
  const channel = event.submitter?.dataset.channel || 'email';

  const payload = {
    type: 'Product Quote',
    productName: activeQuoteProduct.name,
    productSku: activeQuoteProduct.sku,
    name: document.getElementById('qName').value.trim(),
    phone: document.getElementById('qPhone').value.trim(),
    email: document.getElementById('qEmail').value.trim(),
    quantity: document.getElementById('qQuantity').value.trim(),
    address: document.getElementById('qAddress').value.trim(),
    comments: document.getElementById('qComments').value.trim()
  };

  // Save to Node.js backend & trigger server SMTP email
  const res = await fetch('/api/inquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    const messageBody =
      `Hello MARICRAFT EXPORTS,\n` +
      `I would like a quote for:\n` +
      `• Product: ${payload.productName} (${payload.productSku})\n` +
      `• Name: ${payload.name}\n` +
      `• Phone: ${payload.phone}\n` +
      `• Email: ${payload.email}\n` +
      `• Quantity: ${payload.quantity}\n` +
      `• Address: ${payload.address}\n` +
      `• Comments: ${payload.comments || 'N/A'}`;

    if (channel === 'whatsapp') {
      const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(messageBody)}`;
      window.open(waUrl, '_blank');
      showToast('Inquiry saved & opening WhatsApp (+91-8077898463)...');
    } else {
      const mailtoUrl = `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent('Quote Request: ' + payload.productName)}&body=${encodeURIComponent(messageBody)}`;
      window.location.href = mailtoUrl;
      showToast('Quote logged & dispatched to maricraftexports@gmail.com!');
    }

    document.getElementById('quoteForm').reset();
    closeQuoteModal();
  }
}

async function handleContactSubmit(event) {
  event.preventDefault();
  const channel = event.submitter?.dataset.channel || 'email';
  const form = event.target;

  const payload = {
    type: 'General Inquiry',
    productName: 'Wholesale / Export Catalogue',
    productSku: 'GENERAL',
    name: form.name.value.trim(),
    phone: form.phone.value.trim(),
    email: form.email.value.trim(),
    quantity: form.quantity.value.trim(),
    address: form.address.value.trim(),
    comments: form.comments.value.trim()
  };

  const res = await fetch('/api/inquiries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    const text =
      `Hello MARICRAFT EXPORTS,\n` +
      `Name: ${payload.name}\nPhone: ${payload.phone}\nEmail: ${payload.email}\n` +
      `Quantity: ${payload.quantity}\nAddress: ${payload.address}\nMessage: ${payload.comments}`;

    if (channel === 'whatsapp') {
      window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`, '_blank');
      showToast('Redirecting to WhatsApp (+91-8077898463)...');
    } else {
      window.location.href = `mailto:${BUSINESS_EMAIL}?subject=${encodeURIComponent('Business Inquiry from ' + payload.name)}&body=${encodeURIComponent(text)}`;
      showToast('Inquiry sent to maricraftexports@gmail.com!');
    }
    form.reset();
  }
}

// ================= ADMIN PANEL =================
async function handleAdminLogin(event) {
  event.preventDefault();
  const username = document.getElementById('adminUser').value;
  const password = document.getElementById('adminPass').value;

  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  const data = await res.json();
  if (res.ok && data.token) {
    adminToken = data.token;
    sessionStorage.setItem('maricraft_admin_token', adminToken);
    showAdminDashboard();
    showToast('Welcome to MARICRAFT EXPORTS Admin Panel');
  } else {
    showToast('Invalid admin username or password');
  }
}

function adminLogout() {
  adminToken = '';
  sessionStorage.removeItem('maricraft_admin_token');
  document.getElementById('adminDashboard').style.display = 'none';
  document.getElementById('adminLoginBox').style.display = 'block';
}

async function showAdminDashboard() {
  document.getElementById('adminLoginBox').style.display = 'none';
  document.getElementById('adminDashboard').style.display = 'block';
  await refreshAdminData();
}

function switchAdminTab(tabName, btn) {
  document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.remove('active'));

  const targetBtn = btn || document.querySelector(`.admin-tab-btn[onclick*="'${tabName}'"]`);
  if (targetBtn) targetBtn.classList.add('active');

  const targetPanel = document.getElementById(`admin-tab-${tabName}`);
  if (targetPanel) targetPanel.classList.add('active');
}
async function refreshAdminData() {
  const inqRes = await fetch('/api/admin/inquiries', {
    headers: { 'x-admin-token': adminToken }
  });
  const inquiries = await inqRes.json();

  document.getElementById('inqCount').textContent = inquiries.length;
  document.getElementById('prodCount').textContent = allProducts.length;
  document.getElementById('blogCount').textContent = allBlogs.length;

  document.getElementById('adminInquiriesBody').innerHTML =
    inquiries.length === 0
      ? `<tr><td colspan="6" style="text-align:center;">No customer inquiries received yet.</td></tr>`
      : inquiries
        .map(
          inq => `
        <tr>
          <td><strong>${inq.id}</strong><br/><small>${inq.date}</small></td>
          <td><strong>${inq.productName}</strong><br/><small>${inq.productSku}</small></td>
          <td>${inq.name}<br/><small>${inq.phone}</small><br/><small>${inq.email}</small></td>
          <td><strong>Qty:</strong> ${inq.quantity}<br/><small>${inq.address}</small></td>
          <td>${inq.comments}</td>
          <td><button class="btn-danger-sm" onclick="deleteInquiry('${inq.id}')">Delete</button></td>
        </tr>
      `
        )
        .join('');

  document.getElementById('adminProductsList').innerHTML = allProducts
    .map(
      p => `
      <div class="admin-item-row">
        <div>
          <strong>${p.name}</strong> <small>(${p.sku})</small><br/>
          <small>Category: ${p.category} | MOQ: ${p.moq}</small>
        </div>
        <button class="btn-danger-sm" onclick="deleteProduct('${p.id}')">Remove</button>
      </div>
    `
    )
    .join('');

  document.getElementById('adminBlogsList').innerHTML = allBlogs
    .map(
      b => `
      <div class="admin-item-row">
        <div>
          <strong>${b.title}</strong><br/>
          <small>${b.category} &bull; ${b.date}</small>
        </div>
        <button class="btn-danger-sm" onclick="deleteBlog('${b.id}')">Delete</button>
      </div>
    `
    )
    .join('');
}

function fileToCompressedDataUrl(file, maxWidth = 800, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxWidth / img.width);
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function resolveImageValue(inputEl) {
  if (!inputEl) return '';
  if (inputEl.type === 'file') {
    const file = inputEl.files && inputEl.files[0];
    return file ? await fileToCompressedDataUrl(file) : '';
  }
  return inputEl.value;
}

async function handleAddProduct(event) {
  event.preventDefault();
  const image = await resolveImageValue(document.getElementById('newProdImg'));
  const body = {
    name: document.getElementById('newProdName').value,
    sku: document.getElementById('newProdSku').value,
    category: document.getElementById('newProdCat').value,
    finish: document.getElementById('newProdFinish').value,
    moq: document.getElementById('newProdMoq').value,
    image,
    description: document.getElementById('newProdDesc').value
  };

  const res = await fetch('/api/admin/products', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
    body: JSON.stringify(body)
  });

  if (res.ok) {
    event.target.reset();
    await loadProducts();
    await refreshAdminData();
    showToast('New product added to catalogue!');
  }
}

async function deleteProduct(id) {
  await fetch(`/api/admin/products/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-token': adminToken }
  });
  await loadProducts();
  await refreshAdminData();
  showToast('Product removed.');
}

async function handleAddBlog(event) {
  event.preventDefault();

  const imgInput = document.getElementById('newBlogImg');
  const formData = new FormData();

  formData.append('title', document.getElementById('newBlogTitle').value);
  formData.append('category', document.getElementById('newBlogCat').value);
  formData.append('content', document.getElementById('newBlogContent').value);

  if (imgInput?.files && imgInput.files.length > 0) {
    formData.append('image', imgInput.files[0]);
  } else if (typeof resolveImageValue === 'function') {
    const fallbackImage = await resolveImageValue(imgInput);
    if (fallbackImage) {
      formData.append('image', fallbackImage);
    }
  }

  const res = await fetch('/api/admin/blogs', {
    method: 'POST',
    headers: { 'x-admin-token': adminToken },
    body: formData
  });

  if (res.ok) {
    event.target.reset();
    await loadBlogs();
    await refreshAdminData();
    showToast('Blog article published!');
  } else {
    const err = await res.json().catch(() => ({}));
    showToast(err.error || 'Failed to publish blog article.');
  }
}

async function deleteBlog(id) {
  await fetch(`/api/admin/blogs/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-token': adminToken }
  });
  await loadBlogs();
  await refreshAdminData();
  showToast('Blog article deleted.');
}

async function deleteInquiry(id) {
  await fetch(`/api/admin/inquiries/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-token': adminToken }
  });
  await refreshAdminData();
  showToast('Inquiry deleted.');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3600);
}
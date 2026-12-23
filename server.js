
require('dotenv').config();

const express = require('express');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const cors = require('cors');
const multer = require('multer');

async function blobPut(...args) {
  const { put } = await import('@vercel/blob');
  return put(...args);
}

async function blobGet(...args) {
  const { get } = await import('@vercel/blob');
  return get(...args);
}

async function blobDel(...args) {
  const { del } = await import('@vercel/blob');
  return del(...args);
}

const app = express();
const PORT = process.env.PORT || 3000;

const DB_PATH = path.join(__dirname, 'data', 'db.json');
const DB_BLOB_PATH = 'database/db.json';

const PRIVATE_BLOB_TOKEN = process.env.BLOB_READ_WRITE_TOKEN;
const PUBLIC_BLOB_TOKEN = process.env.IMAGES_READ_WRITE_TOKEN;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Vercel filesystem is read-only, so uploads stay in memory.
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG and WEBP images are allowed.'));
    }

    cb(null, true);
  }
});

const uploadCategoryImage = imageUpload;
const uploadBlogImage = imageUpload;

function requireStorageConfig() {
  if (!PRIVATE_BLOB_TOKEN || !PUBLIC_BLOB_TOKEN) {
    throw new Error(
      'Blob configuration missing. Check BLOB_READ_WRITE_TOKEN and IMAGES_READ_WRITE_TOKEN.'
    );
  }
}

async function readDB() {
  requireStorageConfig();

  const result = await blobGet(DB_BLOB_PATH, {
    access: 'private',
    token: PRIVATE_BLOB_TOKEN,
    useCache: false
  });

  if (result && result.statusCode === 200 && result.stream) {
    const json = await new Response(result.stream).text();
    return JSON.parse(json);
  }

  // First deployment fallback.
  if (fs.existsSync(DB_PATH)) {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  }

  return {
    categories: [],
    products: [],
    blogs: [],
    inquiries: []
  };
}

async function writeDB(data) {
  requireStorageConfig();

  await blobPut(
    DB_BLOB_PATH,
    JSON.stringify(data, null, 2),
    {
      access: 'private',
      token: PRIVATE_BLOB_TOKEN,
      contentType: 'application/json',
      allowOverwrite: true
    }
  );
}

function safeFileBase(name = 'image') {
  return path.basename(name, path.extname(name))
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-') || 'image';
}

function extensionForMime(mime) {
  return {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
  }[mime] || '.jpg';
}

async function uploadPublicImage(
  buffer,
  contentType,
  originalName,
  folder
) {
  requireStorageConfig();

  const ext = extensionForMime(contentType);
  const base = safeFileBase(originalName || 'image');

  const blob = await blobPut(
    `${folder}/${Date.now()}-${base}${ext}`,
    buffer,
    {
      access: 'public',
      token: PUBLIC_BLOB_TOKEN,
      contentType,
      addRandomSuffix: true
    }
  );

  return blob.url;
}

async function resolveProductImage(image) {
  if (!image || typeof image !== 'string') return '';

  if (!image.startsWith('data:image/')) {
    return image;
  }

  const match = image.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/i
  );

  if (!match) {
    throw new Error('Product image must be JPG, PNG or WEBP.');
  }

  const contentType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');

  if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
    throw new Error('Product image is empty or larger than 5 MB.');
  }

  return uploadPublicImage(
    buffer,
    contentType,
    'product-image',
    'products'
  );
}

async function deletePublicImageIfOwned(imageUrl) {
  if (
    typeof imageUrl !== 'string' ||
    !imageUrl.includes('.public.blob.vercel-storage.com/')
  ) {
    return;
  }

  try {
    await blobDel(imageUrl, {
      token: PUBLIC_BLOB_TOKEN
    });
  } catch (err) {
    console.error('Blob image cleanup failed:', err.message);
  }
}

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'maricraftexports@gmail.com',
    pass: process.env.EMAIL_APP_PASSWORD || ''
  }
});

function requireAdmin(req, res, next) {
  if (!ADMIN_TOKEN) {
    return res.status(503).json({
      error: 'Admin authentication is not configured. Add ADMIN_TOKEN in Vercel environment variables.'
    });
  }

  if (req.headers['x-admin-token'] === ADMIN_TOKEN) {
    return next();
  }

  return res.status(401).json({
    error: 'Unauthorized admin access'
  });
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

// ================= PUBLIC API ROUTES =================

app.get('/api/categories', asyncRoute(async (req, res) => {
  const db = await readDB();
  res.json(db.categories || []);
}));

app.get('/api/products', asyncRoute(async (req, res) => {
  const db = await readDB();

  let products = db.products || [];

  const { category, search } = req.query;

  if (category && category !== 'all') {
    products = products.filter(p => p.category === category);
  }

  if (search) {
    const q = String(search).toLowerCase();

    products = products.filter(p =>
      String(p.name || '').toLowerCase().includes(q) ||
      String(p.sku || '').toLowerCase().includes(q) ||
      String(p.description || '').toLowerCase().includes(q)
    );
  }

  res.json(products);
}));

app.get('/api/blogs', asyncRoute(async (req, res) => {
  const db = await readDB();
  res.json(db.blogs || []);
}));

app.post('/api/inquiries', asyncRoute(async (req, res) => {
  const {
    type,
    productName,
    productSku,
    name,
    phone,
    email,
    quantity,
    address,
    comments
  } = req.body;

  if (!name || !phone || !email) {
    return res.status(400).json({
      error: 'Name, Phone, and Email are required.'
    });
  }

  const db = await readDB();

  db.inquiries = db.inquiries || [];

  const newInquiry = {
    id: 'INQ-' + Date.now().toString().slice(-6),
    type: type || 'Product Quote',
    productName: productName || 'General Catalogue Inquiry',
    productSku: productSku || 'N/A',
    name,
    phone,
    email,
    quantity: quantity || 'N/A',
    address: address || 'Not specified',
    comments: comments || '',
    date: new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    })
  };

  db.inquiries.unshift(newInquiry);

  await writeDB(db);

  let emailSent = false;

  if (process.env.EMAIL_APP_PASSWORD) {
    try {
      await transporter.sendMail({
        from: `"MARICRAFT EXPORTS Web" <${process.env.EMAIL_USER || 'maricraftexports@gmail.com'}>`,
        to: 'maricraftexports@gmail.com',
        replyTo: email,
        subject: `New ${newInquiry.type}: ${newInquiry.productName} (${newInquiry.name})`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;border:1px solid #d4af37;padding:20px;">
            <h2>MARICRAFT EXPORTS — New Customer Inquiry</h2>
            <p><strong>Inquiry ID:</strong> ${newInquiry.id}</p>
            <p><strong>Type:</strong> ${newInquiry.type}</p>
            <p><strong>Product:</strong> ${newInquiry.productName} (${newInquiry.productSku})</p>
            <p><strong>Customer:</strong> ${newInquiry.name}</p>
            <p><strong>Phone:</strong> ${newInquiry.phone}</p>
            <p><strong>Email:</strong> ${newInquiry.email}</p>
            <p><strong>Quantity:</strong> ${newInquiry.quantity}</p>
            <p><strong>Address:</strong> ${newInquiry.address}</p>
            <p><strong>Comments:</strong><br/>${newInquiry.comments}</p>
          </div>
        `
      });

      emailSent = true;
    } catch (err) {
      console.error('SMTP Email Error:', err.message);
    }
  }

  res.status(201).json({
    success: true,
    inquiry: newInquiry,
    emailSent
  });
}));

// ================= ADMIN API ROUTES =================

app.post(
  '/api/admin/categories',
  requireAdmin,
  uploadCategoryImage.single('image'),
  asyncRoute(async (req, res) => {
    const { name, slug, description, image } = req.body;

    if (!name) {
      return res.status(400).json({
        error: 'Category name is required.'
      });
    }

    const db = await readDB();

    db.categories = db.categories || [];

    const finalSlug = (slug || name)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    if (db.categories.some(c => c.slug === finalSlug)) {
      return res.status(400).json({
        error: 'A category with this slug already exists.'
      });
    }

    let uploadedImage = image || '';

    if (req.file) {
      uploadedImage = await uploadPublicImage(
        req.file.buffer,
        req.file.mimetype,
        req.file.originalname,
        'categories'
      );
    }

    const newCategory = {
      id: 'cat-' + Date.now(),
      name: name.trim(),
      slug: finalSlug,
      image: uploadedImage ||
        'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=800&q=80',
      description: description
        ? description.trim()
        : 'Handcrafted export-grade collection by MARICRAFT EXPORTS.'
    };

    db.categories.push(newCategory);

    await writeDB(db);

    res.status(201).json(newCategory);
  })
);

app.delete('/api/admin/categories/:id', requireAdmin, asyncRoute(async (req, res) => {
  const db = await readDB();

  db.categories = db.categories || [];

  const old = db.categories.find(
    c => String(c.id) === String(req.params.id)
  );

  db.categories = db.categories.filter(
    c => String(c.id) !== String(req.params.id)
  );

  await writeDB(db);

  if (old) {
    await deletePublicImageIfOwned(old.image);
  }

  res.json({ success: true });
}));

app.post('/api/admin/login', asyncRoute(async (req, res) => {
  const { username, password } = req.body;

  const validUser = process.env.ADMIN_USER;
  const validPass = process.env.ADMIN_PASS;

  if (!ADMIN_TOKEN || !validUser || !validPass) {
    return res.status(503).json({
      error: 'Admin credentials are not configured in environment variables.'
    });
  }

  if (username === validUser && password === validPass) {
    return res.json({
      success: true,
      token: ADMIN_TOKEN
    });
  }

  return res.status(401).json({
    error: 'Invalid admin credentials'
  });
}));

app.get('/api/admin/inquiries', requireAdmin, asyncRoute(async (req, res) => {
  const db = await readDB();
  res.json(db.inquiries || []);
}));

app.delete('/api/admin/inquiries/:id', requireAdmin, asyncRoute(async (req, res) => {
  const db = await readDB();

  db.inquiries = (db.inquiries || []).filter(
    i => String(i.id) !== String(req.params.id)
  );

  await writeDB(db);

  res.json({ success: true });
}));

app.post('/api/admin/products', requireAdmin, asyncRoute(async (req, res) => {
  const {
    name,
    sku,
    category,
    finish,
    moq,
    image,
    description
  } = req.body;

  if (!name || !category) {
    return res.status(400).json({
      error: 'Product name and category are required.'
    });
  }

  const db = await readDB();

  db.products = db.products || [];

  const imageUrl = await resolveProductImage(image);

  const newProduct = {
    id: 'prod-' + Date.now(),
    name,
    sku: sku || 'MC-' + Math.floor(1000 + Math.random() * 9000),
    category,
    finish: finish || 'Antique Brass',
    moq: moq || '10 Pieces',
    image: imageUrl ||
      'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=800&q=80',
    description: description ||
      'Handcrafted export-grade metalwork by MARICRAFT EXPORTS.'
  };

  db.products.unshift(newProduct);

  await writeDB(db);

  res.status(201).json(newProduct);
}));

app.delete('/api/admin/products/:id', requireAdmin, asyncRoute(async (req, res) => {
  const db = await readDB();

  db.products = db.products || [];

  const old = db.products.find(
    p => String(p.id) === String(req.params.id)
  );

  db.products = db.products.filter(
    p => String(p.id) !== String(req.params.id)
  );

  await writeDB(db);

  if (old) {
    await deletePublicImageIfOwned(old.image);
  }

  res.json({ success: true });
}));

app.post(
  '/api/admin/blogs',
  requireAdmin,
  uploadBlogImage.single('image'),
  asyncRoute(async (req, res) => {
    const {
      title,
      category,
      image,
      excerpt,
      content
    } = req.body;

    if (!title || !content) {
      return res.status(400).json({
        error: 'Title and content are required.'
      });
    }

    const db = await readDB();

    db.blogs = db.blogs || [];

    let uploadedImage = image || '';

    if (req.file) {
      uploadedImage = await uploadPublicImage(
        req.file.buffer,
        req.file.mimetype,
        req.file.originalname,
        'blogs'
      );
    } else if (uploadedImage.startsWith('data:image/')) {
      uploadedImage = await resolveProductImage(uploadedImage);
    }

    const newBlog = {
      id: 'blog-' + Date.now(),
      title,
      category: category || 'Craftsmanship',
      date: new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      }),
      image: uploadedImage ||
        'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=900&q=80',
      excerpt: excerpt || content.slice(0, 140) + '...',
      content
    };

    db.blogs.unshift(newBlog);

    await writeDB(db);

    res.status(201).json(newBlog);
  })
);

app.delete('/api/admin/blogs/:id', requireAdmin, asyncRoute(async (req, res) => {
  const db = await readDB();

  db.blogs = db.blogs || [];

  const old = db.blogs.find(
    b => String(b.id) === String(req.params.id)
  );

  db.blogs = db.blogs.filter(
    b => String(b.id) !== String(req.params.id)
  );

  await writeDB(db);

  if (old) {
    await deletePublicImageIfOwned(old.image);
  }

  res.json({ success: true });
}));

// ================= FRONTEND FALLBACK =================

app.get('*', (req, res) => {
  res.sendFile(
    path.join(__dirname, 'public', 'index.html')
  );
});

// ================= ERROR HANDLER =================

app.use((err, req, res, next) => {
  console.error('API Error:', err);

  if (res.headersSent) {
    return next(err);
  }

  res.status(500).json({
    error: err.message || 'Internal server error'
  });
});

app.listen(PORT, () => {
  console.log(`MARICRAFT EXPORTS server running on port ${PORT}`);
});

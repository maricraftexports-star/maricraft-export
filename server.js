require('dotenv').config();
const express = require('express');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const cors = require('cors');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'db.json');
const BLOG_UPLOAD_DIR = path.join(__dirname, 'public', 'images', 'blogs');

const CATEGORY_UPLOAD_DIR = path.join(__dirname, 'public', 'images', 'categories');
// fs.mkdirSync(CATEGORY_UPLOAD_DIR, { recursive: true });

const categoryStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, CATEGORY_UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeBase = path
      .basename(file.originalname, ext)
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-');
    cb(null, `cat-${Date.now()}-${safeBase}${ext}`);
  }
});

const uploadCategoryImage = multer({
  storage: categoryStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    cb(null, allowed.includes(file.mimetype));
  }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Ensure data directory and blog upload directory exist
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}
// fs.mkdirSync(BLOG_UPLOAD_DIR, { recursive: true });

function readDB() {
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
}

// Multer storage for blog cover image uploads
const blogStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, BLOG_UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeBase = path
      .basename(file.originalname, ext)
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-');
    cb(null, `blog-${Date.now()}-${safeBase}${ext}`);
  }
});

const uploadBlogImage = multer({
  storage: blogStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// Nodemailer SMTP Transporter for maricraftexports@gmail.com
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER || 'maricraftexports@gmail.com',
    pass: process.env.EMAIL_APP_PASSWORD || ''
  }
});

// Simple Admin Token Middleware
const ADMIN_TOKEN = 'maricraft_secret_session_token_2026';
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (token === ADMIN_TOKEN) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized admin access' });
}

// ================= PUBLIC API ROUTES =================

// Get all products (optionally filter by category or search)

app.get('/api/categories', (req, res) => {
  const db = readDB();
  res.json(db.categories || []);
});

app.get('/api/products', (req, res) => {
  const db = readDB();
  let products = db.products;
  const { category, search } = req.query;

  if (category && category !== 'all') {
    products = products.filter(p => p.category === category);
  }
  if (search) {
    const q = search.toLowerCase();
    products = products.filter(
      p =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }
  res.json(products);
});

// Get all blog posts
app.get('/api/blogs', (req, res) => {
  const db = readDB();
  res.json(db.blogs);
});

// Submit Quote or General Contact Inquiry
app.post('/api/inquiries', async (req, res) => {
  const { type, productName, productSku, name, phone, email, quantity, address, comments } = req.body;

  if (!name || !phone || !email) {
    return res.status(400).json({ error: 'Name, Phone, and Email are required.' });
  }

  const db = readDB();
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
    date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  };

  db.inquiries.unshift(newInquiry);
  writeDB(db);

  // Send Email Notification to maricraftexports@gmail.com if configured
  let emailSent = false;
  if (process.env.EMAIL_APP_PASSWORD && process.env.EMAIL_APP_PASSWORD !== 'your_16_char_gmail_app_password_here') {
    try {
      await transporter.sendMail({
        from: `"MARICRAFT EXPORTS Web" <${process.env.EMAIL_USER}>`,
        to: 'maricraftexports@gmail.com',
        replyTo: email,
        subject: `New ${newInquiry.type}: ${newInquiry.productName} (${newInquiry.name})`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; border: 1px solid #d4af37; padding: 20px;">
            <h2 style="color: #8a6d1c; border-bottom: 1px solid #eee; padding-bottom: 10px;">MARICRAFT EXPORTS — New Customer Inquiry</h2>
            <p><strong>Inquiry ID:</strong> ${newInquiry.id}</p>
            <p><strong>Type:</strong> ${newInquiry.type}</p>
            <p><strong>Product:</strong> ${newInquiry.productName} (${newInquiry.productSku})</p>
            <p><strong>Customer Name:</strong> ${newInquiry.name}</p>
            <p><strong>Phone / WhatsApp:</strong> ${newInquiry.phone}</p>
            <p><strong>Email:</strong> ${newInquiry.email}</p>
            <p><strong>Required Quantity:</strong> ${newInquiry.quantity}</p>
            <p><strong>Shipping Address:</strong> ${newInquiry.address}</p>
            <p><strong>Comments / Specifications:</strong><br/>${newInquiry.comments}</p>
            <hr style="border: none; border-top: 1px solid #eee; margin-top: 20px;" />
            <p style="font-size: 12px; color: #666;">MARICRAFT EXPORTS | WhatsApp: +91-8077898463 | Instagram: MARICRAFT exports</p>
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
});

// ================= ADMIN API ROUTES =================

app.post('/api/admin/categories', requireAdmin, uploadCategoryImage.single('image'), (req, res) => {
  const { name, slug, description, image } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Category name is required.' });
  }

  const db = readDB();
  if (!db.categories) db.categories = [];

  const finalSlug = (slug || name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (db.categories.some(c => c.slug === finalSlug)) {
    return res.status(400).json({ error: 'A category with this slug already exists.' });
  }

  const uploadedImage = req.file ? `/images/categories/${req.file.filename}` : image;

  const newCategory = {
    id: 'cat-' + Date.now(),
    name: name.trim(),
    slug: finalSlug,
    image:
      uploadedImage ||
      'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=800&q=80',
    description: description ? description.trim() : 'Handcrafted export-grade collection by MARICRAFT EXPORTS.'
  };

  db.categories.push(newCategory);
  writeDB(db);
  res.status(201).json(newCategory);
});

// app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
//   const db = readDB();
//   if (!db.categories) return res.json({ success: true });

//   const catToDelete = db.categories.find(c => c.id === req.params.id);
//   if (catToDelete && typeof catToDelete.image === 'string' && catToDelete.image.startsWith('/images/categories/')) {
//     const filePath = path.join(__dirname, 'public', catToDelete.image);
//     if (fs.existsSync(filePath)) {
//       fs.unlinkSync(filePath);
//     }
//   }

//   db.categories = db.categories.filter(c => c.id !== req.params.id);
//   writeDB(db);
//   res.json({ success: true });
// });


app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  try {
    const db = readDB();

    if (!db.categories) {
      return res.json({ success: true });
    }

    // Category delete karo, image filesystem se delete mat karo
    db.categories = db.categories.filter(
      c => c.id !== req.params.id
    );

    writeDB(db);

    res.json({ success: true });

  } catch (err) {
    console.error('Category Delete Error:', err);

    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  const validUser = process.env.ADMIN_USER || 'Admin@maricraft';
  const validPass = process.env.ADMIN_PASS || 'maricraft2003';

  if (username === validUser && password === validPass) {
    return res.json({ success: true, token: ADMIN_TOKEN });
  }
  return res.status(401).json({ error: 'Invalid admin credentials' });
});

app.get('/api/admin/inquiries', requireAdmin, (req, res) => {
  const db = readDB();
  res.json(db.inquiries);
});

app.delete('/api/admin/inquiries/:id', requireAdmin, (req, res) => {
  const db = readDB();
  db.inquiries = db.inquiries.filter(i => i.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const { name, sku, category, finish, moq, image, description } = req.body;
  if (!name || !category) {
    return res.status(400).json({ error: 'Product name and category are required.' });
  }
  const db = readDB();
  const newProduct = {
    id: 'prod-' + Date.now(),
    name,
    sku: sku || 'MC-' + Math.floor(1000 + Math.random() * 9000),
    category,
    finish: finish || 'Antique Brass',
    moq: moq || '10 Pieces',
    image:
      image ||
      'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=800&q=80',
    description: description || 'Handcrafted export-grade metalwork by MARICRAFT EXPORTS.'
  };
  db.products.unshift(newProduct);
  writeDB(db);
  res.status(201).json(newProduct);
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const db = readDB();
  db.products = db.products.filter(p => p.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

app.post('/api/admin/blogs', requireAdmin, uploadBlogImage.single('image'), (req, res) => {
  const { title, category, image, excerpt, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required.' });
  }
  const db = readDB();
  const uploadedImage = req.file ? `/images/blogs/${req.file.filename}` : image;

  const newBlog = {
    id: 'blog-' + Date.now(),
    title,
    category: category || 'Craftsmanship',
    date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
    image:
      uploadedImage ||
      'https://images.unsplash.com/photo-1513506003901-1e6a229e2d15?auto=format&fit=crop&w=900&q=80',
    excerpt: excerpt || content.slice(0, 140) + '...',
    content
  };
  db.blogs.unshift(newBlog);
  writeDB(db);
  res.status(201).json(newBlog);
});

app.delete('/api/admin/blogs/:id', requireAdmin, (req, res) => {
  const db = readDB();
  const blogToDelete = db.blogs.find(b => b.id === req.params.id);
  if (blogToDelete && typeof blogToDelete.image === 'string' && blogToDelete.image.startsWith('/images/blogs/')) {
    const filePath = path.join(__dirname, 'public', blogToDelete.image);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  db.blogs = db.blogs.filter(b => b.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

// Fallback to index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`MARICRAFT EXPORTS server running on http://localhost:${PORT}`);
});
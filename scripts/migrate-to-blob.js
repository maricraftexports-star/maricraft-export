
require('dotenv').config();

const fs = require('fs');
const path = require('path');

async function blobPut(...args) {
  const { put } = await import('@vercel/blob');
  return put(...args);
}

const ROOT = path.join(__dirname, '..');
const DB_PATH = path.join(ROOT, 'data', 'db.json');

const PRIVATE_TOKEN = process.env.BLOB_READ_WRITE_TOKEN;
const PUBLIC_TOKEN = process.env.IMAGES_READ_WRITE_TOKEN;

function checkConfig() {
  if (!PRIVATE_TOKEN || !PUBLIC_TOKEN) {
    throw new Error(
      'Missing BLOB_READ_WRITE_TOKEN or IMAGES_READ_WRITE_TOKEN in .env'
    );
  }

  if (!fs.existsSync(DB_PATH)) {
    throw new Error('data/db.json not found!');
  }
}

function getExtension(mime) {
  const extensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
  };

  return extensions[mime] || null;
}

function safeName(name) {
  return String(name || 'image')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .slice(0, 50) || 'image';
}

async function uploadImage(dataUrl, folder, name) {
  const match = dataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/i
  );

  if (!match) {
    throw new Error(`Invalid image data for ${name}`);
  }

  const mime = match[1].toLowerCase();
  const extension = getExtension(mime);

  if (!extension) {
    throw new Error(`Unsupported image type: ${mime}`);
  }

  const buffer = Buffer.from(match[2], 'base64');

  if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
    throw new Error(`Image ${name} is empty or exceeds 5 MB.`);
  }

  const filename =
    `${folder}/${Date.now()}-${safeName(name)}${extension}`;

  const result = await blobPut(filename, buffer, {
    access: 'public',
    token: PUBLIC_TOKEN,
    contentType: mime,
    addRandomSuffix: true
  });

  console.log(`Uploaded: ${name}`);

  return result.url;
}

async function migrateCollection(items, folder, label) {
  if (!Array.isArray(items)) return 0;

  let uploaded = 0;

  for (const item of items) {
    if (!item || typeof item.image !== 'string') continue;

    if (!item.image.startsWith('data:image/')) continue;

    const oldImage = item.image;

    const url = await uploadImage(
      oldImage,
      folder,
      item.name || item.title || item.id || label
    );

    item.image = url;
    uploaded++;
  }

  return uploaded;
}

async function main() {
  checkConfig();

  console.log('\nMARICRAFT EXPORTS - Blob Migration');
  console.log('-----------------------------------');

  const original = fs.readFileSync(DB_PATH, 'utf8');
  const db = JSON.parse(original);

  // Backup before changing anything.
  const backupPath = path.join(
    ROOT,
    'data',
    `db.backup-${Date.now()}.json`
  );

  fs.writeFileSync(backupPath, original);

  console.log('Database backup:', backupPath);

  let totalImages = 0;

  totalImages += await migrateCollection(
    db.categories,
    'categories',
    'category'
  );

  totalImages += await migrateCollection(
    db.products,
    'products',
    'product'
  );

  totalImages += await migrateCollection(
    db.blogs,
    'blogs',
    'blog'
  );

  console.log('\nUploading database to Private Blob...');

  const databaseResult = await blobPut(
    'database/db.json',
    JSON.stringify(db, null, 2),
    {
      access: 'private',
      token: PRIVATE_TOKEN,
      contentType: 'application/json',
      allowOverwrite: true
    }
  );

  console.log('\nMigration successful!');
  console.log('Categories:', (db.categories || []).length);
  console.log('Products:', (db.products || []).length);
  console.log('Blogs:', (db.blogs || []).length);
  console.log('Images uploaded:', totalImages);
  console.log('Private database uploaded:', databaseResult.url);
  console.log('\nOriginal local database backup preserved.');
}

main().catch(error => {
  console.error('\nMIGRATION FAILED:');
  console.error(error.message);
  process.exitCode = 1;
});

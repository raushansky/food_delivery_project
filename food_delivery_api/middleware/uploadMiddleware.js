const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadRoot = path.join(__dirname, '../uploads');
const IMAGE_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    let folder = 'documents';

    if (file.fieldname === 'profileImage' || file.fieldname === 'avatar') folder = 'users';
    if (file.fieldname === 'restaurantImage' || file.fieldname === 'logo') folder = 'restaurants';
    if (file.fieldname === 'foodImage' || file.fieldname === 'image') folder = 'foods';

    const targetDir = path.join(uploadRoot, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    cb(null, targetDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
  },
});

function imageFileFilter(req, file, callback) {
  const extension = path.extname(file.originalname || '').toLowerCase();
  if (IMAGE_TYPES.get(extension) === file.mimetype) {
    return callback(null, true);
  }
  const error = new Error('Only matching JPEG, PNG, and WebP image files are allowed');
  error.status = 400;
  return callback(error);
}

function isSupportedImageHeader(header) {
  return (header.length >= 3 &&
      header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) ||
    (header.length >= 8 &&
      header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (header.length >= 12 &&
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'WEBP');
}

async function validateImageContent(req, res, next) {
  const files = [
    ...(req.file ? [req.file] : []),
    ...(req.files ? Object.values(req.files).flat() : []),
  ];
  try {
    for (const file of files) {
      const handle = await fs.promises.open(file.path, 'r');
      let header;
      try {
        const buffer = Buffer.alloc(12);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        header = buffer.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      if (!isSupportedImageHeader(header)) {
        const error = new Error('Uploaded image content does not match an allowed image format');
        error.status = 400;
        throw error;
      }
    }
    return next();
  } catch (error) {
    try {
      await Promise.all(files.map(async (file) => {
        try {
          await fs.promises.unlink(file.path);
        } catch (unlinkError) {
          if (unlinkError.code !== 'ENOENT') {
            throw unlinkError;
          }
        }
      }));
    } catch (cleanupError) {
      return next(cleanupError);
    }
    return next(error);
  }
}

const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

module.exports = upload;
module.exports.imageFileFilter = imageFileFilter;
module.exports.validateImageContent = validateImageContent;
module.exports.isSupportedImageHeader = isSupportedImageHeader;

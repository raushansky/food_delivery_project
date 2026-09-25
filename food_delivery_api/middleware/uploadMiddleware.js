const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadRoot = path.join(__dirname, '../uploads');
const dirs = ['users', 'restaurants', 'foods', 'documents'];

dirs.forEach((dir) => {
  fs.mkdirSync(path.join(uploadRoot, dir), { recursive: true });
});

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

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

module.exports = upload;

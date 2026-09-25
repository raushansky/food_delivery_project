const fs = require('fs');
const path = require('path');
const mysql = require('mysql2');

const envCandidates = [
  path.resolve(__dirname, '..', '.env'),
  path.resolve(__dirname, '..', '..', '.env'),
  path.resolve(process.cwd(), '.env'),
];

const envPath = envCandidates.find((candidate) => fs.existsSync(candidate));
if (envPath) {
  require('dotenv').config({ path: envPath });
}

const db = mysql.createPool({
   host: process.env.DB_HOST,
port: Number(process.env.DB_PORT) || 3306,
user: process.env.DB_USER,
password: process.env.DB_PASSWORD,
database: process.env.DB_NAME || 'u205680228_mealdash',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

db.getConnection((err, connection) => {
  if (err) {
    console.error('Database connection failed:');
    console.error('code:', err.code || 'N/A');
    console.error('message:', err.message || 'No details provided');
    console.error('Please check your MySQL server is running and your DB credentials in .env are correct.');
    if (connection) connection.release();
    return;
  }

  console.log('Database connection successful');
  connection.release();
});

module.exports = db;

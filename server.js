require('dotenv').config();

const express = require('express');
const path = require('path');
const { createCorsMiddleware } = require('./food_delivery_api/config/cors');

const app = express();

// =========================
// Middleware
// =========================
app.use(createCorsMiddleware());
app.use(express.json({
  verify: (req, res, buffer) => {
    if (req.path === '/api/payments/webhook') {
      req.rawBody = Buffer.from(buffer);
    }
  },
}));
app.use(express.urlencoded({ extended: true }));

// =========================
// Static Uploads
// =========================
app.use('/uploads', express.static(path.join(__dirname, 'food_delivery_api', 'uploads')));

// =========================
// Routes
// =========================
const authRoutes = require('./food_delivery_api/routes/authRoutes');
const userRoutes = require('./food_delivery_api/routes/userRoutes');
const addressRoutes = require('./food_delivery_api/routes/addressRoutes');
const restaurantRoutes = require('./food_delivery_api/routes/restaurantRoutes');
const categoryRoutes = require('./food_delivery_api/routes/categoryRoutes');
const foodRoutes = require('./food_delivery_api/routes/foodRoutes');
const cartRoutes = require('./food_delivery_api/routes/cartRoutes');
const wishlistRoutes = require('./food_delivery_api/routes/wishlistRoutes');
const orderRoutes = require('./food_delivery_api/routes/orderRoutes');
const paymentRoutes = require('./food_delivery_api/routes/paymentRoutes');
const deliveryRoutes = require('./food_delivery_api/routes/deliveryRoutes');
const reviewRoutes = require('./food_delivery_api/routes/reviewRoutes');
const notificationRoutes = require('./food_delivery_api/routes/notificationRoutes');
const adminRoutes = require('./food_delivery_api/routes/adminRoutes');

// =========================
// API Routes
// =========================
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/restaurants', restaurantRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/foods', foodRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);

// =========================
// Home Route
// =========================
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'Food Delivery API is running',
  });
});

// =========================
// 404 Route
// =========================
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found',
  });
});

// =========================
// Error Middleware
// =========================
const errorMiddleware = require('./food_delivery_api/middleware/errorMiddleware');
app.use(errorMiddleware);

// =========================
// Start Server
// =========================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
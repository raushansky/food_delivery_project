-- ==========================================
-- FOOD DELIVERY APP DATABASE
-- ==========================================

USE `u205680228_mealdash`;

-- ==========================================
-- 1. USERS TABLE
-- ==========================================

CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,

    name VARCHAR(100) NOT NULL,

    email VARCHAR(150) NOT NULL UNIQUE,

    phone VARCHAR(20) NOT NULL UNIQUE,

    password VARCHAR(255) NOT NULL,

    role VARCHAR(30) DEFAULT 'user',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- ==========================================
-- 2. ADDRESSES TABLE
-- ==========================================

CREATE TABLE addresses (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    name VARCHAR(100) NOT NULL,

    phone VARCHAR(20) NOT NULL,

    address TEXT NOT NULL,

    city VARCHAR(100) NOT NULL,

    state VARCHAR(100) NOT NULL,

    pincode VARCHAR(10) NOT NULL,

    address_type VARCHAR(20) DEFAULT 'Home',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);


-- ==========================================
-- 3. RESTAURANTS TABLE
-- ==========================================

CREATE TABLE restaurants (
    id INT AUTO_INCREMENT PRIMARY KEY,

    name VARCHAR(150) NOT NULL,

    description TEXT,

    cuisine VARCHAR(100),

    address TEXT NOT NULL,

    city VARCHAR(100) NOT NULL,

    phone VARCHAR(20) NOT NULL,

    image VARCHAR(500),

    rating DECIMAL(2,1) DEFAULT 0.0,

    is_open BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- ==========================================
-- 4. CATEGORIES TABLE
-- ==========================================

CREATE TABLE categories (
    id INT AUTO_INCREMENT PRIMARY KEY,

    name VARCHAR(100) NOT NULL UNIQUE,

    image VARCHAR(500),

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- ==========================================
-- 5. FOODS TABLE
-- ==========================================

CREATE TABLE foods (
    id INT AUTO_INCREMENT PRIMARY KEY,

    restaurant_id INT NOT NULL,

    category_id INT NOT NULL,

    name VARCHAR(150) NOT NULL,

    description TEXT,

    price DECIMAL(10,2) NOT NULL,

    image VARCHAR(500),

    is_available BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(id)
        ON DELETE CASCADE,

    FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE CASCADE
);


-- ==========================================
-- 6. CART TABLE
-- ==========================================

CREATE TABLE cart (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    food_id INT NOT NULL,

    quantity INT DEFAULT 1,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    FOREIGN KEY (food_id)
        REFERENCES foods(id)
        ON DELETE CASCADE,

    UNIQUE KEY unique_user_food (user_id, food_id)
);


-- ==========================================
-- 7. WISHLIST TABLE
-- ==========================================

CREATE TABLE wishlist (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    food_id INT NOT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    FOREIGN KEY (food_id)
        REFERENCES foods(id)
        ON DELETE CASCADE,

    UNIQUE KEY unique_user_food (user_id, food_id)
);


-- ==========================================
-- 8. ORDERS TABLE
-- ==========================================

CREATE TABLE orders (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    address_id INT NOT NULL,

    total_amount DECIMAL(10,2) NOT NULL,

    payment_method VARCHAR(50) DEFAULT 'COD',

    payment_status VARCHAR(50) DEFAULT 'Pending',

    status VARCHAR(50) DEFAULT 'Pending',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id),

    FOREIGN KEY (address_id)
        REFERENCES addresses(id)
);


-- ==========================================
-- 9. ORDER ITEMS TABLE
-- ==========================================

CREATE TABLE order_items (
    id INT AUTO_INCREMENT PRIMARY KEY,

    order_id INT NOT NULL,

    food_id INT NOT NULL,

    food_name VARCHAR(150) NOT NULL,

    price DECIMAL(10,2) NOT NULL,

    quantity INT NOT NULL,

    total DECIMAL(10,2) NOT NULL,

    FOREIGN KEY (order_id)
        REFERENCES orders(id)
        ON DELETE CASCADE,

    FOREIGN KEY (food_id)
        REFERENCES foods(id)
);


-- ==========================================
-- 10. PAYMENTS TABLE
-- ==========================================

CREATE TABLE payments (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    order_id INT NOT NULL,

    payment_method VARCHAR(50) NOT NULL,

    amount DECIMAL(10,2) NOT NULL,

    transaction_id VARCHAR(255),

    status VARCHAR(50) DEFAULT 'Pending',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id),

    FOREIGN KEY (order_id)
        REFERENCES orders(id)
);


-- ==========================================
-- 11. DELIVERIES TABLE
-- ==========================================

CREATE TABLE deliveries (
    id INT AUTO_INCREMENT PRIMARY KEY,

    order_id INT NOT NULL,

    delivery_boy_id INT NOT NULL,

    status VARCHAR(50) DEFAULT 'Assigned',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (order_id)
        REFERENCES orders(id),

    FOREIGN KEY (delivery_boy_id)
        REFERENCES users(id)
);


-- ==========================================
-- 12. REVIEWS TABLE
-- ==========================================

CREATE TABLE reviews (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    restaurant_id INT NULL,

    food_id INT NULL,

    rating INT NOT NULL,

    comment TEXT,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    FOREIGN KEY (restaurant_id)
        REFERENCES restaurants(id)
        ON DELETE CASCADE,

    FOREIGN KEY (food_id)
        REFERENCES foods(id)
        ON DELETE CASCADE
);


-- ==========================================
-- 13. NOTIFICATIONS TABLE
-- ==========================================

CREATE TABLE notifications (
    id INT AUTO_INCREMENT PRIMARY KEY,

    user_id INT NOT NULL,

    title VARCHAR(255) NOT NULL,

    message TEXT NOT NULL,

    type VARCHAR(50) DEFAULT 'general',

    is_read BOOLEAN DEFAULT FALSE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);


-- ==========================================
-- DATABASE COMPLETED
-- ==========================================
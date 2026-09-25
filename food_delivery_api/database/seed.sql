-- ==========================================
-- FOOD DELIVERY APP SEED DATA
-- ==========================================

USE `u205680228_mealdash`;


-- ==========================================
-- 1. USERS
-- ==========================================

-- Passwords are bcrypt hashed
-- Admin password: 123456
-- User password: 123456
-- Delivery password: 123456

INSERT INTO users
(name, email, phone, password, role)
VALUES

(
    'Admin',
    'admin@gmail.com',
    '9000000001',
    '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'admin'
),

(
    'Raushan Singh',
    'raushan@gmail.com',
    '9000000002',
    '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'user'
),

(
    'Rahul Kumar',
    'rahul@gmail.com',
    '9000000003',
    '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'user'
),

(
    'Delivery Boy',
    'delivery@gmail.com',
    '9000000004',
    '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    'delivery'
);


-- ==========================================
-- 2. RESTAURANTS
-- ==========================================

INSERT INTO restaurants
(name, description, cuisine, address, city, phone, image, rating, is_open)
VALUES

(
    'Biryani House',
    'Delicious Indian Biryani and meals',
    'Indian',
    'Main Market',
    'Patna',
    '9100000001',
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0',
    4.5,
    TRUE
),

(
    'Pizza Corner',
    'Fresh and tasty pizzas',
    'Italian',
    'Station Road',
    'Patna',
    '9100000002',
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
    4.3,
    TRUE
),

(
    'Burger Point',
    'Fresh burgers and fast food',
    'Fast Food',
    'City Center',
    'Patna',
    '9100000003',
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd',
    4.2,
    TRUE
);


-- ==========================================
-- 3. CATEGORIES
-- ==========================================

INSERT INTO categories
(name, image)
VALUES

(
    'Biryani',
    'https://images.unsplash.com/photo-1563379091339-03246963d51a'
),

(
    'Pizza',
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002'
),

(
    'Burger',
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd'
),

(
    'Chinese',
    'https://images.unsplash.com/photo-1563245372-f21724e3856d'
),

(
    'Drinks',
    'https://images.unsplash.com/photo-1544145945-f90425340c7e'
),

(
    'Dessert',
    'https://images.unsplash.com/photo-1551024506-0bccd828d307'
);


-- ==========================================
-- 4. FOODS
-- ==========================================

-- Restaurant 1 = Biryani House
-- Category 1 = Biryani

INSERT INTO foods
(restaurant_id, category_id, name, description, price, image, is_available)
VALUES

(
    1,
    1,
    'Chicken Biryani',
    'Delicious chicken biryani with aromatic rice',
    199.00,
    'https://images.unsplash.com/photo-1563379091339-03246963d51a',
    TRUE
),

(
    1,
    1,
    'Mutton Biryani',
    'Special mutton biryani with rich spices',
    299.00,
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0',
    TRUE
),

(
    1,
    1,
    'Veg Biryani',
    'Fresh vegetable biryani',
    149.00,
    'https://images.unsplash.com/photo-1599043513900-ed6fe01d3833',
    TRUE
);


-- Restaurant 2 = Pizza Corner
-- Category 2 = Pizza

INSERT INTO foods
(restaurant_id, category_id, name, description, price, image, is_available)
VALUES

(
    2,
    2,
    'Margherita Pizza',
    'Classic cheese and tomato pizza',
    199.00,
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
    TRUE
),

(
    2,
    2,
    'Farmhouse Pizza',
    'Pizza loaded with fresh vegetables',
    299.00,
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38',
    TRUE
),

(
    2,
    2,
    'Paneer Pizza',
    'Delicious paneer loaded pizza',
    279.00,
    'https://images.unsplash.com/photo-1579751626657-72bc17010498',
    TRUE
);


-- Restaurant 3 = Burger Point
-- Category 3 = Burger

INSERT INTO foods
(restaurant_id, category_id, name, description, price, image, is_available)
VALUES

(
    3,
    3,
    'Chicken Burger',
    'Juicy chicken burger with fresh vegetables',
    149.00,
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd',
    TRUE
),

(
    3,
    3,
    'Cheese Burger',
    'Classic burger with melted cheese',
    129.00,
    'https://images.unsplash.com/photo-1572802419224-296b0aeee0d9',
    TRUE
),

(
    3,
    3,
    'Veg Burger',
    'Fresh and tasty vegetable burger',
    99.00,
    'https://images.unsplash.com/photo-1550547660-d9450f859349',
    TRUE
);


-- ==========================================
-- 5. SAMPLE ADDRESSES
-- ==========================================

INSERT INTO addresses
(user_id, name, phone, address, city, state, pincode, address_type)
VALUES

(
    2,
    'Raushan Singh',
    '9113133002',
    'Main Road, Near Market',
    'Patna',
    'Bihar',
    '800001',
    'Home'
),

(
    3,
    'Rahul Kumar',
    '9876543215',
    'Station Road',
    'Patna',
    'Bihar',
    '800002',
    'Home'
);


-- ==========================================
-- 6. SAMPLE REVIEWS
-- ==========================================

INSERT INTO reviews
(user_id, restaurant_id, food_id, rating, comment)
VALUES

(
    2,
    1,
    1,
    5,
    'Biryani bahut tasty thi.'
),

(
    3,
    2,
    4,
    4,
    'Pizza ka taste bahut achha tha.'
),

(
    2,
    3,
    7,
    5,
    'Burger fresh aur tasty tha.'
);


-- ==========================================
-- 7. SAMPLE NOTIFICATIONS
-- ==========================================

INSERT INTO notifications
(user_id, title, message, type, is_read)
VALUES

(
    2,
    'Welcome',
    'Welcome to our food delivery app!',
    'general',
    FALSE
),

(
    3,
    'Special Offer',
    'Get special discounts on your next order.',
    'offer',
    FALSE
);


-- ==========================================
-- SEED DATA COMPLETED
-- ==========================================
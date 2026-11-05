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
),

(
    'Chinese Wok',
    'Fresh Chinese meals and noodles',
    'Chinese',
    'Boring Road',
    'Patna',
    '9100000004',
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    4.4,
    TRUE
),

(
    'Healthy Bites',
    'Fresh salads, bowls and healthy meals',
    'Healthy',
    'Kankarbagh',
    'Patna',
    '9100000005',
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    4.6,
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
    'Healthy',
    NULL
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
),

(
    1,
    1,
    'Hyderabadi Chicken Biryani',
    'Fragrant dum biryani with tender chicken and spices',
    229.00,
    'https://images.unsplash.com/photo-1563379091339-03246963d51a',
    TRUE
),

(
    1,
    1,
    'Lucknowi Chicken Biryani',
    'Mild aromatic biryani cooked in Awadhi style',
    239.00,
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0',
    TRUE
),

(
    1,
    1,
    'Egg Biryani',
    'Spiced basmati rice served with boiled eggs',
    169.00,
    'https://images.unsplash.com/photo-1599043513900-ed6fe01d3833',
    TRUE
),

(
    1,
    1,
    'Paneer Biryani',
    'Basmati rice layered with paneer and herbs',
    189.00,
    'https://images.unsplash.com/photo-1563379091339-03246963d51a',
    TRUE
),

(
    1,
    1,
    'Chicken Tikka Biryani',
    'Smoky chicken tikka layered with spiced rice',
    259.00,
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0',
    TRUE
),

(
    1,
    1,
    'Mushroom Biryani',
    'Mushrooms cooked with basmati rice and whole spices',
    179.00,
    'https://images.unsplash.com/photo-1599043513900-ed6fe01d3833',
    TRUE
),

(
    1,
    1,
    'Keema Biryani',
    'Basmati rice cooked with spiced minced meat',
    249.00,
    'https://images.unsplash.com/photo-1589302168068-964664d93dc0',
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
),

(
    2,
    2,
    'Pepperoni Pizza',
    'Classic pizza topped with pepperoni and mozzarella',
    329.00,
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
    TRUE
),

(
    2,
    2,
    'Farmhouse Supreme Pizza',
    'Loaded pizza with capsicum, onion, corn and mushrooms',
    319.00,
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38',
    TRUE
),

(
    2,
    2,
    'Marinara Pizza',
    'Tomato, garlic, basil and olive oil on a crisp crust',
    219.00,
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
    TRUE
),

(
    2,
    2,
    'Four Cheese Pizza',
    'Mozzarella, cheddar, parmesan and blue cheese',
    349.00,
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38',
    TRUE
),

(
    2,
    2,
    'BBQ Chicken Pizza',
    'Smoky barbecue chicken with onion and mozzarella',
    359.00,
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
    TRUE
),

(
    2,
    2,
    'Corn and Cheese Pizza',
    'Sweet corn, mozzarella and creamy pizza sauce',
    239.00,
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38',
    TRUE
),

(
    2,
    2,
    'Veggie Delight Pizza',
    'Bell peppers, olives, onion and mushrooms on a cheesy crust',
    289.00,
    'https://images.unsplash.com/photo-1574071318508-1cdbab80d002',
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
),

(
    3,
    3,
    'Double Cheese Burger',
    'Double cheese with a grilled patty and house sauce',
    189.00,
    'https://images.unsplash.com/photo-1572802419224-296b0aeee0d9',
    TRUE
),

(
    3,
    3,
    'Crispy Chicken Burger',
    'Crispy fried chicken with lettuce and mayo',
    169.00,
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd',
    TRUE
),

(
    3,
    3,
    'Paneer Burger',
    'Spiced paneer patty with crunchy vegetables',
    149.00,
    'https://images.unsplash.com/photo-1550547660-d9450f859349',
    TRUE
),

(
    3,
    3,
    'BBQ Burger',
    'Grilled burger with smoky barbecue sauce',
    179.00,
    'https://images.unsplash.com/photo-1572802419224-296b0aeee0d9',
    TRUE
),

(
    3,
    3,
    'Mushroom Swiss Burger',
    'Sauteed mushrooms and Swiss-style cheese',
    199.00,
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd',
    TRUE
),

(
    3,
    3,
    'Spicy Veg Burger',
    'Spicy vegetable patty with jalapenos and chipotle sauce',
    129.00,
    'https://images.unsplash.com/photo-1550547660-d9450f859349',
    TRUE
),

(
    3,
    3,
    'Aloo Tikki Burger',
    'Crispy potato patty with lettuce and tangy sauce',
    109.00,
    'https://images.unsplash.com/photo-1550547660-d9450f859349',
    TRUE
);


-- Restaurant 4 = Chinese Wok
-- Category 4 = Chinese

INSERT INTO foods
(restaurant_id, category_id, name, description, price, image, is_available)
VALUES

(
    4,
    4,
    'Veg Hakka Noodles',
    'Stir-fried noodles with vegetables and soy sauce',
    169.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Chicken Hakka Noodles',
    'Wok-tossed noodles with chicken and vegetables',
    209.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Veg Fried Rice',
    'Fried rice with mixed vegetables and spring onion',
    159.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Chicken Fried Rice',
    'Classic wok-fried rice with chicken and egg',
    199.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Veg Manchurian',
    'Vegetable dumplings tossed in tangy Manchurian sauce',
    179.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Chilli Chicken',
    'Chicken tossed with peppers, onion and chilli sauce',
    229.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Spring Rolls',
    'Crispy rolls filled with seasoned vegetables',
    149.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Chilli Paneer',
    'Paneer cubes tossed with peppers in chilli sauce',
    199.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Schezwan Noodles',
    'Spicy noodles tossed in house-made Schezwan sauce',
    179.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
),

(
    4,
    4,
    'Chicken Momos',
    'Steamed chicken dumplings served with spicy chutney',
    189.00,
    'https://images.unsplash.com/photo-1563245372-f21724e3856d',
    TRUE
);


-- Restaurant 5 = Healthy Bites
-- Category 5 = Healthy

INSERT INTO foods
(restaurant_id, category_id, name, description, price, image, is_available)
VALUES

(
    5,
    5,
    'Grilled Chicken Salad',
    'Grilled chicken with greens and lemon dressing',
    249.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Quinoa Power Bowl',
    'Quinoa bowl with vegetables, seeds and herbs',
    229.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Paneer Protein Bowl',
    'Grilled paneer with brown rice and fresh vegetables',
    219.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Avocado Garden Salad',
    'Avocado, greens, cucumber and tomato with citrus dressing',
    259.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Grilled Fish Plate',
    'Seasoned grilled fish with vegetables and brown rice',
    299.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Sprout Salad',
    'Fresh sprouts with cucumber, tomato and lemon',
    129.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Oats Breakfast Bowl',
    'Rolled oats with fruit, nuts and low-fat yogurt',
    159.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Tofu Veggie Stir Fry',
    'Tofu and seasonal vegetables with a light soy dressing',
    199.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Chickpea Salad Bowl',
    'Chickpeas, greens and vegetables with tahini dressing',
    179.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
    TRUE
),

(
    5,
    5,
    'Brown Rice Veg Bowl',
    'Brown rice with steamed vegetables and herbs',
    189.00,
    'https://images.unsplash.com/photo-1540420773420-3366772f4999',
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
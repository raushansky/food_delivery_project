-- Customer-module schema additions. Apply after the existing auth and
-- restaurant-suborder migrations, only after an approved backup/review.
USE `u205680228_mealdash`;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'profile_image') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `profile_image` VARCHAR(500) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'account_deleted_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `account_deleted_at` DATETIME NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'addresses' AND COLUMN_NAME = 'is_default') = 0,
    'ALTER TABLE `u205680228_mealdash`.`addresses` ADD COLUMN `is_default` TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`addresses` AS address_row
INNER JOIN (
    SELECT user_id, MIN(id) AS keep_id
    FROM `u205680228_mealdash`.`addresses`
    WHERE is_default = 1
    GROUP BY user_id
    HAVING COUNT(*) > 1
) AS duplicate_defaults ON duplicate_defaults.user_id = address_row.user_id
SET address_row.is_default = 0
WHERE address_row.id <> duplicate_defaults.keep_id;

UPDATE `u205680228_mealdash`.`addresses` AS address_row
INNER JOIN (
    SELECT user_id, MIN(id) AS first_id
    FROM `u205680228_mealdash`.`addresses`
    GROUP BY user_id
    HAVING SUM(is_default) = 0
) AS missing_default ON missing_default.first_id = address_row.id
SET address_row.is_default = 1;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'addresses' AND COLUMN_NAME = 'default_user_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`addresses` ADD COLUMN `default_user_id` INT GENERATED ALWAYS AS (CASE WHEN `is_default` = 1 THEN `user_id` ELSE NULL END) STORED',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'addresses'
       AND INDEX_NAME = 'uq_addresses_one_default') = 0,
    'ALTER TABLE `u205680228_mealdash`.`addresses` ADD UNIQUE KEY `uq_addresses_one_default` (`default_user_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`banners` (
    id INT NOT NULL AUTO_INCREMENT,
    title VARCHAR(150) NOT NULL,
    image VARCHAR(500) NOT NULL,
    target_url VARCHAR(1000) NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    starts_at DATETIME NULL,
    ends_at DATETIME NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_banners_active_schedule (is_active, starts_at, ends_at, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`user_device_tokens` (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id INT NOT NULL,
    device_token VARCHAR(4096) NOT NULL,
    platform VARCHAR(16) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (token_hash),
    KEY idx_user_device_tokens_user (user_id),
    CONSTRAINT fk_user_device_tokens_user
        FOREIGN KEY (user_id)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'deliveries' AND COLUMN_NAME = 'tracking_latitude') = 0,
    'ALTER TABLE `u205680228_mealdash`.`deliveries` ADD COLUMN `tracking_latitude` DECIMAL(9,6) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'deliveries' AND COLUMN_NAME = 'tracking_longitude') = 0,
    'ALTER TABLE `u205680228_mealdash`.`deliveries` ADD COLUMN `tracking_longitude` DECIMAL(9,6) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'deliveries' AND COLUMN_NAME = 'location_updated_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`deliveries` ADD COLUMN `location_updated_at` DATETIME NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'deliveries' AND COLUMN_NAME = 'location_is_simulated') = 0,
    'ALTER TABLE `u205680228_mealdash`.`deliveries` ADD COLUMN `location_is_simulated` TINYINT(1) NOT NULL DEFAULT 1',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD COLUMN `order_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'restaurant_suborder_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD COLUMN `restaurant_suborder_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'order_item_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD COLUMN `order_item_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'is_verified_purchase') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD COLUMN `is_verified_purchase` TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews' AND COLUMN_NAME = 'review_target_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD COLUMN `review_target_id` BIGINT GENERATED ALWAYS AS (CASE WHEN `food_id` IS NULL THEN -CAST(`restaurant_id` AS SIGNED) ELSE CAST(`food_id` AS SIGNED) END) STORED',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews'
       AND INDEX_NAME = 'uq_reviews_verified_order_target') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD UNIQUE KEY `uq_reviews_verified_order_target` (`user_id`, `restaurant_suborder_id`, `review_target_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews'
       AND CONSTRAINT_NAME = 'fk_reviews_order') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD CONSTRAINT `fk_reviews_order` FOREIGN KEY (`order_id`) REFERENCES `u205680228_mealdash`.`orders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews'
       AND CONSTRAINT_NAME = 'fk_reviews_restaurant_suborder') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD CONSTRAINT `fk_reviews_restaurant_suborder` FOREIGN KEY (`restaurant_suborder_id`) REFERENCES `u205680228_mealdash`.`restaurant_suborders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'reviews'
       AND CONSTRAINT_NAME = 'fk_reviews_order_item') = 0,
    'ALTER TABLE `u205680228_mealdash`.`reviews` ADD CONSTRAINT `fk_reviews_order_item` FOREIGN KEY (`order_item_id`) REFERENCES `u205680228_mealdash`.`order_items` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`order_status_events` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT NOT NULL,
    restaurant_suborder_id INT NULL,
    delivery_id INT NULL,
    scope VARCHAR(16) NOT NULL,
    status VARCHAR(50) NOT NULL,
    actor_role VARCHAR(24) NOT NULL DEFAULT 'system',
    actor_user_id INT NULL,
    event_key VARCHAR(180) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_order_status_events_event_key (event_key),
    KEY idx_order_status_events_order_time (order_id, created_at, id),
    KEY idx_order_status_events_suborder_time
        (restaurant_suborder_id, created_at, id),
    CONSTRAINT fk_order_status_events_order
        FOREIGN KEY (order_id)
        REFERENCES `u205680228_mealdash`.`orders` (id),
    CONSTRAINT fk_order_status_events_suborder
        FOREIGN KEY (restaurant_suborder_id)
        REFERENCES `u205680228_mealdash`.`restaurant_suborders` (id),
    CONSTRAINT fk_order_status_events_delivery
        FOREIGN KEY (delivery_id)
        REFERENCES `u205680228_mealdash`.`deliveries` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `u205680228_mealdash`.`order_status_events`
    (order_id, scope, status, actor_role, event_key, created_at)
SELECT id, 'ORDER', status, 'migration', CONCAT('legacy-order-', id), created_at
FROM `u205680228_mealdash`.`orders`;

INSERT IGNORE INTO `u205680228_mealdash`.`order_status_events`
    (order_id, restaurant_suborder_id, scope, status, actor_role,
     event_key, created_at)
SELECT parent_order_id, id, 'RESTAURANT', status, 'migration',
       CONCAT('legacy-suborder-', id), COALESCE(updated_at, created_at)
FROM `u205680228_mealdash`.`restaurant_suborders`;

INSERT IGNORE INTO `u205680228_mealdash`.`order_status_events`
    (order_id, delivery_id, scope, status, actor_role, event_key, created_at)
SELECT order_id, id, 'DELIVERY', status, 'migration',
       CONCAT('legacy-delivery-', id), created_at
FROM `u205680228_mealdash`.`deliveries`;

-- All objects are explicitly scoped to the MealDash schema.
-- This file is staged only; it has not been executed.

USE `u205680228_mealdash`;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'orders'
       AND COLUMN_NAME = 'delivery_fee') = 0,
    'ALTER TABLE `u205680228_mealdash`.`orders` ADD COLUMN `delivery_fee` DECIMAL(10,2) NOT NULL DEFAULT 0.00',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'orders'
       AND COLUMN_NAME = 'discount_amount') = 0,
    'ALTER TABLE `u205680228_mealdash`.`orders` ADD COLUMN `discount_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'orders'
       AND COLUMN_NAME = 'tax_amount') = 0,
    'ALTER TABLE `u205680228_mealdash`.`orders` ADD COLUMN `tax_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND COLUMN_NAME = 'transaction_date') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `transaction_date` DATETIME NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND COLUMN_NAME = 'failure_reason') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `failure_reason` TEXT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND COLUMN_NAME = 'checkout_idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `checkout_idempotency_key` VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND COLUMN_NAME = 'gateway_order_creation_status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `gateway_order_creation_status` VARCHAR(30) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND INDEX_NAME = 'uq_payments_user_checkout_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD UNIQUE KEY `uq_payments_user_checkout_key` (`user_id`, `checkout_idempotency_key`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`restaurant_suborders` (
    id INT NOT NULL AUTO_INCREMENT,
    parent_order_id INT NOT NULL,
    restaurant_id INT NOT NULL,
    food_subtotal DECIMAL(10,2) NOT NULL,
    commission_percentage DECIMAL(5,2) NOT NULL,
    fixed_fee DECIMAL(10,2) NOT NULL,
    commission_amount DECIMAL(10,2) NOT NULL,
    restaurant_amount DECIMAL(10,2) NOT NULL,
    discount_amount_paise BIGINT UNSIGNED NULL,
    delivery_fee_paise BIGINT UNSIGNED NULL,
    tax_amount_paise BIGINT UNSIGNED NULL,
    refundable_amount_paise BIGINT UNSIGNED NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'Pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_restaurant_suborders_parent_restaurant
        (parent_order_id, restaurant_id),
    KEY idx_restaurant_suborders_restaurant_status
        (restaurant_id, status),
    CONSTRAINT fk_restaurant_suborders_parent_order
        FOREIGN KEY (parent_order_id)
        REFERENCES `u205680228_mealdash`.`orders` (id),
    CONSTRAINT fk_restaurant_suborders_restaurant
        FOREIGN KEY (restaurant_id)
        REFERENCES `u205680228_mealdash`.`restaurants` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'restaurant_suborders'
       AND COLUMN_NAME = 'discount_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`restaurant_suborders` ADD COLUMN `discount_amount_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'restaurant_suborders'
       AND COLUMN_NAME = 'delivery_fee_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`restaurant_suborders` ADD COLUMN `delivery_fee_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'restaurant_suborders'
       AND COLUMN_NAME = 'tax_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`restaurant_suborders` ADD COLUMN `tax_amount_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*)
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'restaurant_suborders'
       AND COLUMN_NAME = 'refundable_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`restaurant_suborders` ADD COLUMN `refundable_amount_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`commissions` (
    id INT NOT NULL AUTO_INCREMENT,
    restaurant_id INT NULL,
    percentage DECIMAL(5,2) NOT NULL,
    fixed_fee DECIMAL(10,2) NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_commissions_restaurant_active (restaurant_id, is_active),
    CONSTRAINT fk_commissions_restaurant
        FOREIGN KEY (restaurant_id)
        REFERENCES `u205680228_mealdash`.`restaurants` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO `u205680228_mealdash`.`commissions`
    (restaurant_id, percentage, fixed_fee, is_active)
SELECT NULL, 5.00, 5.00, TRUE
WHERE NOT EXISTS (
    SELECT 1
    FROM `u205680228_mealdash`.`commissions`
    WHERE restaurant_id IS NULL
      AND is_active = TRUE
);

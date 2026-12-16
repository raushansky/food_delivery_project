-- Staged MealDash migration only. Do not execute until reviewed and approved.
-- Run after 20261123_multirestaurant_order_commissions.sql and
-- razorpay_payment_migration.sql against the intended MealDash schema.
USE `u205680228_mealdash`;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'gateway_order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `gateway_order_id` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'gateway') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `gateway` VARCHAR(30) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'gateway_payment_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `gateway_payment_id` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'order_items' AND COLUMN_NAME = 'restaurant_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`order_items` ADD COLUMN `restaurant_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`order_items` AS order_item
INNER JOIN `u205680228_mealdash`.`foods` AS food
    ON food.id = order_item.food_id
SET order_item.restaurant_id = food.restaurant_id
WHERE order_item.restaurant_id IS NULL;

ALTER TABLE `u205680228_mealdash`.`order_items`
    MODIFY COLUMN restaurant_id INT NOT NULL;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'order_items'
       AND INDEX_NAME = 'idx_order_items_restaurant_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`order_items` ADD KEY `idx_order_items_restaurant_id` (`restaurant_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'order_items'
       AND CONSTRAINT_NAME = 'fk_order_items_restaurant') = 0,
    'ALTER TABLE `u205680228_mealdash`.`order_items` ADD CONSTRAINT `fk_order_items_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `u205680228_mealdash`.`restaurants` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Only captured legacy Razorpay rows are eligible for a refund payment ID.
-- Failed payment attempts also store transaction_id, but are not refundable.
UPDATE `u205680228_mealdash`.`payments`
SET gateway_payment_id = COALESCE(
        NULLIF(gateway_payment_id, ''),
        NULLIF(transaction_id, '')
    ),
    gateway = COALESCE(gateway, 'razorpay')
WHERE payment_method = 'Razorpay'
  AND status = 'Success'
  AND transaction_id IS NOT NULL
  AND transaction_id <> '';

-- Older deployments may have the legacy column; dynamic SQL avoids referencing
-- it on installations whose schema only has gateway_order_id.
SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND COLUMN_NAME = 'razorpay_order_id') > 0,
    'UPDATE `u205680228_mealdash`.`payments` SET gateway_order_id = COALESCE(NULLIF(gateway_order_id, ''''), NULLIF(razorpay_order_id, '''')), gateway = COALESCE(gateway, ''razorpay'') WHERE payment_method = ''Razorpay'' AND (gateway_order_id IS NULL OR gateway_order_id = '''')',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`refunds` (
    id INT NOT NULL AUTO_INCREMENT,
    order_id INT NOT NULL,
    restaurant_suborder_id INT NOT NULL,
    restaurant_id INT NOT NULL,
    payment_id INT NULL,
    gateway_payment_id VARCHAR(255) NULL,
    amount_paise BIGINT UNSIGNED NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    idempotency_key VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    gateway_idempotency_key CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NULL,
    gateway_refund_id VARCHAR(255) NULL,
    status VARCHAR(32) NOT NULL,
    failure_reason TEXT NULL,
    attempt_count INT UNSIGNED NOT NULL DEFAULT 1,
    processing_token CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NULL,
    lease_expires_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_refunds_restaurant_suborder (restaurant_suborder_id),
    UNIQUE KEY uq_refunds_gateway_refund_id (gateway_refund_id),
    UNIQUE KEY uq_refunds_gateway_idempotency_key (gateway_idempotency_key),
    KEY idx_refunds_payment_status (payment_id, status),
    CONSTRAINT fk_refunds_order
        FOREIGN KEY (order_id)
        REFERENCES `u205680228_mealdash`.`orders` (id),
    CONSTRAINT fk_refunds_restaurant_suborder
        FOREIGN KEY (restaurant_suborder_id)
        REFERENCES `u205680228_mealdash`.`restaurant_suborders` (id),
    CONSTRAINT fk_refunds_restaurant
        FOREIGN KEY (restaurant_id)
        REFERENCES `u205680228_mealdash`.`restaurants` (id),
    CONSTRAINT fk_refunds_payment
        FOREIGN KEY (payment_id)
        REFERENCES `u205680228_mealdash`.`payments` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'processing_token') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `processing_token` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'lease_expires_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `lease_expires_at` DATETIME NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`refund_attempts` (
    id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    refund_id INT NOT NULL,
    attempt_number INT UNSIGNED NOT NULL,
    gateway_idempotency_key CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    gateway_refund_id VARCHAR(255) NULL,
    status VARCHAR(32) NOT NULL,
    failure_reason TEXT NULL,
    processing_token CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NULL,
    lease_expires_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_refund_attempt_number (refund_id, attempt_number),
    UNIQUE KEY uq_refund_attempt_gateway_key (gateway_idempotency_key),
    UNIQUE KEY uq_refund_attempt_gateway_refund (gateway_refund_id),
    KEY idx_refund_attempts_lease (status, lease_expires_at),
    CONSTRAINT fk_refund_attempts_refund
        FOREIGN KEY (refund_id)
        REFERENCES `u205680228_mealdash`.`refunds` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`webhook_events` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    gateway VARCHAR(30) NOT NULL,
    gateway_event_id VARCHAR(150) NOT NULL,
    event_type VARCHAR(80) NOT NULL,
    processing_status VARCHAR(24) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_webhook_events_gateway_id (gateway, gateway_event_id),
    KEY idx_webhook_events_status (processing_status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

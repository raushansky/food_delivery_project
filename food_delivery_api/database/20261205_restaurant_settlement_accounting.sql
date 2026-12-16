-- Additive compatibility and simulated settlement migration.
-- Apply only after 20261123_multirestaurant_order_commissions.sql,
-- 20261123_restaurant_users.sql, 20261123_restaurant_order_refunds.sql,
-- razorpay_payment_migration.sql, and 20261204_payment_splits.sql.
-- Prepared from read-only inspection of the legacy MealDash schema.
-- This file has not been executed against any database.
USE `u205680228_mealdash`;

-- Upgrade the pre-existing rupee-denominated payment_splits table without
-- treating historical rows as new, verified restaurant earnings.
SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits' AND COLUMN_NAME = 'order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `order_id` INT NULL AFTER `payment_id`',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'restaurant_suborder_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `restaurant_suborder_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'gross_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `gross_amount_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'commission_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `commission_amount_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'net_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `net_amount_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'refund_adjustment_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `refund_adjustment_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'discount_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `discount_amount_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'delivery_fee_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `delivery_fee_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND COLUMN_NAME = 'tax_amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `tax_amount_paise` BIGINT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits' AND COLUMN_NAME = 'status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `status` VARCHAR(24) NOT NULL DEFAULT ''LEGACY''',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits' AND COLUMN_NAME = 'updated_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`payment_splits` AS splits
INNER JOIN `u205680228_mealdash`.`payments` AS payments
    ON payments.id = splits.payment_id
SET splits.order_id = payments.order_id
WHERE splits.order_id IS NULL;

UPDATE `u205680228_mealdash`.`payment_splits`
SET gross_amount_paise = ROUND(COALESCE(gross_amount, 0) * 100),
    commission_amount_paise = ROUND(COALESCE(commission_amount, 0) * 100),
    net_amount_paise = ROUND(COALESCE(net_amount, 0) * 100)
WHERE status = 'LEGACY';

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND INDEX_NAME = 'uq_payment_splits_suborder') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD UNIQUE KEY `uq_payment_splits_suborder` (`restaurant_suborder_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND INDEX_NAME = 'uq_payment_splits_payment_suborder') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD UNIQUE KEY `uq_payment_splits_payment_suborder` (`payment_id`, `restaurant_suborder_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND INDEX_NAME = 'idx_payment_splits_restaurant_status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD KEY `idx_payment_splits_restaurant_status` (`restaurant_id`, `status`, `created_at`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND INDEX_NAME = 'idx_payment_splits_order') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD KEY `idx_payment_splits_order` (`order_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Add legacy-table foreign keys only when existing data is referentially
-- consistent; otherwise stop and reconcile the rows before applying them.
SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND CONSTRAINT_NAME = 'fk_payment_splits_payment') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`payment_splits` AS splits
         LEFT JOIN `u205680228_mealdash`.`payments` AS payments
           ON payments.id = splits.payment_id
         WHERE payments.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD CONSTRAINT `fk_payment_splits_payment` FOREIGN KEY (`payment_id`) REFERENCES `u205680228_mealdash`.`payments` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND CONSTRAINT_NAME = 'fk_payment_splits_order') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`payment_splits` AS splits
         LEFT JOIN `u205680228_mealdash`.`orders` AS orders
           ON orders.id = splits.order_id
         WHERE splits.order_id IS NOT NULL AND orders.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD CONSTRAINT `fk_payment_splits_order` FOREIGN KEY (`order_id`) REFERENCES `u205680228_mealdash`.`orders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND CONSTRAINT_NAME = 'fk_payment_splits_restaurant') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`payment_splits` AS splits
         LEFT JOIN `u205680228_mealdash`.`restaurants` AS restaurants
           ON restaurants.id = splits.restaurant_id
         WHERE splits.restaurant_id IS NOT NULL
           AND restaurants.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD CONSTRAINT `fk_payment_splits_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `u205680228_mealdash`.`restaurants` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payment_splits'
       AND CONSTRAINT_NAME = 'fk_payment_splits_suborder') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`payment_splits` AS splits
         LEFT JOIN `u205680228_mealdash`.`restaurant_suborders` AS suborders
           ON suborders.id = splits.restaurant_suborder_id
         WHERE splits.restaurant_suborder_id IS NOT NULL
           AND suborders.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`payment_splits` ADD CONSTRAINT `fk_payment_splits_suborder` FOREIGN KEY (`restaurant_suborder_id`) REFERENCES `u205680228_mealdash`.`restaurant_suborders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Expand legacy refund records. Historical rows are marked LEGACY and are
-- not treated as a verified suborder refund or settlement adjustment.
SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `order_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND COLUMN_NAME = 'restaurant_suborder_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `restaurant_suborder_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'gateway_payment_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `gateway_payment_id` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `amount_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'currency') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `currency` CHAR(3) NOT NULL DEFAULT ''INR''',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `idempotency_key` VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND COLUMN_NAME = 'gateway_idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `gateway_idempotency_key` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `status` VARCHAR(32) NULL DEFAULT ''LEGACY''',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND COLUMN_NAME = 'failure_reason') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `failure_reason` TEXT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'attempt_count') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `attempt_count` INT UNSIGNED NOT NULL DEFAULT 1',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'updated_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds' AND COLUMN_NAME = 'payment_id') > 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` MODIFY COLUMN `payment_id` INT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`refunds`
SET status = 'LEGACY'
WHERE status IS NULL;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND COLUMN_NAME = 'refund_amount') > 0,
    'UPDATE `u205680228_mealdash`.`refunds` SET amount_paise = ROUND(refund_amount * 100) WHERE amount_paise IS NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND COLUMN_NAME = 'refund_status') > 0,
    'UPDATE `u205680228_mealdash`.`refunds` SET status = UPPER(refund_status) WHERE status = ''LEGACY'' AND refund_status IS NOT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`refunds` AS refunds
INNER JOIN `u205680228_mealdash`.`payments` AS payments
    ON payments.id = refunds.payment_id
SET refunds.order_id = payments.order_id
WHERE refunds.order_id IS NULL;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND INDEX_NAME = 'uq_refunds_restaurant_suborder') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD UNIQUE KEY `uq_refunds_restaurant_suborder` (`restaurant_suborder_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND INDEX_NAME = 'uq_refunds_idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD UNIQUE KEY `uq_refunds_idempotency_key` (`idempotency_key`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND INDEX_NAME = 'uq_refunds_gateway_idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD UNIQUE KEY `uq_refunds_gateway_idempotency_key` (`gateway_idempotency_key`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND INDEX_NAME = 'idx_refunds_payment_status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD KEY `idx_refunds_payment_status` (`payment_id`, `status`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND CONSTRAINT_NAME = 'fk_refunds_order') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`refunds` AS refunds
         LEFT JOIN `u205680228_mealdash`.`orders` AS orders
           ON orders.id = refunds.order_id
         WHERE refunds.order_id IS NOT NULL AND orders.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD CONSTRAINT `fk_refunds_order` FOREIGN KEY (`order_id`) REFERENCES `u205680228_mealdash`.`orders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND CONSTRAINT_NAME = 'fk_refunds_restaurant_suborder') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`refunds` AS refunds
         LEFT JOIN `u205680228_mealdash`.`restaurant_suborders` AS suborders
           ON suborders.id = refunds.restaurant_suborder_id
         WHERE refunds.restaurant_suborder_id IS NOT NULL
           AND suborders.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD CONSTRAINT `fk_refunds_restaurant_suborder` FOREIGN KEY (`restaurant_suborder_id`) REFERENCES `u205680228_mealdash`.`restaurant_suborders` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND CONSTRAINT_NAME = 'fk_refunds_restaurant') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`refunds` AS refunds
         LEFT JOIN `u205680228_mealdash`.`restaurants` AS restaurants
           ON restaurants.id = refunds.restaurant_id
         WHERE refunds.restaurant_id IS NOT NULL
           AND restaurants.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD CONSTRAINT `fk_refunds_restaurant` FOREIGN KEY (`restaurant_id`) REFERENCES `u205680228_mealdash`.`restaurants` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'refunds'
       AND CONSTRAINT_NAME = 'fk_refunds_payment') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`refunds` AS refunds
         LEFT JOIN `u205680228_mealdash`.`payments` AS payments
           ON payments.id = refunds.payment_id
         WHERE refunds.payment_id IS NOT NULL AND payments.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`refunds` ADD CONSTRAINT `fk_refunds_payment` FOREIGN KEY (`payment_id`) REFERENCES `u205680228_mealdash`.`payments` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Keep the existing settlement table and unique-per-split constraint while
-- adding paise values, mock-only transfer metadata, and retry state.
CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`settlements` (
    id INT NOT NULL AUTO_INCREMENT,
    vendor_id INT NOT NULL,
    payment_split_id INT NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    amount_paise BIGINT UNSIGNED NULL,
    gateway_transfer_id VARCHAR(255) NULL,
    settlement_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    provider VARCHAR(30) NOT NULL DEFAULT 'legacy',
    mock_account_id VARCHAR(80) NULL,
    idempotency_key VARCHAR(150)
        CHARACTER SET ascii COLLATE ascii_bin NULL,
    failure_reason TEXT NULL,
    attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
    is_simulated TINYINT(1) NOT NULL DEFAULT 0,
    settled_at TIMESTAMP NULL,
    reversed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_settlements_payment_split (payment_split_id),
    UNIQUE KEY uq_settlements_idempotency_key (idempotency_key),
    KEY idx_settlements_status_created (settlement_status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'amount_paise') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `amount_paise` BIGINT UNSIGNED NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements' AND COLUMN_NAME = 'provider') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `provider` VARCHAR(30) NOT NULL DEFAULT ''legacy''',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'mock_account_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `mock_account_id` VARCHAR(80) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `idempotency_key` VARCHAR(150) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'failure_reason') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `failure_reason` TEXT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'attempt_count') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `attempt_count` INT UNSIGNED NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND COLUMN_NAME = 'is_simulated') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `is_simulated` TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements' AND COLUMN_NAME = 'reversed_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `reversed_at` TIMESTAMP NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements' AND COLUMN_NAME = 'updated_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

UPDATE `u205680228_mealdash`.`settlements`
SET amount_paise = ROUND(amount * 100)
WHERE amount_paise IS NULL;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND INDEX_NAME = 'uq_settlements_idempotency_key') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD UNIQUE KEY `uq_settlements_idempotency_key` (`idempotency_key`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND INDEX_NAME = 'idx_settlements_status_created') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD KEY `idx_settlements_status_created` (`settlement_status`, `created_at`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND NON_UNIQUE = 0
       AND COLUMN_NAME = 'payment_split_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD UNIQUE KEY `uq_settlements_payment_split` (`payment_split_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
     WHERE CONSTRAINT_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'settlements'
       AND CONSTRAINT_NAME = 'fk_settlements_payment_split') = 0
    AND (SELECT COUNT(*) FROM `u205680228_mealdash`.`settlements` AS settlements
         LEFT JOIN `u205680228_mealdash`.`payment_splits` AS splits
           ON splits.id = settlements.payment_split_id
         WHERE splits.id IS NULL) = 0,
    'ALTER TABLE `u205680228_mealdash`.`settlements` ADD CONSTRAINT `fk_settlements_payment_split` FOREIGN KEY (`payment_split_id`) REFERENCES `u205680228_mealdash`.`payment_splits` (`id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`settlement_events` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    settlement_id INT NOT NULL,
    event_type VARCHAR(32) NOT NULL,
    previous_status VARCHAR(24) NULL,
    settlement_status VARCHAR(24) NOT NULL,
    amount_paise BIGINT UNSIGNED NOT NULL,
    attempt_number INT UNSIGNED NOT NULL,
    transfer_id VARCHAR(150) NULL,
    failure_reason TEXT NULL,
    idempotency_key VARCHAR(150)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_settlement_events_idempotency (idempotency_key),
    KEY idx_settlement_events_settlement_created
        (settlement_id, created_at),
    CONSTRAINT fk_settlement_events_settlement
        FOREIGN KEY (settlement_id)
        REFERENCES `u205680228_mealdash`.`settlements` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'webhook_events' AND COLUMN_NAME = 'created_at') = 0,
    'ALTER TABLE `u205680228_mealdash`.`webhook_events` ADD COLUMN `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'webhook_events'
       AND INDEX_NAME = 'idx_webhook_events_status') = 0,
    'ALTER TABLE `u205680228_mealdash`.`webhook_events` ADD KEY `idx_webhook_events_status` (`processing_status`, `created_at`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- Staged MealDash migration only. Do not execute until reviewed and approved.
-- Adds the columns required by the current Razorpay checkout/webhook services.
USE `u205680228_mealdash`;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_fee') = 0,
    'ALTER TABLE `u205680228_mealdash`.`orders` ADD COLUMN `delivery_fee` DECIMAL(10,2) NOT NULL DEFAULT 0.00',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'tax_amount') = 0,
    'ALTER TABLE `u205680228_mealdash`.`orders` ADD COLUMN `tax_amount` DECIMAL(10,2) NOT NULL DEFAULT 0.00',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'razorpay_order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `razorpay_order_id` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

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
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'currency') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `currency` VARCHAR(10) NOT NULL DEFAULT ''INR''',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'transaction_date') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `transaction_date` DATETIME NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'failure_reason') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD COLUMN `failure_reason` TEXT NULL',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

-- These two legacy columns are kept synchronized during the transition. The
-- refund migration separately backfills gateway_payment_id from transaction_id.
UPDATE `u205680228_mealdash`.`payments`
SET gateway_order_id = COALESCE(
        NULLIF(gateway_order_id, ''),
        NULLIF(razorpay_order_id, '')
    ),
    razorpay_order_id = COALESCE(
        NULLIF(razorpay_order_id, ''),
        NULLIF(gateway_order_id, '')
    )
WHERE payment_method = 'Razorpay';

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND INDEX_NAME = 'idx_payments_gateway_order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD KEY `idx_payments_gateway_order_id` (`gateway_order_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'payments'
       AND INDEX_NAME = 'idx_payments_razorpay_order_id') = 0,
    'ALTER TABLE `u205680228_mealdash`.`payments` ADD KEY `idx_payments_razorpay_order_id` (`razorpay_order_id`)',
    'SELECT 1'
);
PREPARE migration_stmt FROM @migration_sql;
EXECUTE migration_stmt;
DEALLOCATE PREPARE migration_stmt;

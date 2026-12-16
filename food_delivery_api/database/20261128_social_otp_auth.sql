-- Google and phone OTP sign-in support; apply incrementally after prior migrations.
USE `u205680228_mealdash`;

ALTER TABLE `u205680228_mealdash`.`users`
    MODIFY COLUMN `email` VARCHAR(150) NULL,
    MODIFY COLUMN `phone` VARCHAR(20) NULL,
    MODIFY COLUMN `password` VARCHAR(255) NULL;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'first_name') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `first_name` VARCHAR(50) NULL',
    'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'delivery_available') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `delivery_available` TINYINT(1) NOT NULL DEFAULT 0',
    'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'last_name') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `last_name` VARCHAR(50) NULL',
    'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_subject') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD COLUMN `google_subject` VARCHAR(255) NULL',
    'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

SET @migration_sql = IF(
    (SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = 'u205680228_mealdash'
       AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_google_subject') = 0,
    'ALTER TABLE `u205680228_mealdash`.`users` ADD UNIQUE KEY `uq_users_google_subject` (`google_subject`)',
    'SELECT 1'
);
PREPARE migration_statement FROM @migration_sql;
EXECUTE migration_statement;
DEALLOCATE PREPARE migration_statement;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`phone_otp_challenges` (
    phone VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    otp_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    send_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
    window_started_at DATETIME NOT NULL,
    last_sent_at DATETIME DEFAULT NULL,
    consumed_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (phone),
    KEY idx_phone_otp_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

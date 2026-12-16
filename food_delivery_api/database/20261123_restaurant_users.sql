-- Staged migration only; do not execute without approval.
-- The explicit schema scope prevents changes to a different selected database.
USE `u205680228_mealdash`;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`restaurant_users` (
    id INT(11) NOT NULL AUTO_INCREMENT,
    user_id INT(11) NOT NULL,
    restaurant_id INT(11) NOT NULL,
    access_role ENUM('OWNER', 'MANAGER') NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_by INT(11) DEFAULT NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_restaurant_users_user_restaurant
        (user_id, restaurant_id),
    KEY idx_restaurant_users_restaurant_active
        (restaurant_id, is_active),
    KEY idx_restaurant_users_created_by (created_by),
    CONSTRAINT fk_restaurant_users_user
        FOREIGN KEY (user_id)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE CASCADE,
    CONSTRAINT fk_restaurant_users_restaurant
        FOREIGN KEY (restaurant_id)
        REFERENCES `u205680228_mealdash`.`restaurants` (id)
        ON DELETE CASCADE,
    CONSTRAINT fk_restaurant_users_created_by
        FOREIGN KEY (created_by)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

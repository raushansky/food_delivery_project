-- MealDash restaurant-wise payment split ledger.
-- Apply only after 20261123_multirestaurant_order_commissions.sql and
-- 20261123_restaurant_order_refunds.sql have been reviewed and deployed.
-- This migration is prepared for review and has not been executed.
USE `u205680228_mealdash`;

CREATE TABLE IF NOT EXISTS `u205680228_mealdash`.`payment_splits` (
    id INT NOT NULL AUTO_INCREMENT,
    payment_id INT NOT NULL,
    order_id INT NULL,
    restaurant_id INT NULL,
    restaurant_suborder_id INT NULL,
    gross_amount_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    commission_amount_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    net_amount_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    refund_adjustment_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    discount_amount_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    delivery_fee_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tax_amount_paise BIGINT UNSIGNED NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'LEGACY',
    recipient_type ENUM('RESTAURANT', 'PLATFORM') NOT NULL DEFAULT 'RESTAURANT',
    gross_amount DECIMAL(10,2) NULL,
    commission_percentage DECIMAL(5,2) NULL,
    fixed_fee DECIMAL(10,2) NULL,
    commission_amount DECIMAL(10,2) NULL,
    net_amount DECIMAL(10,2) NULL,
    transfer_status VARCHAR(30) NULL,
    gateway_transfer_id VARCHAR(150) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_payment_splits_suborder (restaurant_suborder_id),
    UNIQUE KEY uq_payment_splits_payment_suborder
        (payment_id, restaurant_suborder_id),
    KEY idx_payment_splits_restaurant_status
        (restaurant_id, status, created_at),
    KEY idx_payment_splits_order (order_id),
    CONSTRAINT fk_payment_splits_payment
        FOREIGN KEY (payment_id)
        REFERENCES `u205680228_mealdash`.`payments` (id),
    CONSTRAINT fk_payment_splits_order
        FOREIGN KEY (order_id)
        REFERENCES `u205680228_mealdash`.`orders` (id),
    CONSTRAINT fk_payment_splits_restaurant
        FOREIGN KEY (restaurant_id)
        REFERENCES `u205680228_mealdash`.`restaurants` (id),
    CONSTRAINT fk_payment_splits_suborder
        FOREIGN KEY (restaurant_suborder_id)
        REFERENCES `u205680228_mealdash`.`restaurant_suborders` (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

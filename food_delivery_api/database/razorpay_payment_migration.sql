-- Run once against the database selected by DB_NAME in the backend .env.
-- Adds Razorpay identifiers and persisted fee/tax details to existing tables.

ALTER TABLE orders
    ADD COLUMN delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    ADD COLUMN tax_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00;

ALTER TABLE payments
    ADD COLUMN razorpay_order_id VARCHAR(255) NULL,
    ADD COLUMN currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    ADD COLUMN transaction_date DATETIME NULL,
    ADD COLUMN failure_reason TEXT NULL,
    ADD UNIQUE KEY uq_payments_razorpay_order_id (razorpay_order_id);

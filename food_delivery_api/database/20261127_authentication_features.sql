-- Authentication token storage; apply only to an approved target database.
USE `u205680228_mealdash`;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`user_email_verifications` (
    user_id INT(11) NOT NULL,
    verified_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    CONSTRAINT fk_user_email_verifications_user
        FOREIGN KEY (user_id)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`auth_action_tokens` (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id INT(11) NOT NULL,
    purpose VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME NOT NULL,
    consumed_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (token_hash),
    KEY idx_auth_action_tokens_user_purpose
        (user_id, purpose, consumed_at),
    KEY idx_auth_action_tokens_expires_at (expires_at),
    CONSTRAINT fk_auth_action_tokens_user
        FOREIGN KEY (user_id)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS
    `u205680228_mealdash`.`refresh_sessions` (
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    family_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    user_id INT(11) NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME DEFAULT NULL,
    replaced_by CHAR(64) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (token_hash),
    KEY idx_refresh_sessions_family_revoked (family_id, revoked_at),
    KEY idx_refresh_sessions_user_revoked (user_id, revoked_at),
    KEY idx_refresh_sessions_expires_at (expires_at),
    CONSTRAINT fk_refresh_sessions_user
        FOREIGN KEY (user_id)
        REFERENCES `u205680228_mealdash`.`users` (id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

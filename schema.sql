-- Hamghalam (هم‌قلم) MySQL / MariaDB Schema
-- Import this file via phpMyAdmin on your ParsPack host.

CREATE TABLE IF NOT EXISTS hamghalam_users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  identifier VARCHAR(120) NOT NULL UNIQUE,
  email VARCHAR(190) NOT NULL DEFAULT '',
  name VARCHAR(80) NOT NULL,
  bio VARCHAR(160) NOT NULL DEFAULT '',
  avatar VARCHAR(16) NOT NULL DEFAULT '✍️',
  password_hash VARCHAR(255) NOT NULL,
  unlocked_achievements TEXT DEFAULT NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  KEY idx_hamghalam_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hamghalam_rooms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  room_code VARCHAR(24) NOT NULL,
  mode VARCHAR(16) NOT NULL DEFAULT 'host',
  my_name VARCHAR(80) NOT NULL DEFAULT '',
  opp_name VARCHAR(80) NOT NULL DEFAULT '',
  selected_topic VARCHAR(160) NOT NULL DEFAULT '',
  word_goal INT UNSIGNED NOT NULL DEFAULT 500,
  duration_min INT UNSIGNED NOT NULL DEFAULT 15,
  match_started TINYINT(1) NOT NULL DEFAULT 0,
  end_time BIGINT UNSIGNED DEFAULT NULL,
  book_title VARCHAR(160) NOT NULL DEFAULT '',
  chapters_json LONGTEXT NOT NULL,
  active_chapter_id BIGINT UNSIGNED NOT NULL DEFAULT 1,
  my_words INT UNSIGNED NOT NULL DEFAULT 0,
  opp_words INT UNSIGNED NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'active',
  updated_at BIGINT UNSIGNED NOT NULL,
  writing_rule VARCHAR(80) DEFAULT NULL,
  UNIQUE KEY uniq_user_room (user_id, room_code),
  CONSTRAINT fk_hamghalam_rooms_user
    FOREIGN KEY (user_id) REFERENCES hamghalam_users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hamghalam_gallery (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  author_name VARCHAR(80) NOT NULL,
  author_avatar VARCHAR(16) NOT NULL DEFAULT '✍️',
  title VARCHAR(160) NOT NULL,
  topic VARCHAR(160) NOT NULL DEFAULT '',
  content LONGTEXT NOT NULL,
  word_count INT UNSIGNED NOT NULL DEFAULT 0,
  likes INT UNSIGNED NOT NULL DEFAULT 0,
  created_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- api.php also creates this table, and the users.email column, by itself when they are missing.
CREATE TABLE IF NOT EXISTS hamghalam_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED DEFAULT NULL,
  token_hash CHAR(64) DEFAULT NULL UNIQUE,
  ip_hash CHAR(64) NOT NULL,
  created_at INT UNSIGNED NOT NULL,
  KEY idx_user_time (user_id, created_at),
  KEY idx_ip_time (ip_hash, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

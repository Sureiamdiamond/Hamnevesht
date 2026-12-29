<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
  || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

session_set_cookie_params([
  'lifetime' => 60 * 60 * 24 * 30,
  'path' => '/',
  'httponly' => true,
  'secure' => $isHttps,
  'samesite' => 'Lax',
]);
session_start();

function respond(array $data, int $status = 200): void {
  http_response_code($status);
  echo json_encode($data, JSON_UNESCAPED_UNICODE);
  exit;
}

if (!file_exists(__DIR__ . '/config.php')) {
  respond(['ok' => false, 'error' => 'فایل config.php روی هاست تنظیم نشده است.'], 500);
}

require_once __DIR__ . '/config.php';

try {
  $pdo = new PDO(
    'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4',
    DB_USER,
    DB_PASS,
    [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]
  );
} catch (Throwable $e) {
  respond(['ok' => false, 'error' => 'خطا در اتصال به دیتابیس. تنظیمات config.php را بررسی کنید.'], 500);
}

function readJsonBody(): array {
  $raw = file_get_contents('php://input');
  if (!$raw) return [];
  $decoded = json_decode($raw, true);
  return is_array($decoded) ? $decoded : [];
}

function formatUserRow(array $row): array {
  $ach = json_decode($row['unlocked_achievements'] ?? '[]', true);
  return [
    'id' => (int)$row['id'],
    'identifier' => $row['identifier'],
    'name' => $row['name'],
    'bio' => $row['bio'],
    'avatar' => $row['avatar'],
    'unlockedAchievements' => is_array($ach) ? $ach : [],
    'createdAt' => (int)$row['created_at'],
    'updatedAt' => (int)$row['updated_at'],
  ];
}

function fetchUserHistory(PDO $pdo, int $userId): array {
  $stmt = $pdo->prepare('SELECT * FROM hamghalam_rooms WHERE user_id = ? ORDER BY updated_at DESC');
  $stmt->execute([$userId]);
  $rows = $stmt->fetchAll();
  $history = [];
  foreach ($rows as $r) {
    $chapters = json_decode($r['chapters_json'] ?? '[]', true);
    $history[] = [
      'roomCode' => $r['room_code'],
      'mode' => $r['mode'],
      'myName' => $r['my_name'],
      'oppName' => $r['opp_name'],
      'selectedTopic' => $r['selected_topic'],
      'wordGoal' => (int)$r['word_goal'],
      'durationMin' => (int)$r['duration_min'],
      'matchStarted' => (bool)$r['match_started'],
      'endTime' => $r['end_time'] !== null ? (int)$r['end_time'] : null,
      'bookTitle' => $r['book_title'],
      'chapters' => is_array($chapters) ? $chapters : [],
      'activeChapterId' => (int)$r['active_chapter_id'],
      'myWords' => (int)$r['my_words'],
      'oppWords' => (int)$r['opp_words'],
      'status' => $r['status'],
      'updatedAt' => (int)$r['updated_at'],
    ];
  }
  return $history;
}

function currentUserId(): ?int {
  return isset($_SESSION['hamghalam_user_id']) ? (int)$_SESSION['hamghalam_user_id'] : null;
}

$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($action === 'me') {
  $uid = currentUserId();
  if (!$uid) {
    respond(['ok' => true, 'user' => null, 'history' => []]);
  }
  $stmt = $pdo->prepare('SELECT * FROM hamghalam_users WHERE id = ?');
  $stmt->execute([$uid]);
  $user = $stmt->fetch();
  if (!$user) {
    unset($_SESSION['hamghalam_user_id']);
    respond(['ok' => true, 'user' => null, 'history' => []]);
  }
  respond([
    'ok' => true,
    'user' => formatUserRow($user),
    'history' => fetchUserHistory($pdo, $uid),
  ]);
}

if ($action === 'signup' && $method === 'POST') {
  $body = readJsonBody();
  $name = trim((string)($body['name'] ?? ''));
  $identifier = mb_strtolower(trim((string)($body['identifier'] ?? '')));
  $password = (string)($body['password'] ?? '');
  $avatar = trim((string)($body['avatar'] ?? '✍️')) ?: '✍️';

  if ($name === '' || $identifier === '' || mb_strlen($password) < 6) {
    respond(['ok' => false, 'error' => 'لطفاً همه فیلدها را کامل کن (رمز عبور حداقل ۶ کاراکتر).'], 400);
  }

  $check = $pdo->prepare('SELECT id FROM hamghalam_users WHERE identifier = ?');
  $check->execute([$identifier]);
  if ($check->fetch()) {
    respond(['ok' => false, 'error' => 'این نام کاربری یا ایمیل قبلاً ثبت شده است. از تب «ورود» وارد شو.'], 409);
  }

  $now = (int)(microtime(true) * 1000);
  $hash = password_hash($password, PASSWORD_DEFAULT);
  $initialAch = json_encode(['first_profile']);

  $ins = $pdo->prepare(
    'INSERT INTO hamghalam_users (identifier, name, bio, avatar, password_hash, unlocked_achievements, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  $ins->execute([$identifier, $name, '', $avatar, $hash, $initialAch, $now, $now]);

  $uid = (int)$pdo->lastInsertId();
  session_regenerate_id(true);
  $_SESSION['hamghalam_user_id'] = $uid;

  $stmt = $pdo->prepare('SELECT * FROM hamghalam_users WHERE id = ?');
  $stmt->execute([$uid]);
  $user = $stmt->fetch();

  respond(['ok' => true, 'user' => formatUserRow($user), 'history' => []]);
}

if ($action === 'login' && $method === 'POST') {
  $body = readJsonBody();
  $identifier = mb_strtolower(trim((string)($body['identifier'] ?? '')));
  $password = (string)($body['password'] ?? '');

  if ($identifier === '' || $password === '') {
    respond(['ok' => false, 'error' => 'نام کاربری و رمز عبور الزامی است.'], 400);
  }

  $stmt = $pdo->prepare('SELECT * FROM hamghalam_users WHERE identifier = ?');
  $stmt->execute([$identifier]);
  $user = $stmt->fetch();

  if (!$user || !password_verify($password, $user['password_hash'])) {
    respond(['ok' => false, 'error' => 'نام کاربری یا رمز عبور اشتباه است.'], 401);
  }

  $uid = (int)$user['id'];
  session_regenerate_id(true);
  $_SESSION['hamghalam_user_id'] = $uid;

  respond([
    'ok' => true,
    'user' => formatUserRow($user),
    'history' => fetchUserHistory($pdo, $uid),
  ]);
}

if ($action === 'logout' && $method === 'POST') {
  $_SESSION = [];
  session_destroy();
  respond(['ok' => true]);
}

if ($action === 'update_profile' && $method === 'POST') {
  $uid = currentUserId();
  if (!$uid) respond(['ok' => false, 'error' => 'ابتدا وارد حساب کاربری شو.'], 401);

  $body = readJsonBody();
  $now = (int)(microtime(true) * 1000);

  $stmt = $pdo->prepare('SELECT * FROM hamghalam_users WHERE id = ?');
  $stmt->execute([$uid]);
  $current = $stmt->fetch();
  if (!$current) respond(['ok' => false, 'error' => 'کاربر پیدا نشد.'], 404);

  $name = isset($body['name']) ? trim((string)$body['name']) : $current['name'];
  $bio = isset($body['bio']) ? trim((string)$body['bio']) : $current['bio'];
  $avatar = isset($body['avatar']) ? trim((string)$body['avatar']) : $current['avatar'];
  $achJson = isset($body['unlockedAchievements']) && is_array($body['unlockedAchievements'])
    ? json_encode(array_values(array_unique($body['unlockedAchievements'])))
    : $current['unlocked_achievements'];

  $upd = $pdo->prepare(
    'UPDATE hamghalam_users SET name = ?, bio = ?, avatar = ?, unlocked_achievements = ?, updated_at = ? WHERE id = ?'
  );
  $upd->execute([$name ?: $current['name'], $bio, $avatar ?: '✍️', $achJson, $now, $uid]);

  $stmt->execute([$uid]);
  respond(['ok' => true, 'user' => formatUserRow($stmt->fetch())]);
}

if ($action === 'save_room' && $method === 'POST') {
  $uid = currentUserId();
  if (!$uid) respond(['ok' => false, 'error' => 'برای ذخیره آنلاین ابتدا وارد حساب کاربری شو.'], 401);

  $b = readJsonBody();
  $roomCode = strtoupper(trim((string)($b['roomCode'] ?? '')));
  if ($roomCode === '') respond(['ok' => false, 'error' => 'کد اتاق نامعتبر است.'], 400);

  $now = (int)(microtime(true) * 1000);
  $chaptersJson = json_encode($b['chapters'] ?? [], JSON_UNESCAPED_UNICODE);

  $sql = 'INSERT INTO hamghalam_rooms
    (user_id, room_code, mode, my_name, opp_name, selected_topic, word_goal, duration_min,
     match_started, end_time, book_title, chapters_json, active_chapter_id, my_words, opp_words, status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      mode = VALUES(mode),
      my_name = VALUES(my_name),
      opp_name = VALUES(opp_name),
      selected_topic = VALUES(selected_topic),
      word_goal = VALUES(word_goal),
      duration_min = VALUES(duration_min),
      match_started = VALUES(match_started),
      end_time = VALUES(end_time),
      book_title = VALUES(book_title),
      chapters_json = VALUES(chapters_json),
      active_chapter_id = VALUES(active_chapter_id),
      my_words = VALUES(my_words),
      opp_words = VALUES(opp_words),
      status = VALUES(status),
      updated_at = VALUES(updated_at)';

  $stmt = $pdo->prepare($sql);
  $stmt->execute([
    $uid,
    $roomCode,
    (string)($b['mode'] ?? 'host'),
    (string)($b['myName'] ?? ''),
    (string)($b['oppName'] ?? ''),
    (string)($b['selectedTopic'] ?? ''),
    (int)($b['wordGoal'] ?? 500),
    (int)($b['durationMin'] ?? 15),
    !empty($b['matchStarted']) ? 1 : 0,
    isset($b['endTime']) && $b['endTime'] !== null ? (int)$b['endTime'] : null,
    (string)($b['bookTitle'] ?? ''),
    $chaptersJson,
    (int)($b['activeChapterId'] ?? 1),
    (int)($b['myWords'] ?? 0),
    (int)($b['oppWords'] ?? 0),
    (string)($b['status'] ?? 'active'),
    $now,
  ]);

  respond(['ok' => true]);
}

if ($action === 'delete_room' && $method === 'POST') {
  $uid = currentUserId();
  if (!$uid) respond(['ok' => false, 'error' => 'ابتدا وارد حساب کاربری شو.'], 401);

  $b = readJsonBody();
  $roomCode = strtoupper(trim((string)($b['roomCode'] ?? '')));
  $stmt = $pdo->prepare('DELETE FROM hamghalam_rooms WHERE user_id = ? AND room_code = ?');
  $stmt->execute([$uid, $roomCode]);

  respond(['ok' => true]);
}

function ensureGalleryTable(PDO $pdo): void {
  $pdo->exec('CREATE TABLE IF NOT EXISTS hamghalam_gallery (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED DEFAULT NULL,
    author_name VARCHAR(80) NOT NULL,
    author_avatar VARCHAR(16) NOT NULL DEFAULT "✍️",
    title VARCHAR(160) NOT NULL,
    topic VARCHAR(160) NOT NULL DEFAULT "",
    content LONGTEXT NOT NULL,
    word_count INT UNSIGNED NOT NULL DEFAULT 0,
    likes INT UNSIGNED NOT NULL DEFAULT 0,
    created_at BIGINT UNSIGNED NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
}

if ($action === 'leaderboard') {
  $sql = 'SELECT u.id, u.name, u.avatar,
      COALESCE(SUM(r.my_words), 0) AS total_words,
      COUNT(r.id) AS matches,
      COALESCE(SUM(CASE WHEN r.status = "won" THEN 1 ELSE 0 END), 0) AS wins
    FROM hamghalam_users u
    LEFT JOIN hamghalam_rooms r ON r.user_id = u.id
    GROUP BY u.id, u.name, u.avatar
    ORDER BY total_words DESC, wins DESC
    LIMIT 20';
  $rows = $pdo->query($sql)->fetchAll();
  respond(['ok' => true, 'leaderboard' => $rows]);
}

if ($action === 'gallery') {
  ensureGalleryTable($pdo);
  $stmt = $pdo->query('SELECT * FROM hamghalam_gallery ORDER BY likes DESC, created_at DESC LIMIT 30');
  respond(['ok' => true, 'stories' => $stmt->fetchAll()]);
}

if ($action === 'publish_story' && $method === 'POST') {
  ensureGalleryTable($pdo);
  $b = readJsonBody();
  $title = trim((string)($b['title'] ?? ''));
  $topic = trim((string)($b['topic'] ?? ''));
  $content = trim((string)($b['content'] ?? ''));
  $authorName = trim((string)($b['authorName'] ?? 'نویسنده')) ?: 'نویسنده';
  $authorAvatar = trim((string)($b['authorAvatar'] ?? '✍️')) ?: '✍️';
  $wordCount = (int)($b['wordCount'] ?? 0);
  if ($title === '' || $content === '') {
    respond(['ok' => false, 'error' => 'عنوان و متن داستان برای انتشار الزامی است.'], 400);
  }
  $now = (int)(microtime(true) * 1000);
  $stmt = $pdo->prepare('INSERT INTO hamghalam_gallery (user_id, author_name, author_avatar, title, topic, content, word_count, likes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)');
  $stmt->execute([currentUserId(), $authorName, $authorAvatar, $title, $topic, $content, $wordCount, $now]);
  respond(['ok' => true, 'id' => (int)$pdo->lastInsertId()]);
}

if ($action === 'like_story' && $method === 'POST') {
  ensureGalleryTable($pdo);
  $b = readJsonBody();
  $id = (int)($b['id'] ?? 0);
  if ($id <= 0) respond(['ok' => false, 'error' => 'شناسه نامعتبر است.'], 400);
  $stmt = $pdo->prepare('UPDATE hamghalam_gallery SET likes = likes + 1 WHERE id = ?');
  $stmt->execute([$id]);
  $get = $pdo->prepare('SELECT likes FROM hamghalam_gallery WHERE id = ?');
  $get->execute([$id]);
  $row = $get->fetch();
  respond(['ok' => true, 'likes' => (int)($row['likes'] ?? 0)]);
}

respond(['ok' => false, 'error' => 'درخواست نامعتبر است.'], 404);

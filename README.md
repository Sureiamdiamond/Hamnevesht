<div align="center">

<img src="icon.png" alt="Hamnevesht logo" width="110">

# هم‌نوشت · Hamnevesht

**A real-time writing race for 2 to 4 writers: one prompt, many writers. Who gets there first?**

**مسابقه گروهی و زنده نوشتن: یک موضوع، چند نویسنده؛ کی زودتر می‌نویسد؟**

[![Live](https://img.shields.io/badge/live-hamnevesht.ir-D84315?style=flat-square)](https://hamnevesht.ir)
[![CI](https://github.com/Sureiamdiamond/Hamnevesht/actions/workflows/ci.yml/badge.svg)](https://github.com/Sureiamdiamond/Hamnevesht/actions/workflows/ci.yml)
![PHP 8](https://img.shields.io/badge/PHP-8.x-777BB4?style=flat-square&logo=php&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL%20%2F%20MariaDB-4479A1?style=flat-square&logo=mysql&logoColor=white)
![Vanilla JS](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![WebRTC](https://img.shields.io/badge/WebRTC-PeerJS-333333?style=flat-square&logo=webrtc)
![FA / EN](https://img.shields.io/badge/i18n-FA%20%2F%20EN%20%C2%B7%20RTL-1B3A8A?style=flat-square)

[**Try it live →**](https://hamnevesht.ir) · [فارسی](#فارسی) · [Features](#features) · [Tech stack](#tech-stack) · [Self-hosting](#self-hosting)

<img src="docs/screenshots/hero-fa.png" alt="Hamnevesht home page in Persian" width="100%">

</div>

---

## About

Hamnevesht (Persian for *"writing together"*) turns writing into a game. A host opens a room, friends join with a short code or link, everyone gets the same prompt and the same clock, and each writer sees the others' word counts and typing speed live. When time is up, writers read each other's work, vote for the most creative piece and can publish it to a public gallery.

It is a complete product, live at **[hamnevesht.ir](https://hamnevesht.ir)**, built and maintained by [Parsa Banitaba](https://parsabanitaba.ir).

## Features

**Racing**
- Rooms for **2 to 4 writers** with a room code (`HN-XXXX`) or invite link, lobby chat and a host-only "close room" control
- **Live peer-to-peer sync** over WebRTC (PeerJS): word counts, progress, `WPM` and "typing / thinking" status for every writer
- **Writing rule** set by the host: anything, 3 to 10 words, a memory, a confession, a research paper (with citation and formula tools), or a rule of their own
- **Word limit** up to 5,000 and **time** up to 7 days, from the list or typed in; the limit holds for everyone, the host too
- Random topic wheel, ready-made prompts or your own topic
- **Surprise challenge** (once per writer, 5-minute cooldown), confetti finish and one-click rematch
- **Solo writing** with sample opponents

**Writing**
- Distraction-free editor with headings, bold / italic, dialogue and quote helpers, scene breaks and font size controls
- Autosave, focus mode, live word / character / paragraph counts and reading time
- **Download the result as a book (PDF)**

**Community**
- Accounts with email verification, password reset by email, profile, 11 avatars and 8 achievements
- Read the other writers' pieces after a race and vote for creativity
- Public **gallery** with likes (hold the like button to see who liked), **leaderboard**, and per-story show / hide on your profile
- **Admin panel** that switches parts of the site on and off (rules, custom values, rooms, solo, sign-up, publishing, likes, chat) and sets the word and time ceilings
- **Admin chat** inside the panel, where the two admins pick a role each, with unread count and read marks
- **Public profiles** with an awards shelf and a bookshelf, opened from the leaderboard or the race results; a profile can be made private

**Experience**
- Full **Persian (RTL) and English** interface
- Light and dark themes (follows the system by default)
- Responsive layout tuned for phones

## Screenshots

| Lobby: pick a topic and format | Live race |
|---|---|
| <img src="docs/screenshots/lobby.png" alt="Lobby"> | <img src="docs/screenshots/race.png" alt="Live race"> |

| English, dark theme | Phone |
|---|---|
| <img src="docs/screenshots/hero-en-dark.png" alt="English dark theme"> | <img src="docs/screenshots/phone.png" alt="Phone layout" width="260"> |

## Tech stack

| Layer | Technology |
|---|---|
| Front end | Vanilla JavaScript (no framework, no build step), HTML, CSS |
| Real-time | WebRTC data channels via [PeerJS](https://peerjs.com) |
| Back end | PHP 8 JSON API (`api.php`) with PDO |
| Database | MySQL / MariaDB (`utf8mb4`) |
| PDF export | Client-side book rendering (`book-pdf.js`) |
| Hosting | Shared cPanel host, HTTPS (AutoSSL) |

### Architecture

```
 Browser A ◄──── WebRTC (PeerJS) ────► Browser B … D      live race state
     │                                      │
     └──────── HTTPS / JSON ─── api.php ────┘                accounts, rooms,
                                   │                         gallery, likes,
                                 MySQL                       leaderboard
```

Race traffic (keystrokes, counts, chat) goes directly between browsers, so the server only stores what has to last: accounts, saved rooms, published stories and votes.

### Security

- Passwords hashed with `password_hash` (bcrypt); sessions regenerated on login and invalidated after a password change
- Hardened session cookies (`HttpOnly`, `Secure`, `SameSite`)
- Prepared statements for every query that takes user input
- Rate limiting on sign-up, login, email codes, password checks and publishing
- Email verification before sign-up and before an email change; single-use, hashed reset tokens
- Database credentials live only in `config.php` on the server and are never committed

Found a problem? See [SECURITY.md](SECURITY.md).

## Self-hosting

**Requirements:** PHP 8.0+ with `pdo_mysql`, MySQL 5.7+ or MariaDB 10.3+, HTTPS (WebRTC needs a secure origin).

```bash
git clone https://github.com/Sureiamdiamond/Hamnevesht.git
cd Hamnevesht
cp config.example.php config.php   # then fill in your database credentials
```

1. Create a database and import `schema.sql` (phpMyAdmin or `mysql < schema.sql`). Missing tables and columns are also created by `api.php` on first use.
2. Edit `config.php`: `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, and optionally `MAIL_FROM` and `SITE_URL` for verification and reset emails.
3. Upload the files to your web root and open the site.

For a quick local look at the interface (without a database, accounts are kept in the browser):

```bash
php -S localhost:8000
```

## Project structure

```
├── index.html          single-page app shell
├── app.js              UI, race logic, P2P sync, i18n
├── styles.css          themes and responsive layout
├── book-pdf.js         book / PDF export
├── api.php             JSON API: auth, rooms, gallery, leaderboard
├── schema.sql          database schema
├── config.example.php  configuration template (copy to config.php)
├── peerjs.min.js       vendored PeerJS client
└── hamghalam/          older page from the project's first name (Hamghalam)
```

---

<div dir="rtl">

## فارسی

**هم‌نوشت** نوشتن را به یک بازی تبدیل می‌کند. میزبان یک اتاق می‌سازد، دوستانش با کد یا لینک وارد می‌شوند، همه یک موضوع و یک زمان دارند و هر کس تعداد کلمات و سرعت تایپ بقیه را زنده می‌بیند. وقتی زمان تمام شد، نوشته‌های هم را می‌خوانید، به خلاقانه‌ترین رأی می‌دهید و می‌توانید آن را در گالری عمومی منتشر کنید.

نسخه زنده: **[hamnevesht.ir](https://hamnevesht.ir)**

### امکانات

- **اتاق‌های ۲ تا ۴ نفره** با کد اتاق (`HN-XXXX`) یا لینک دعوت، چت لابی و بستن کامل اتاق توسط میزبان
- **همگام‌سازی زنده P2P** با WebRTC (PeerJS): تعداد کلمات، درصد پیشرفت، سرعت تایپ (`WPM`) و وضعیت «در حال نوشتن / فکر کردن»
- **قانون نوشته** با میزبان: آزاد، ۳ تا ۱۰ کلمه‌ای، خاطره، اعترافی، مقاله علمی (با ابزار ارجاع و فرمول) یا قانون دلخواه
- **حداکثر کلمه** تا ۵۰۰۰ و **زمان** تا ۷ روز، از چند پیشنهاد (۱۰۰، ۵۰۰، ۱۰۰۰ کلمه؛ ۱، ۴، ۱۲ ساعت و ۱ روز) یا با ورود دستی به کلمه، ساعت یا روز؛ سقف کلمه برای خود میزبان هم هست
- گردونه موضوع تصادفی، موضوع‌های آماده یا موضوع دلخواه
- **چالش ناگهانی** (یک بار برای هر نفر، با کول‌داون ۵ دقیقه‌ای)، جشن پایان و مسابقه دوباره
- **فردنویسی** با رقیب‌های آزمایشی
- ویرایشگر بی‌حواس‌پرتی با تیتر، بولد و ایتالیک، دیالوگ و نقل‌قول، ذخیره خودکار، حالت تمرکز و **دانلود کتاب به صورت PDF**
- حساب کاربری با تأیید ایمیل، بازیابی رمز، پروفایل، ۱۱ آواتار و ۸ اچیومنت
- خواندن نوشته‌های هم و رأی خلاقیت، **گالری عمومی** با لایک، **جدول برترین نویسندگان** و نمایش یا پنهان کردن هر داستان در پروفایل
- **فارسی (راست‌به‌چپ) و انگلیسی**، حالت روشن و تاریک، طراحی مناسب موبایل

### راه‌اندازی روی هاست خودتان

۱. یک دیتابیس MySQL بسازید و `schema.sql` را import کنید.
۲. فایل `config.example.php` را به `config.php` کپی کنید و اطلاعات دیتابیس را وارد کنید (این فایل هرگز در گیت قرار نمی‌گیرد).
۳. فایل‌ها را روی هاست (با HTTPS) آپلود کنید.

</div>

---

## License

Copyright © 2026 Parsa Banitaba. All rights reserved. The source is public so it can be read and reviewed; see [LICENSE](LICENSE). For any other use, please [get in touch](https://parsabanitaba.ir).

<div align="center">

Made by **[Parsa Banitaba](https://parsabanitaba.ir)** · [GitHub](https://github.com/Sureiamdiamond)

</div>

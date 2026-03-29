const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const db = new sqlite3.Database(path.join(__dirname, 'r2store.db'), (err) => {
    if (err) {
        console.error('❌ خطأ في قاعدة البيانات:', err.message);
    } else {
        console.log('✅ متصل بقاعدة البيانات');
    }
});

// إنشاء الجداول
db.serialize(() => {
    // Users
    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            phone TEXT,
            is_admin INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Categories
    db.run(`
        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            icon TEXT DEFAULT '📦',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Products
    db.run(`
        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT,
            price REAL NOT NULL,
            original_price REAL,
            category TEXT,
            icon TEXT DEFAULT '📦',
            badge TEXT,
            image_url TEXT,
            stock INTEGER DEFAULT 100,
            sales INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Orders
    db.run(`
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            total_amount REAL NOT NULL,
            payment_method TEXT,
            status TEXT DEFAULT 'completed',
            extra_data TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    // Order Items
    db.run(`
        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER,
            product_id INTEGER,
            quantity INTEGER DEFAULT 1,
            price REAL,
            extra_data TEXT,
            FOREIGN KEY (order_id) REFERENCES orders(id),
            FOREIGN KEY (product_id) REFERENCES products(id)
        )
    `);

    // Payment Methods
    db.run(`
        CREATE TABLE IF NOT EXISTS payment_methods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            type TEXT NOT NULL,
            details TEXT,
            display_order INTEGER DEFAULT 0,
            is_active INTEGER DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Reviews
    db.run(`
        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            user_name TEXT,
            rating INTEGER CHECK(rating >= 1 AND rating <= 5),
            comment TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    `);

    // Discount Codes
    db.run(`
        CREATE TABLE IF NOT EXISTS discount_codes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('percent', 'fixed')),
            value REAL NOT NULL,
            description TEXT,
            is_active INTEGER DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // إدخال بيانات افتراضية
    db.run(`INSERT OR IGNORE INTO categories (name, icon) VALUES 
        ('templates', '📄'),
        ('ebooks', '📚'),
        ('software', '💻'),
        ('graphics', '🎨'),
        ('courses', '🎓')
    `);

    db.run(`INSERT OR IGNORE INTO payment_methods (name, type, details, display_order, is_active) VALUES 
        ('بطاقة ائتمان', 'card', 'Visa, MasterCard, Maestro', 1, 1),
        ('Apple Pay', 'apple_pay', 'دفع سريع وآمن', 2, 1),
        ('STC Pay', 'stc_pay', 'تحويل فوري', 3, 1),
        ('PayPal', 'paypal', 'الدفع عبر PayPal', 4, 1),
        ('تحويل بنكي', 'bank_transfer', 'البنك: الراجحي', 5, 1)
    `);

    db.run(`INSERT OR IGNORE INTO discount_codes (code, type, value, description, is_active) VALUES 
        ('WELCOME10', 'percent', 10, 'خصم ترحيبي 10%', 1),
        ('SAVE20', 'percent', 20, 'خصم 20%', 1),
        ('FIXED5', 'fixed', 5, 'خصم 5$', 1),
        ('FIXED10', 'fixed', 10, 'خصم 10$', 1),
        ('R2STORE', 'percent', 15, 'خصم 15%', 1)
    `);
});

module.exports = db;
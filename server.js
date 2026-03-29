const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'r2-store-secret-key-2024-change-in-production';

// ===== Middleware =====
app.use(cors());  // ✅ مهم جداً!
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ===== Image Upload =====
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, 'uploads', 'products');
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|gif|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            cb(null, true);
        } else {
            cb(new Error('Only images are allowed!'));
        }
    }
});

// ===== Auth Middleware =====
const authMiddleware = (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'No token provided' });

    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) return res.status(401).json({ error: 'Invalid token' });
        req.user = decoded;
        next();
    });
};

// ===== AUTH ROUTES =====
app.post('/api/register', async (req, res) => {
    const { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
        return res.status(400).json({ error: 'All required fields must be filled' });
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        
        db.run(
            'INSERT INTO users (name, email, password, phone) VALUES (?, ?, ?, ?)',
            [name, email, hashedPassword, phone || ''],
            function(err) {
                if (err) {
                    if (err.message.includes('UNIQUE constraint')) {
                        return res.status(400).json({ error: 'Email already exists' });
                    }
                    return res.status(500).json({ error: err.message });
                }

                const token = jwt.sign(
                    { id: this.lastID, email, name, isAdmin: false },
                    JWT_SECRET
                );

                res.json({
                    success: true,
                    token,
                    user: {
                        id: this.lastID,
                        name,
                        email,
                        phone: phone || '',
                        isAdmin: false
                    }
                });
            }
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    db.get('SELECT * FROM users WHERE email = ?', [email], async (err, user) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!user) return res.status(401).json({ error: 'Invalid credentials' });

        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) return res.status(401).json({ error: 'Invalid credentials' });

        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                name: user.name,
                isAdmin: user.is_admin
            },
            JWT_SECRET
        );

        res.json({
            success: true,
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                isAdmin: user.is_admin
            }
        });
    });
});

// ===== CATEGORIES ROUTES =====
app.get('/api/categories', (req, res) => {
    db.all('SELECT * FROM categories ORDER BY name', [], (err, categories) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(categories);
    });
});

app.post('/api/categories', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { name, icon } = req.body;

    if (!name) {
        return res.status(400).json({ error: 'Category name is required' });
    }

    db.run(
        'INSERT INTO categories (name, icon) VALUES (?, ?)',
        [name, icon || '📦'],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, id: this.lastID, name, icon });
        }
    );
});

app.delete('/api/categories/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.run('DELETE FROM categories WHERE id = ?', [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ===== PRODUCTS ROUTES =====
app.get('/api/products', (req, res) => {
    db.all('SELECT * FROM products ORDER BY created_at DESC', [], (err, products) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(products);
    });
});

app.post('/api/products', authMiddleware, upload.single('image'), (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { title, description, price, original_price, category, icon, badge, stock } = req.body;
    const image_url = req.file ? `/uploads/products/${req.file.filename}` : '';

    if (!title || !price) {
        return res.status(400).json({ error: 'Title and price are required' });
    }

    db.run(
        `INSERT INTO products (title, description, price, original_price, category, icon, badge, image_url, stock)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            title,
            description || '',
            parseFloat(price),
            original_price ? parseFloat(original_price) : null,
            category || '',
            icon || '📦',
            badge || '',
            image_url,
            parseInt(stock) || 0
        ],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, id: this.lastID });
        }
    );
});

app.delete('/api/products/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.get('SELECT image_url FROM products WHERE id = ?', [req.params.id], (err, row) => {
        if (err) return res.status(500).json({ error: err.message });
        
        if (row && row.image_url) {
            const imagePath = path.join(__dirname, row.image_url);
            if (fs.existsSync(imagePath)) {
                fs.unlinkSync(imagePath);
            }
        }

        db.run('DELETE FROM products WHERE id = ?', [req.params.id], function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        });
    });
});

// ===== PAYMENT METHODS ROUTES =====
app.get('/api/payment-methods', (req, res) => {
    db.all(
        'SELECT DISTINCT * FROM payment_methods WHERE is_active = 1 ORDER BY display_order, id',
        [],
        (err, methods) => {
            if (err) return res.status(500).json({ error: err.message });
            
            // Remove duplicates based on type
            const uniqueMethods = [];
            const seenTypes = new Set();
            
            methods.forEach(method => {
                if (!seenTypes.has(method.type)) {
                    seenTypes.add(method.type);
                    uniqueMethods.push(method);
                }
            });
            
            res.json(uniqueMethods);
        }
    );
});

app.post('/api/payment-methods', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { name, type, details, display_order } = req.body;

    if (!name || !type) {
        return res.status(400).json({ error: 'Name and type are required' });
    }

    db.run(
        'INSERT INTO payment_methods (name, type, details, display_order) VALUES (?, ?, ?, ?)',
        [name, type, details || '', display_order || 0],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, id: this.lastID });
        }
    );
});

app.put('/api/payment-methods/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { name, type, details, is_active, display_order } = req.body;

    db.run(
        `UPDATE payment_methods 
         SET name = ?, type = ?, details = ?, is_active = ?, display_order = ?
         WHERE id = ?`,
        [
            name,
            type,
            details,
            is_active !== undefined ? is_active : 1,
            display_order || 0,
            req.params.id
        ],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true });
        }
    );
});

app.delete('/api/payment-methods/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.run('DELETE FROM payment_methods WHERE id = ?', [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ===== CHECKOUT ROUTES =====
app.post('/api/checkout', authMiddleware, (req, res) => {
    const { items, payment_method, total_amount, extra_data } = req.body;
    const user_id = req.user.id;

    if (!items || items.length === 0) {
        return res.status(400).json({ error: 'Cart is empty' });
    }

    if (!payment_method) {
        return res.status(400).json({ error: 'Payment method is required' });
    }

    db.run(
        'INSERT INTO orders (user_id, total_amount, payment_method, status, extra_data) VALUES (?, ?, ?, ?, ?)',
        [user_id, total_amount, payment_method, 'completed', JSON.stringify(extra_data || {})],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });

            const order_id = this.lastID;

            const stmt = db.prepare(
                'INSERT INTO order_items (order_id, product_id, quantity, price, extra_data) VALUES (?, ?, ?, ?, ?)'
            );

            items.forEach(item => {
                const itemExtraData = item.extra_data ? JSON.stringify(item.extra_data) : null;
                stmt.run(order_id, item.product_id, item.quantity, item.price, itemExtraData);
                db.run('UPDATE products SET sales = sales + ? WHERE id = ?', [item.quantity, item.product_id]);
            });

            stmt.finalize();

            db.get('SELECT email, name FROM users WHERE id = ?', [user_id], (err, user) => {
                res.json({
                    success: true,
                    order_id: 'R2-' + order_id,
                    message: 'تم إنشاء الطلب بنجاح',
                    user_email: user?.email
                });
            });
        }
    );
});

app.get('/api/my-orders', authMiddleware, (req, res) => {
    db.all(
        `SELECT o.*, GROUP_CONCAT(p.title) as products
         FROM orders o
         LEFT JOIN order_items oi ON o.id = oi.order_id
         LEFT JOIN products p ON oi.product_id = p.id
         WHERE o.user_id = ?
         GROUP BY o.id
         ORDER BY o.created_at DESC`,
        [req.user.id],
        (err, orders) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(orders);
        }
    );
});

// ===== REVIEWS ROUTES =====
app.post('/api/reviews', authMiddleware, (req, res) => {
    const { rating, comment } = req.body;
    const user_id = req.user.id;
    const user_name = req.user.name;

    if (!rating || !comment) {
        return res.status(400).json({ error: 'Rating and comment are required' });
    }

    db.run(
        'INSERT INTO reviews (user_id, user_name, rating, comment) VALUES (?, ?, ?, ?)',
        [user_id, user_name, parseInt(rating), comment],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, id: this.lastID });
        }
    );
});

app.get('/api/reviews', (req, res) => {
    db.all('SELECT * FROM reviews ORDER BY created_at DESC', [], (err, reviews) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(reviews);
    });
});

// ===== STATS ROUTES =====
app.get('/api/stats', (req, res) => {
    const stats = {};

    db.get('SELECT COUNT(*) as count FROM products', [], (err, row) => {
        stats.products = row?.count || 0;

        db.get('SELECT COUNT(*) as count FROM orders', [], (err, row) => {
            stats.orders = row?.count || 0;

            db.get('SELECT COUNT(*) as count FROM users', [], (err, row) => {
                stats.users = row?.count || 0;

                db.get('SELECT SUM(total_amount) as total FROM orders', [], (err, row) => {
                    stats.revenue = row?.total || 0;

                    db.get('SELECT COUNT(*) as count FROM reviews', [], (err, row) => {
                        stats.reviews = row?.count || 0;
                        res.json(stats);
                    });
                });
            });
        });
    });
});

// ===== ADMIN ROUTES =====
app.get('/api/admin/dashboard', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const stats = {};

    db.get('SELECT COUNT(*) as count FROM products', [], (err, row) => {
        stats.products = row?.count || 0;

        db.get('SELECT COUNT(*) as count FROM orders', [], (err, row) => {
            stats.orders = row?.count || 0;

            db.get('SELECT COUNT(*) as count FROM users', [], (err, row) => {
                stats.users = row?.count || 0;

                db.get('SELECT SUM(total_amount) as total FROM orders', [], (err, row) => {
                    stats.revenue = row?.total || 0;

                    db.get('SELECT COUNT(*) as count FROM reviews', [], (err, row) => {
                        stats.reviews = row?.count || 0;
                        res.json(stats);
                    });
                });
            });
        });
    });
});

app.get('/api/admin/users', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.all('SELECT id, name, email, phone, is_admin, created_at FROM users ORDER BY created_at DESC', [], (err, users) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(users);
    });
});

app.get('/api/admin/orders', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.all(`
        SELECT o.*, u.name as user_name, u.email as user_email 
        FROM orders o 
        LEFT JOIN users u ON o.user_id = u.id 
        ORDER BY o.created_at DESC
    `, [], (err, orders) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(orders);
    });
});

app.get('/api/admin/reviews', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.all('SELECT * FROM reviews ORDER BY created_at DESC', [], (err, reviews) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(reviews);
    });
});

app.delete('/api/admin/reviews/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.run('DELETE FROM reviews WHERE id = ?', [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

app.get('/api/admin/discount-codes', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.all('SELECT * FROM discount_codes ORDER BY created_at DESC', [], (err, codes) => {
        if (err) {
            const defaultCodes = [
                { code: 'WELCOME10', type: 'percent', value: 10, description: 'خصم ترحيبي 10%', is_active: 1 },
                { code: 'SAVE20', type: 'percent', value: 20, description: 'خصم 20%', is_active: 1 },
                { code: 'FIXED5', type: 'fixed', value: 5, description: 'خصم 5$', is_active: 1 },
                { code: 'FIXED10', type: 'fixed', value: 10, description: 'خصم 10$', is_active: 1 },
                { code: 'R2STORE', type: 'percent', value: 15, description: 'خصم 15%', is_active: 1 }
            ];
            return res.json(defaultCodes);
        }
        res.json(codes);
    });
});

app.post('/api/admin/discount-codes', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    const { code, type, value, description, is_active } = req.body;

    if (!code || !type || value === undefined) {
        return res.status(400).json({ error: 'Required fields missing' });
    }

    db.run(
        'INSERT INTO discount_codes (code, type, value, description, is_active) VALUES (?, ?, ?, ?, ?)',
        [code.toUpperCase(), type, value, description || '', is_active !== undefined ? is_active : 1],
        function(err) {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ success: true, id: this.lastID });
        }
    );
});

app.delete('/api/admin/discount-codes/:id', authMiddleware, (req, res) => {
    if (!req.user.isAdmin) {
        return res.status(403).json({ error: 'Admin access required' });
    }

    db.run('DELETE FROM discount_codes WHERE id = ?', [req.params.id], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// ===== Start Server =====
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📁 Uploads directory: ${path.join(__dirname, 'uploads', 'products')}`);
});
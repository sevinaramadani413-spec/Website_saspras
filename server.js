"use strict";

const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// =====================================
// KONFIGURASI DATABASE
// =====================================

const dbConfig = {
    host: "localhost",
    user: "root",
    password: "",
    database: "peminjaman_sekolah"
};

let db;
let userNameColumn = "nama";

const sessions = new Map();

// =====================================
// KONEKSI DATABASE
// =====================================

async function connectDatabase() {
    db = await mysql.createPool({
        ...dbConfig,
        waitForConnections: true,
        connectionLimit: 10
    });

    // Tabel pengguna
    await db.execute(`
        CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            username VARCHAR(100) NOT NULL UNIQUE,
            password VARCHAR(255) NOT NULL,
            nama VARCHAR(150) NOT NULL,
            role VARCHAR(30) NOT NULL
        )
    `);

    // Tabel barang
    await db.execute(`
        CREATE TABLE IF NOT EXISTS barang (
            id INT AUTO_INCREMENT PRIMARY KEY,
            kode_barang VARCHAR(100) NOT NULL UNIQUE,
            nama_barang VARCHAR(150) NOT NULL,
            kategori VARCHAR(100) NOT NULL,
            jumlah INT NOT NULL DEFAULT 0,
            kondisi VARCHAR(100) NOT NULL
        )
    `);

    // Tabel peminjaman
    await db.execute(`
        CREATE TABLE IF NOT EXISTS peminjaman (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nama_peminjam VARCHAR(150) NOT NULL,
            kelas VARCHAR(100) NOT NULL,
            barang_id INT NOT NULL,
            jumlah INT NOT NULL,
            tanggal_pinjam DATE NOT NULL,
            tanggal_kembali DATE NOT NULL,
            status VARCHAR(50) NOT NULL DEFAULT 'Dipinjam',
            user_id INT NULL
        )
    `);

    // Deteksi kolom nama pada tabel users lama
    const [columns] = await db.execute(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = ?
        AND TABLE_NAME = 'users'
    `, [dbConfig.database]);

    const columnNames = columns.map(item => item.COLUMN_NAME);

    if (columnNames.includes("nama")) {
        userNameColumn = "nama";
    } else if (columnNames.includes("name")) {
        userNameColumn = "name";
    } else {
        throw new Error("Kolom nama pada tabel users tidak ditemukan.");
    }

    // Tambahkan user_id jika belum tersedia
    if (!columnNames.includes("user_id")) {
        try {
            await db.execute(`
                ALTER TABLE peminjaman
                ADD COLUMN user_id INT NULL
            `);
        } catch (error) {
            if (error.code !== "ER_DUP_FIELDNAME") throw error;
        }
    }

    // Buat admin awal jika belum ada
    const [admin] = await db.execute(
        "SELECT id FROM users WHERE username = ?",
        ["admin"]
    );

    if (admin.length === 0) {
        const password = await bcrypt.hash("admin123", 10);

        await db.execute(
            `INSERT INTO users
            (username, password, ${userNameColumn}, role)
            VALUES (?, ?, ?, ?)`,
            ["admin", password, "Administrator", "admin"]
        );

        console.log("Admin awal berhasil dibuat.");
        console.log("Username: admin");
        console.log("Password: admin123");
    }

    console.log("Database berhasil terhubung.");
    console.log("Kolom nama pengguna:", userNameColumn);
}

// =====================================
// AUTENTIKASI
// =====================================

function authRequired(req, res, next) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith("Bearer ")) {
        return res.status(401).json({
            message: "Silakan login terlebih dahulu."
        });
    }

    const token = header.split(" ")[1];
    const user = sessions.get(token);

    if (!user) {
        return res.status(401).json({
            message: "Sesi login tidak valid."
        });
    }

    req.user = user;
    req.token = token;

    next();
}

function allowRoles(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Kamu tidak memiliki hak akses."
            });
        }

        next();
    };
}

// =====================================
// HALAMAN UTAMA
// =====================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// =====================================
// LOGIN
// =====================================

app.post("/api/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({
                message: "Username dan password wajib diisi."
            });
        }

        const [users] = await db.execute(
            "SELECT * FROM users WHERE username = ?",
            [username]
        );

        if (users.length === 0) {
            return res.status(401).json({
                message: "Username atau password salah."
            });
        }

        const user = users[0];

        const cocok = await bcrypt.compare(
            password,
            user.password
        );

        if (!cocok) {
            return res.status(401).json({
                message: "Username atau password salah."
            });
        }

        const token = crypto.randomBytes(32).toString("hex");

        const dataUser = {
            id: user.id,
            username: user.username,
            name: user[userNameColumn],
            role: user.role
        };

        sessions.set(token, dataUser);

        res.json({
            message: "Login berhasil.",
            token,
            user: dataUser
        });

    } catch (error) {
        console.error("LOGIN:", error);

        res.status(500).json({
            message: "Terjadi kesalahan saat login."
        });
    }
});

// =====================================
// LOGOUT
// =====================================

app.post("/api/logout", authRequired, (req, res) => {
    sessions.delete(req.token);

    res.json({
        message: "Logout berhasil."
    });
});

// =====================================
// DATA BARANG
// =====================================

app.get("/api/barang", authRequired, async (req, res) => {
    try {
        const [rows] = await db.execute(
            "SELECT * FROM barang ORDER BY id DESC"
        );

        res.json(rows);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Gagal mengambil data barang."
        });
    }
});

// TAMBAH BARANG

app.post(
    "/api/barang",
    authRequired,
    allowRoles("admin", "petugas"),
    async (req, res) => {
        try {
            const {
                kode_barang,
                nama_barang,
                kategori,
                jumlah,
                kondisi
            } = req.body;

            if (
                !kode_barang ||
                !nama_barang ||
                !kategori ||
                !kondisi ||
                !Number.isInteger(Number(jumlah)) ||
                Number(jumlah) < 1
            ) {
                return res.status(400).json({
                    message: "Data barang belum lengkap."
                });
            }

            await db.execute(
                `INSERT INTO barang
                (kode_barang, nama_barang, kategori, jumlah, kondisi)
                VALUES (?, ?, ?, ?, ?)`,
                [
                    kode_barang,
                    nama_barang,
                    kategori,
                    Number(jumlah),
                    kondisi
                ]
            );

            res.json({
                message: "Barang berhasil ditambahkan."
            });

        } catch (error) {
            console.error(error);

            res.status(400).json({
                message: error.code === "ER_DUP_ENTRY"
                    ? "Kode barang sudah digunakan."
                    : "Gagal menambahkan barang."
            });
        }
    }
);

// HAPUS BARANG

app.delete(
    "/api/barang/:id",
    authRequired,
    allowRoles("admin", "petugas"),
    async (req, res) => {
        try {
            const [pinjaman] = await db.execute(
                `SELECT id FROM peminjaman
                 WHERE barang_id = ? AND status = 'Dipinjam'`,
                [req.params.id]
            );

            if (pinjaman.length > 0) {
                return res.status(400).json({
                    message: "Barang masih sedang dipinjam."
                });
            }

            const [hasil] = await db.execute(
                "DELETE FROM barang WHERE id = ?",
                [req.params.id]
            );

            if (hasil.affectedRows === 0) {
                return res.status(404).json({
                    message: "Barang tidak ditemukan."
                });
            }

            res.json({
                message: "Barang berhasil dihapus."
            });

        } catch (error) {
            console.error(error);

            res.status(500).json({
                message: "Gagal menghapus barang."
            });
        }
    }
);

// =====================================
// DATA PEMINJAMAN
// =====================================

app.get("/api/peminjaman", authRequired, async (req, res) => {
    try {
        let sql = `
            SELECT p.*, b.nama_barang
            FROM peminjaman p
            JOIN barang b ON p.barang_id = b.id
        `;

        const params = [];

        if (["guru", "siswa"].includes(req.user.role)) {
            sql += " WHERE p.user_id = ?";
            params.push(req.user.id);
        }

        sql += " ORDER BY p.id DESC";

        const [rows] = await db.execute(sql, params);

        res.json(rows);

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: "Gagal mengambil data peminjaman."
        });
    }
});

// TAMBAH PEMINJAMAN

app.post("/api/peminjaman", authRequired, async (req, res) => {
    const connection = await db.getConnection();

    try {
        let {
            nama_peminjam,
            kelas,
            barang_id,
            jumlah,
            tanggal_pinjam,
            tanggal_kembali
        } = req.body;

        if (
            !kelas ||
            !barang_id ||
            !Number.isInteger(Number(jumlah)) ||
            Number(jumlah) < 1 ||
            !tanggal_pinjam ||
            !tanggal_kembali
        ) {
            return res.status(400).json({
                message: "Lengkapi data peminjaman."
            });
        }

        if (tanggal_kembali < tanggal_pinjam) {
            return res.status(400).json({
                message: "Tanggal pengembalian tidak valid."
            });
        }

        if (["guru", "siswa"].includes(req.user.role)) {
            nama_peminjam = req.user.name;
        }

        if (!nama_peminjam) {
            return res.status(400).json({
                message: "Nama peminjam wajib diisi."
            });
        }

        await connection.beginTransaction();

        const [barang] = await connection.execute(
            "SELECT * FROM barang WHERE id = ? FOR UPDATE",
            [barang_id]
        );

        if (barang.length === 0) {
            await connection.rollback();

            return res.status(404).json({
                message: "Barang tidak ditemukan."
            });
        }

        if (Number(barang[0].jumlah) < Number(jumlah)) {
            await connection.rollback();

            return res.status(400).json({
                message: "Stok barang tidak mencukupi."
            });
        }

        await connection.execute(
            `INSERT INTO peminjaman
            (nama_peminjam, kelas, barang_id, jumlah,
            tanggal_pinjam, tanggal_kembali, status, user_id)
            VALUES (?, ?, ?, ?, ?, ?, 'Dipinjam', ?)`,
            [
                nama_peminjam,
                kelas,
                barang_id,
                Number(jumlah),
                tanggal_pinjam,
                tanggal_kembali,
                req.user.id
            ]
        );

        await connection.execute(
            "UPDATE barang SET jumlah = jumlah - ? WHERE id = ?",
            [Number(jumlah), barang_id]
        );

        await connection.commit();

        res.json({
            message: "Peminjaman berhasil disimpan."
        });

    } catch (error) {
        await connection.rollback();

        console.error(error);

        res.status(500).json({
            message: "Gagal menyimpan peminjaman."
        });

    } finally {
        connection.release();
    }
});

// =====================================
// PENGEMBALIAN
// =====================================

app.patch(
    "/api/peminjaman/:id/kembali",
    authRequired,
    allowRoles("admin", "petugas"),
    async (req, res) => {
        const connection = await db.getConnection();

        try {
            await connection.beginTransaction();

            const [rows] = await connection.execute(
                "SELECT * FROM peminjaman WHERE id = ? FOR UPDATE",
                [req.params.id]
            );

            if (rows.length === 0) {
                await connection.rollback();

                return res.status(404).json({
                    message: "Data peminjaman tidak ditemukan."
                });
            }

            const pinjaman = rows[0];

            if (pinjaman.status === "Dikembalikan") {
                await connection.rollback();

                return res.status(400).json({
                    message: "Barang sudah dikembalikan."
                });
            }

            await connection.execute(
                `UPDATE peminjaman
                 SET status = 'Dikembalikan'
                 WHERE id = ?`,
                [req.params.id]
            );

            await connection.execute(
                "UPDATE barang SET jumlah = jumlah + ? WHERE id = ?",
                [pinjaman.jumlah, pinjaman.barang_id]
            );

            await connection.commit();

            res.json({
                message: "Barang berhasil dikembalikan."
            });

        } catch (error) {
            await connection.rollback();

            console.error(error);

            res.status(500).json({
                message: "Gagal memproses pengembalian."
            });

        } finally {
            connection.release();
        }
    }
);

// =====================================
// KELOLA PENGGUNA
// =====================================

// DAFTAR PENGGUNA

app.get(
    "/api/users",
    authRequired,
    allowRoles("admin"),
    async (req, res) => {
        try {
            const [rows] = await db.execute(
                `SELECT id, username,
                ${userNameColumn} AS name, role
                FROM users ORDER BY id DESC`
            );

            res.json(rows);

        } catch (error) {
            console.error(error);

            res.status(500).json({
                message: "Gagal mengambil data pengguna."
            });
        }
    }
);

// TAMBAH PENGGUNA

app.post(
    "/api/users",
    authRequired,
    allowRoles("admin"),
    async (req, res) => {
        try {
            const {
                nama,
                name,
                username,
                password,
                role
            } = req.body;

            const namaPengguna = nama || name;

            if (
                !namaPengguna ||
                !username ||
                !password ||
                password.length < 6
            ) {
                return res.status(400).json({
                    message: "Lengkapi data. Password minimal 6 karakter."
                });
            }

            if (!["petugas", "guru", "siswa"].includes(role)) {
                return res.status(400).json({
                    message: "Hak akses tidak valid."
                });
            }

            const hash = await bcrypt.hash(password, 10);

            await db.execute(
                `INSERT INTO users
                (username, password, ${userNameColumn}, role)
                VALUES (?, ?, ?, ?)`,
                [
                    username.trim(),
                    hash,
                    namaPengguna.trim(),
                    role
                ]
            );

            res.json({
                message: "Akun berhasil dibuat."
            });

        } catch (error) {
            console.error(error);

            res.status(400).json({
                message: error.code === "ER_DUP_ENTRY"
                    ? "Username sudah digunakan."
                    : error.message
            });
        }
    }
);

// HAPUS PENGGUNA

app.delete(
    "/api/users/:id",
    authRequired,
    allowRoles("admin"),
    async (req, res) => {
        try {
            const id = Number(req.params.id);

            if (id === Number(req.user.id)) {
                return res.status(400).json({
                    message: "Akun yang sedang digunakan tidak bisa dihapus."
                });
            }

            const [hasil] = await db.execute(
                "DELETE FROM users WHERE id = ? AND role != 'admin'",
                [id]
            );

            if (hasil.affectedRows === 0) {
                return res.status(404).json({
                    message: "Pengguna tidak ditemukan."
                });
            }

            res.json({
                message: "Pengguna berhasil dihapus."
            });

        } catch (error) {
            console.error(error);

            res.status(500).json({
                message: "Gagal menghapus pengguna."
            });
        }
    }
);

// =====================================
// JALANKAN SERVER
// =====================================

const PORT = 3000;

connectDatabase()
    .then(() => {
        app.listen(PORT, () => {
            console.log("================================");
            console.log("SATFRASGO BERHASIL DIJALANKAN");
            console.log(`Buka http://localhost:${PORT}`);
            console.log("================================");
        });
    })
    .catch(error => {
        console.error("DATABASE ERROR:");
        console.error(error);
    });
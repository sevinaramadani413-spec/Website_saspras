"use strict";

const API = "http://localhost:3000/api";

let token = sessionStorage.getItem("token") || "";
let currentUser = JSON.parse(sessionStorage.getItem("currentUser") || "null");

let daftarBarang = [];
let daftarPeminjaman = [];
let daftarPengguna = [];

// =====================================
// FUNGSI API
// =====================================

async function api(url, options = {}) {
    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(API + url, {
        ...options,
        headers
    });

    const hasil = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(hasil.message || hasil.error || "Terjadi kesalahan.");
    }

    return hasil;
}

function pesan(error) {
    alert(error.message || "Terjadi kesalahan.");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// =====================================
// LOGIN DAN LOGOUT
// =====================================

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("loginForm").addEventListener("submit", login);

    document.getElementById("logoutButton").addEventListener("click", logout);

    document.getElementById("btnTambahBarang").addEventListener("click", () => {
        document.getElementById("formBarang").classList.remove("hidden");
    });

    document.getElementById("btnBatalBarang").addEventListener("click", () => {
        document.getElementById("formBarang").classList.add("hidden");
        document.getElementById("barangForm").reset();
    });

    document.getElementById("barangForm").addEventListener("submit", simpanBarang);

    document.getElementById("peminjamanForm").addEventListener("submit", simpanPeminjaman);

    document.getElementById("btnCetakPeminjaman").addEventListener("click", cetakPeminjaman);

    document.getElementById("btnCetakPengembalian").addEventListener("click", cetakPengembalian);

    document.querySelectorAll(".menu a[data-page]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            pindahHalaman(link.dataset.page);
        });
    });

    if (token && currentUser) {
        tampilkanAplikasi();
    }
});

async function login(event) {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    try {
        const hasil = await api("/login", {
            method: "POST",
            body: JSON.stringify({ username, password })
        });

        token = hasil.token;
        currentUser = hasil.user;

        sessionStorage.setItem("token", token);
        sessionStorage.setItem("currentUser", JSON.stringify(currentUser));

        tampilkanAplikasi();

    } catch (error) {
        pesan(error);
    }
}

function logout() {
    sessionStorage.clear();
    token = "";
    currentUser = null;

    document.getElementById("appShell").classList.add("hidden");
    document.getElementById("loginScreen").classList.remove("hidden");
    document.getElementById("loginForm").reset();
}

// =====================================
// TAMPILAN APLIKASI
// =====================================

function tampilkanAplikasi() {
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("appShell").classList.remove("hidden");

    document.getElementById("adminName").textContent =
        currentUser.name || currentUser.username;

    aturHakAkses();
    buatMenuPengguna();
    pindahHalaman("dashboard");
    muatSemuaData();
}

function aturHakAkses() {
    const role = currentUser.role;

    const menuBarang = document.getElementById("menuBarang");
    const menuPengembalian = document.getElementById("menuPengembalian");

    if (role === "guru" || role === "siswa") {
        menuBarang.style.display = "none";
        menuPengembalian.style.display = "none";
        document.getElementById("btnTambahBarang").style.display = "none";
        document.getElementById("btnCetakPengembalian").style.display = "none";
    } else {
        menuBarang.style.display = "";
        menuPengembalian.style.display = "";
        document.getElementById("btnTambahBarang").style.display = "";
        document.getElementById("btnCetakPengembalian").style.display = "";
    }
}

function pindahHalaman(nama) {
    document.querySelectorAll(".page").forEach(page => {
        page.classList.remove("active");
    });

    const halaman = document.getElementById(nama);

    if (!halaman) return;

    halaman.classList.add("active");

    document.querySelectorAll(".menu a").forEach(link => {
        link.classList.toggle("active", link.dataset.page === nama);
    });

    const judul = {
        dashboard: "Dashboard",
        barang: "Data Barang",
        peminjaman: "Peminjaman",
        pengembalian: "Pengembalian",
        riwayat: "Riwayat",
        pengguna: "Kelola Pengguna"
    };

    document.getElementById("pageTitle").textContent = judul[nama] || nama;

    if (nama === "barang") muatBarang();
    if (nama === "peminjaman") isiPilihanBarang();
    if (nama === "pengembalian" || nama === "riwayat") muatPeminjaman();
    if (nama === "pengguna") muatPengguna();
}

// =====================================
// MEMUAT SEMUA DATA
// =====================================

async function muatSemuaData() {
    await muatBarang();
    await muatPeminjaman();
}

// =====================================
// DATA BARANG
// =====================================

async function muatBarang() {
    try {
        const hasil = await api("/barang");
        daftarBarang = Array.isArray(hasil) ? hasil : hasil.data || [];

        const tbody = document.getElementById("barangBody");

        tbody.innerHTML = daftarBarang.length
            ? daftarBarang.map((barang, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeHTML(barang.kode_barang)}</td>
                    <td>${escapeHTML(barang.nama_barang)}</td>
                    <td>${escapeHTML(barang.kategori)}</td>
                    <td>${barang.jumlah}</td>
                    <td>${escapeHTML(barang.kondisi)}</td>
                    <td>
                        ${["admin", "petugas"].includes(currentUser.role)
                            ? `<button class="btn-delete" onclick="hapusBarang(${barang.id})">
                                <i class="fas fa-trash"></i>
                               </button>`
                            : "-"}
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="7">Belum ada data barang.</td></tr>`;

        isiPilihanBarang();
        hitungDashboard();

    } catch (error) {
        pesan(error);
    }
}

async function simpanBarang(event) {
    event.preventDefault();

    const data = {
        kode_barang: document.getElementById("kodeBarang").value.trim(),
        nama_barang: document.getElementById("namaBarang").value.trim(),
        kategori: document.getElementById("kategoriBarang").value.trim(),
        jumlah: Number(document.getElementById("jumlahBarang").value),
        kondisi: document.getElementById("kondisiBarang").value
    };

    try {
        await api("/barang", {
            method: "POST",
            body: JSON.stringify(data)
        });

        alert("Barang berhasil ditambahkan!");

        document.getElementById("barangForm").reset();
        document.getElementById("formBarang").classList.add("hidden");

        await muatBarang();

    } catch (error) {
        pesan(error);
    }
}

async function hapusBarang(id) {
    if (!confirm("Yakin ingin menghapus barang ini?")) return;

    try {
        await api(`/barang/${id}`, {
            method: "DELETE"
        });

        alert("Barang berhasil dihapus!");
        await muatBarang();

    } catch (error) {
        pesan(error);
    }
}

// =====================================
// PILIHAN BARANG
// =====================================

function isiPilihanBarang() {
    const select = document.getElementById("pilihBarang");

    if (!select) return;

    const pilihanSebelumnya = select.value;

    select.innerHTML = `<option value="">Pilih barang</option>`;

    daftarBarang.forEach(barang => {
        if (Number(barang.jumlah) > 0) {
            select.innerHTML += `
                <option value="${barang.id}">
                    ${escapeHTML(barang.nama_barang)}
                    (Stok: ${barang.jumlah})
                </option>
            `;
        }
    });

    select.value = pilihanSebelumnya;
}

// =====================================
// PEMINJAMAN
// =====================================

async function simpanPeminjaman(event) {
    event.preventDefault();

    const data = {
        nama_peminjam: document.getElementById("namaPeminjam").value.trim(),
        kelas: document.getElementById("kelasPeminjam").value.trim(),
        barang_id: Number(document.getElementById("pilihBarang").value),
        jumlah: Number(document.getElementById("jumlahPinjam").value),
        tanggal_pinjam: document.getElementById("tanggalPinjam").value,
        tanggal_kembali: document.getElementById("tanggalKembali").value
    };

    if (!data.barang_id) {
        alert("Silakan pilih barang terlebih dahulu.");
        return;
    }

    const barang = daftarBarang.find(item => item.id == data.barang_id);

    if (!barang || data.jumlah > Number(barang.jumlah)) {
        alert("Jumlah peminjaman melebihi stok tersedia.");
        return;
    }

    if (data.tanggal_kembali < data.tanggal_pinjam) {
        alert("Tanggal pengembalian tidak boleh sebelum tanggal pinjam.");
        return;
    }

    try {
        await api("/peminjaman", {
            method: "POST",
            body: JSON.stringify(data)
        });

        alert("Pengajuan peminjaman berhasil!");

        document.getElementById("peminjamanForm").reset();

        await muatSemuaData();

    } catch (error) {
        pesan(error);
    }
}

// =====================================
// RIWAYAT DAN PENGEMBALIAN
// =====================================

async function muatPeminjaman() {
    try {
        const hasil = await api("/peminjaman");

        daftarPeminjaman = Array.isArray(hasil) ? hasil : hasil.data || [];

        const riwayatBody = document.getElementById("riwayatBody");
        const pengembalianBody = document.getElementById("pengembalianBody");

        riwayatBody.innerHTML = daftarPeminjaman.length
            ? daftarPeminjaman.map((item, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeHTML(item.nama_peminjam)}</td>
                    <td>${escapeHTML(item.kelas)}</td>
                    <td>${escapeHTML(item.nama_barang)}</td>
                    <td>${item.jumlah}</td>
                    <td>${escapeHTML(item.tanggal_pinjam)}</td>
                    <td>${escapeHTML(item.tanggal_kembali)}</td>
                    <td>${escapeHTML(item.status)}</td>
                </tr>
            `).join("")
            : `<tr><td colspan="8">Belum ada riwayat.</td></tr>`;

        const dataPengembalian = daftarPeminjaman.filter(
            item => item.status === "Dipinjam"
        );

        pengembalianBody.innerHTML = dataPengembalian.length
            ? dataPengembalian.map((item, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeHTML(item.nama_peminjam)}</td>
                    <td>${escapeHTML(item.nama_barang)}</td>
                    <td>${item.jumlah}</td>
                    <td>${escapeHTML(item.tanggal_pinjam)}</td>
                    <td>${escapeHTML(item.status)}</td>
                    <td>
                        ${["admin", "petugas"].includes(currentUser.role)
                            ? `<button class="btn-primary" onclick="kembalikanBarang(${item.id})">
                                Kembalikan
                               </button>`
                            : "-"}
                    </td>
                </tr>
            `).join("")
            : `<tr><td colspan="7">Tidak ada barang yang sedang dipinjam.</td></tr>`;

        hitungDashboard();

    } catch (error) {
        pesan(error);
    }
}

async function kembalikanBarang(id) {
    if (!confirm("Konfirmasi pengembalian barang?")) return;

    try {
        await api(`/peminjaman/${id}/kembali`, {
            method: "PATCH"
        });

        alert("Barang berhasil dikembalikan!");

        await muatSemuaData();

    } catch (error) {
        pesan(error);
    }
}

// =====================================
// DASHBOARD
// =====================================

function hitungDashboard() {
    document.getElementById("totalBarang").textContent = daftarBarang.length;

    const tersedia = daftarBarang.reduce(
        (total, item) => total + Number(item.jumlah),
        0
    );

    const dipinjam = daftarPeminjaman
        .filter(item => item.status === "Dipinjam")
        .reduce((total, item) => total + Number(item.jumlah), 0);

    const kembali = daftarPeminjaman
        .filter(item => item.status === "Dikembalikan")
        .reduce((total, item) => total + Number(item.jumlah), 0);

    document.getElementById("barangTersedia").textContent = tersedia;
    document.getElementById("barangDipinjam").textContent = dipinjam;
    document.getElementById("barangKembali").textContent = kembali;
}

// =====================================
// CETAK LAPORAN
// =====================================

function cetakTabel(judul, header, data) {
    const jendela = window.open("", "_blank");

    if (!jendela) {
        alert("Izinkan pop-up browser untuk mencetak laporan.");
        return;
    }

    jendela.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>${judul}</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 25px;
                }

                h2 {
                    text-align: center;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-top: 20px;
                }

                th, td {
                    border: 1px solid #333;
                    padding: 9px;
                    text-align: left;
                }

                th {
                    background: #dceaff;
                }
            </style>
        </head>
        <body>
            <h2>${judul}</h2>
            <table>
                <thead>
                    <tr>${header.map(item => `<th>${item}</th>`).join("")}</tr>
                </thead>
                <tbody>
                    ${data.map(row => `
                        <tr>${row.map(item => `<td>${escapeHTML(item)}</td>`).join("")}</tr>
                    `).join("")}
                </tbody>
            </table>
        </body>
        </html>
    `);

    jendela.document.close();
    jendela.focus();
    jendela.print();
}

function cetakPeminjaman() {
    const data = daftarPeminjaman.map((item, index) => [
        index + 1,
        item.nama_peminjam,
        item.kelas,
        item.nama_barang,
        item.jumlah,
        item.tanggal_pinjam,
        item.tanggal_kembali,
        item.status
    ]);

    cetakTabel(
        "Laporan Riwayat Peminjaman SASPRAS",
        ["No", "Peminjam", "Kelas", "Barang", "Jumlah", "Tanggal Pinjam", "Tanggal Kembali", "Status"],
        data
    );
}

function cetakPengembalian() {
    const data = daftarPeminjaman
        .filter(item => item.status === "Dikembalikan")
        .map((item, index) => [
            index + 1,
            item.nama_peminjam,
            item.nama_barang,
            item.jumlah,
            item.tanggal_pinjam,
            item.tanggal_kembali,
            item.status
        ]);

    cetakTabel(
        "Laporan Pengembalian SASPRAS",
        ["No", "Peminjam", "Barang", "Jumlah", "Tanggal Pinjam", "Tanggal Kembali", "Status"],
        data
    );
}

// =====================================
// KELOLA PENGGUNA
// =====================================

function buatMenuPengguna() {
    const menu = document.getElementById("menuPengguna");

    if (currentUser.role !== "admin") {
        menu.style.display = "none";
        return;
    }

    menu.style.display = "";

    if (document.getElementById("pengguna")) return;

    const halaman = document.createElement("section");

    halaman.id = "pengguna";
    halaman.className = "page";

    halaman.innerHTML = `
        <div class="section-heading">
            <div>
                <h2>Kelola Pengguna</h2>
                <p>Tambahkan akun Petugas, Guru, dan Siswa.</p>
            </div>
        </div>

        <div class="form-card">
            <h3>Tambah Akun Pengguna</h3>

            <form id="formPengguna">
                <div class="form-grid">
                    <div class="input-group">
                        <label>Nama Lengkap</label>
                        <input type="text" id="userNama" required>
                    </div>

                    <div class="input-group">
                        <label>Username</label>
                        <input type="text" id="userUsername" required>
                    </div>

                    <div class="input-group">
                        <label>Password</label>
                        <input type="password" id="userPassword" minlength="6" required>
                    </div>

                    <div class="input-group">
                        <label>Hak Akses</label>
                        <select id="userRole" required>
                            <option value="">Pilih hak akses</option>
                            <option value="petugas">Petugas</option>
                            <option value="guru">Guru</option>
                            <option value="siswa">Siswa</option>
                        </select>
                    </div>
                </div>

                <button type="submit" class="btn-primary">
                    <i class="fas fa-user-plus"></i> Buat Akun
                </button>
            </form>
        </div>

        <div class="table-card">
            <h3>Daftar Pengguna</h3>
            <div class="table-responsive">
                <table>
                    <thead>
                        <tr>
                            <th>No</th>
                            <th>Nama</th>
                            <th>Username</th>
                            <th>Hak Akses</th>
                            <th>Aksi</th>
                        </tr>
                    </thead>
                    <tbody id="daftarPenggunaBody"></tbody>
                </table>
            </div>
        </div>
    `;

    document.querySelector(".main-content").appendChild(halaman);

    document.getElementById("formPengguna")
        .addEventListener("submit", tambahPengguna);

    menu.querySelector("a").addEventListener("click", event => {
        event.preventDefault();
        pindahHalaman("pengguna");
    });
}

async function muatPengguna() {
    try {
        const hasil = await api("/users");

        daftarPengguna = Array.isArray(hasil) ? hasil : hasil.data || [];

        document.getElementById("daftarPenggunaBody").innerHTML =
            daftarPengguna.length
                ? daftarPengguna.map((user, index) => `
                    <tr>
                        <td>${index + 1}</td>
                        <td>${escapeHTML(user.name)}</td>
                        <td>${escapeHTML(user.username)}</td>
                        <td>${escapeHTML(user.role)}</td>
                        <td>
                            <button class="btn-delete" onclick="hapusPengguna(${user.id})">
                                <i class="fas fa-trash"></i>
                            </button>
                        </td>
                    </tr>
                `).join("")
                : `<tr><td colspan="5">Belum ada pengguna.</td></tr>`;

    } catch (error) {
        pesan(error);
    }
}

async function tambahPengguna(event) {
    event.preventDefault();

    const data = {
        nama: document.getElementById("userNama").value.trim(),
        username: document.getElementById("userUsername").value.trim(),
        password: document.getElementById("userPassword").value,
        role: document.getElementById("userRole").value
    };

    try {
        await api("/users", {
            method: "POST",
            body: JSON.stringify(data)
        });

        alert("Akun pengguna berhasil dibuat!");

        document.getElementById("formPengguna").reset();

        await muatPengguna();

    } catch (error) {
        pesan(error);
    }
}

async function hapusPengguna(id) {
    if (!confirm("Yakin ingin menghapus akun ini?")) return;

    try {
        await api(`/users/${id}`, {
            method: "DELETE"
        });

        alert("Akun berhasil dihapus!");

        await muatPengguna();

    } catch (error) {
        pesan(error);
    }
}
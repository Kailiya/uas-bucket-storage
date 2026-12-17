const DB_NAME = "BucketStorageDB";
const DB_VERSION = 1;
const ALLOWED_EXTS = ["pdf", "docx", "xlsx", "jpg", "jpeg"];

const INITIAL_BUCKETS = [
  {
    name: "bucket-akademik",
    folders: ["Data Mahasiswa", "Data Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"]
  },
  {
    name: "bucket-dosen",
    folders: ["Data Dosen", "RPS", "Materi_Pengajaran"]
  },
  {
    name: "bucket-materi",
    folders: ["Cloud Computing", "Sistem Informasi", "Basis Data"]
  },
  {
    name: "bucket-administrasi",
    folders: ["Surat_Tugas", "Keuangan", "Akademik"]
  },
  {
    name: "bucket-arsip",
    folders: ["Arsip_2025", "Arsip_2026"]
  }
];

let db;
let state = {
  buckets: [],
  files: [],
  activeBucket: "bucket-akademik",
  currentFolder: "",
  searchQuery: ""
};

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const database = e.target.result;
      if (!database.objectStoreNames.contains("buckets")) {
        database.createObjectStore("buckets", { keyPath: "name" });
      }
      if (!database.objectStoreNames.contains("files")) {
        database.createObjectStore("files", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAllFromStore(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function putToStore(storeName, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function deleteFromStore(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function getExtension(filename) {
  const parts = filename.split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

async function seedIfEmpty() {
  const existingBuckets = await getAllFromStore("buckets");
  if (existingBuckets.length === 0) {
    for (const b of INITIAL_BUCKETS) {
      await putToStore("buckets", b);
    }
  }
}

async function loadState() {
  state.buckets = await getAllFromStore("buckets");
  state.files = await getAllFromStore("files");

  if (!state.buckets.some((b) => b.name === state.activeBucket)) {
    state.activeBucket = state.buckets[0]?.name || "";
    state.currentFolder = "";
  }
}

function getActiveBucketObj() {
  return state.buckets.find((b) => b.name === state.activeBucket) || null;
}

function renderSidebar() {
  const listEl = document.getElementById("bucketList");
  listEl.innerHTML = "";

  state.buckets.forEach((bucket) => {
    const count = state.files.filter((f) => f.bucket === bucket.name).length;
    const li = document.createElement("li");
    li.className = `bucket-item ${bucket.name === state.activeBucket ? "active" : ""}`;
    li.innerHTML = `<span>${bucket.name}</span><span>${count}</span>`;
    li.onclick = () => {
      state.activeBucket = bucket.name;
      state.currentFolder = "";
      renderAll();
    };
    listEl.appendChild(li);
  });

  const totalBytes = state.files.reduce((sum, f) => sum + (f.size || 0), 0);
  document.getElementById("storageSummary").textContent =
    `Total terpakai: ${formatBytes(totalBytes)} di ${state.buckets.length} bucket`;
}

function renderBreadcrumb() {
  const bcEl = document.getElementById("breadcrumb");
  const targetLabel = document.getElementById("dropTargetLabel");

  if (!state.activeBucket) {
    bcEl.textContent = "Tidak ada bucket";
    targetLabel.textContent = "-";
    return;
  }

  let html = `<span onclick="goToFolder('')">${state.activeBucket}</span>`;
  if (state.currentFolder) {
    html += ` / <span>${state.currentFolder}</span>`;
    targetLabel.textContent = `${state.activeBucket}/${state.currentFolder}/`;
  } else {
    targetLabel.textContent = `${state.activeBucket}/`;
  }
  bcEl.innerHTML = html;
}

window.goToFolder = function (folderName) {
  state.currentFolder = folderName;
  renderContent();
  renderBreadcrumb();
};

function renderContent() {
  const container = document.getElementById("itemsContainer");
  container.innerHTML = "";

  const bucketObj = getActiveBucketObj();
  if (!bucketObj) {
    container.innerHTML = `<div class="empty-state">Buat bucket terlebih dahulu untuk mulai mengelola file.</div>`;
    return;
  }

  const q = state.searchQuery.trim().toLowerCase();

  // Mode pencarian berdasarkan nama file di bucket aktif
  if (q) {
    const matchedFiles = state.files.filter(
      (f) => f.bucket === bucketObj.name && f.name.toLowerCase().includes(q)
    );

    if (matchedFiles.length === 0) {
      container.innerHTML = `<div class="empty-state">Tidak ada file yang cocok dengan kata kunci "${state.searchQuery}".</div>`;
      return;
    }

    matchedFiles.forEach((file) => {
      container.appendChild(createFileRow(file, true));
    });
    return;
  }

  // Tampilan folder saat berada di root bucket
  const folders = state.currentFolder ? [] : bucketObj.folders || [];
  const filesHere = state.files.filter(
    (f) => f.bucket === bucketObj.name && (f.folder || "") === state.currentFolder
  );

  if (folders.length === 0 && filesHere.length === 0) {
    container.innerHTML = `<div class="empty-state">Folder ini kosong. Unggah file atau buat folder baru.</div>`;
    return;
  }

  folders.forEach((folderName) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `
      <span class="item-name item-folder" onclick="goToFolder('${folderName}')">📁 ${folderName}/</span>
      <span class="item-meta">Folder</span>
    `;
    container.appendChild(row);
  });

  filesHere.forEach((file) => {
    container.appendChild(createFileRow(file, false));
  });
}

function createFileRow(file, showFolderPath) {
  const row = document.createElement("div");
  row.className = "item-row";

  const pathInfo = showFolderPath ? ` (${file.folder ? file.folder + "/" : "root"})` : "";

  row.innerHTML = `
    <span class="item-name">📄 ${file.name}${pathInfo}</span>
    <div class="item-meta">
      <span>${formatBytes(file.size)}</span>
      <button class="btn-mini" data-action="download" data-id="${file.id}">Unduh</button>
      <button class="btn-mini" data-action="delete" data-id="${file.id}">Hapus</button>
    </div>
  `;

  row.querySelector('[data-action="download"]').onclick = () => downloadFile(file);
  row.querySelector('[data-action="delete"]').onclick = () => deleteFile(file.id);

  return row;
}

function downloadFile(file) {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  URL.revokeObjectURL(url);
}

async function deleteFile(id) {
  await deleteFromStore("files", id);
  await loadState();
  renderAll();
}

async function handleFiles(fileList) {
  const bucketObj = getActiveBucketObj();
  if (!bucketObj) {
    alert("Pilih atau buat bucket terlebih dahulu.");
    return;
  }

  for (const file of Array.from(fileList)) {
    const ext = getExtension(file.name);
    if (!ALLOWED_EXTS.includes(ext)) {
      alert(`Format file "${file.name}" tidak diizinkan. Gunakan PDF, DOCX, XLSX, atau JPG.`);
      continue;
    }

    const record = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      bucket: bucketObj.name,
      folder: state.currentFolder,
      name: file.name,
      size: file.size,
      blob: file
    };
    await putToStore("files", record);
  }

  await loadState();
  renderAll();
}

function bindEvents() {
  document.getElementById("btnCreateBucket").onclick = async () => {
    const raw = prompt("Masukkan nama bucket baru (contoh: bucket-tambahan):");
    if (!raw) return;
    const cleanName = raw.trim().toLowerCase().replace(/\s+/g, "-");
    if (!cleanName) return;

    if (state.buckets.some((b) => b.name === cleanName)) {
      alert("Nama bucket sudah ada.");
      return;
    }

    await putToStore("buckets", { name: cleanName, folders: [] });
    state.activeBucket = cleanName;
    state.currentFolder = "";
    await loadState();
    renderAll();
  };

  document.getElementById("btnDeleteBucket").onclick = async () => {
    const bucketObj = getActiveBucketObj();
    if (!bucketObj) return;

    const ok = confirm(`Hapus "${bucketObj.name}" beserta seluruh file di dalamnya?`);
    if (!ok) return;

    const relatedFiles = state.files.filter((f) => f.bucket === bucketObj.name);
    for (const f of relatedFiles) {
      await deleteFromStore("files", f.id);
    }
    await deleteFromStore("buckets", bucketObj.name);

    state.activeBucket = "";
    state.currentFolder = "";
    await loadState();
    renderAll();
  };

  document.getElementById("btnNewFolder").onclick = async () => {
    const bucketObj = getActiveBucketObj();
    if (!bucketObj) return;

    const folderName = prompt("Masukkan nama folder baru:");
    if (!folderName || !folderName.trim()) return;
    const cleanFolder = folderName.trim();

    bucketObj.folders = bucketObj.folders || [];
    if (!bucketObj.folders.includes(cleanFolder)) {
      bucketObj.folders.push(cleanFolder);
      await putToStore("buckets", bucketObj);
      await loadState();
      renderAll();
    }
  };

  const fileInput = document.getElementById("fileInput");
  document.getElementById("btnUploadFile").onclick = () => fileInput.click();
  fileInput.onchange = async (e) => {
    if (e.target.files?.length) {
      await handleFiles(e.target.files);
      fileInput.value = "";
    }
  };

  const dropZone = document.getElementById("dropZone");
  dropZone.ondragover = (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  };
  dropZone.ondragleave = () => dropZone.classList.remove("drag-over");
  dropZone.ondrop = async (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    if (e.dataTransfer?.files?.length) {
      await handleFiles(e.dataTransfer.files);
    }
  };

  document.getElementById("searchInput").oninput = (e) => {
    state.searchQuery = e.target.value;
    renderContent();
  };
}

function renderAll() {
  renderSidebar();
  renderBreadcrumb();
  renderContent();
}

(async function init() {
  db = await openDB();
  await seedIfEmpty();
  await loadState();
  bindEvents();
  renderAll();
})();
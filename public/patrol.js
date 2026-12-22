const pointId = new URLSearchParams(location.search).get("point");
const endpoint = `/api/patrol-scan/${encodeURIComponent(pointId || "")}`;
const element = (id) => document.getElementById(id);
const identity = element("identity");
const number = element("number");
const start = element("start");
const cameraPanel = element("cameraPanel");
const video = element("video");
const canvas = element("canvas");
const capture = element("capture");
const submit = element("submit");
const retake = element("retake");
const changeNumber = element("changeNumber");
let point;
let stream;
let image;

function status(message, error = false) {
  element("status").textContent = message;
  element("status").classList.toggle("error", error);
}

async function request(options) {
  const response = await fetch(endpoint, options);
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 410) element("reload").hidden = false;
    throw new Error(data.error || "Verifikasi patroli gagal.");
  }
  return data;
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
}

function resetPhoto() {
  image = null;
  canvas.hidden = true;
  video.hidden = false;
  element("guide").hidden = false;
  capture.hidden = false;
  submit.hidden = true;
  retake.hidden = true;
}

function getLocation(radius) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("GPS tidak tersedia pada perangkat ini."));
    let bestAccuracy = Infinity;
    let watch;
    let timeout;
    let settled = false;
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      if (error) reject(error);
      else resolve(value);
    }
    timeout = setTimeout(() => finish(new Error(Number.isFinite(bestAccuracy)
      ? `Akurasi terbaik ${bestAccuracy.toFixed(2)} m. Dekati titik atau coba di area terbuka (maksimal ${radius} m).`
      : "Lokasi tidak dapat dibaca. Pastikan GPS aktif, lalu coba lagi.")), 25000);
    watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (settled) return;
      const { latitude, longitude, accuracy } = coords;
      bestAccuracy = Math.min(bestAccuracy, accuracy);
      status(`Membaca GPS. Akurasi ${accuracy.toFixed(2)} m, batas ${radius} m.`);
      if (accuracy <= radius) finish(null, { latitude, longitude, accuracy });
    }, (error) => {
      if (error.code === 1) finish(new Error("Akses lokasi ditolak. Izinkan lokasi di pengaturan browser."));
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

identity.addEventListener("submit", async (event) => {
  event.preventDefault();
  start.disabled = true;
  status("Izinkan akses kamera depan.");
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("Kamera membutuhkan browser dengan HTTPS.");
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 960 } }, audio: false });
    video.srcObject = stream;
    identity.hidden = true;
    cameraPanel.hidden = false;
    await video.play();
    resetPhoto();
    status("Kamera siap. Ambil selfie dengan wajah terlihat jelas.");
  } catch (error) {
    stopCamera();
    identity.hidden = false;
    cameraPanel.hidden = true;
    status(error.name === "NotAllowedError" ? "Akses kamera ditolak. Izinkan kamera lalu coba lagi." : error.message, true);
  } finally {
    start.disabled = false;
  }
});

capture.addEventListener("click", () => {
  if (!video.videoWidth || !video.videoHeight) return status("Kamera belum siap. Tunggu sebentar.", true);
  const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  context.translate(canvas.width, 0);
  context.scale(-1, 1);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  image = canvas.toDataURL("image/jpeg", .86);
  video.hidden = true;
  canvas.hidden = false;
  element("guide").hidden = true;
  capture.hidden = true;
  submit.hidden = false;
  retake.hidden = false;
  status("Pastikan selfie jelas, kemudian kirim untuk verifikasi wajah dan GPS.");
});

retake.addEventListener("click", () => {
  resetPhoto();
  status("Ambil selfie baru.");
});

changeNumber.addEventListener("click", () => {
  stopCamera();
  resetPhoto();
  cameraPanel.hidden = true;
  identity.hidden = false;
  number.focus();
  status("Masukkan nomor WhatsApp petugas.");
});

submit.addEventListener("click", async () => {
  if (!image) return;
  submit.disabled = retake.disabled = changeNumber.disabled = true;
  status("Memeriksa lokasi GPS. Tetap berada di titik patroli.");
  try {
    const gps = await getLocation(point.radius);
    status("Memverifikasi wajah dan lokasi. Tunggu sebentar…");
    const result = await request({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: point.token, number: number.value, image, ...gps }),
    });
    try { localStorage.setItem("patrolNumber", number.value); } catch {}
    stopCamera();
    element("verification").hidden = true;
    element("resultDetail").textContent = `${result.name} · ${result.pointName} · ${result.date} ${result.time} · Jarak ${result.distance.toFixed(2)} m.`;
    element("result").hidden = false;
  } catch (error) {
    status(error.message, true);
  } finally {
    submit.disabled = retake.disabled = changeNumber.disabled = false;
  }
});

async function initialize() {
  if (!pointId) throw new Error("QR titik patroli tidak valid. Pindai ulang QR yang terpasang.");
  point = await request();
  element("pointName").textContent = point.name;
  element("unitName").textContent = point.unitName;
  element("radius").textContent = `Radius ${point.radius} m`;
  try { number.value = localStorage.getItem("patrolNumber") || ""; } catch {}
  identity.hidden = false;
  status("Siapkan wajah dan pastikan GPS aktif.");
}

element("reload").addEventListener("click", () => location.reload());
window.addEventListener("pagehide", stopCamera);
initialize().catch((error) => {
  element("pointName").textContent = "Titik belum tersedia";
  element("reload").hidden = false;
  status(error.message, true);
});
fetch("/api/brand").then((response) => response.json()).then((brand) => {
  if (brand.name) element("brand").textContent = `${brand.name} · Patroli`;
}).catch(() => {});

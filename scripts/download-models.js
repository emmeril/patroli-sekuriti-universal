require("dotenv").config({ quiet: true });

const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const modelDir = path.resolve(root, process.env.FACE_MODEL_PATH || "models");
const weightsUrl = "https://raw.githubusercontent.com/justadudewhohacks/face-api.js/8609b25a15f417398a4d2b95dc91985cd1e0c0c3/weights/";
const files = [
  "tiny_face_detector_model-weights_manifest.json",
  "tiny_face_detector_model-shard1",
  "ssd_mobilenetv1_model-weights_manifest.json",
  "ssd_mobilenetv1_model-shard1",
  "ssd_mobilenetv1_model-shard2",
  "face_recognition_model-weights_manifest.json",
  "face_recognition_model-shard1",
  "face_recognition_model-shard2",
  "face_landmark_68_model-weights_manifest.json",
  "face_landmark_68_model-shard1",
];

async function downloadModels() {
  await fs.mkdir(modelDir, { recursive: true });
  for (const file of files) {
    const destination = path.join(modelDir, file);
    const existing = await fs.stat(destination).catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (existing?.isFile() && existing.size > 0) {
      console.log(`Tersedia: ${file}`);
      continue;
    }
    const response = await fetch(`${weightsUrl}${file}`, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`Unduhan ${file} gagal (HTTP ${response.status}).`);
    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length) throw new Error(`Unduhan ${file} kosong.`);
    const temporary = `${destination}.${process.pid}.tmp`;
    try {
      await fs.writeFile(temporary, data);
      await fs.rename(temporary, destination);
    } finally {
      await fs.rm(temporary, { force: true });
    }
    console.log(`Diunduh: ${file}`);
  }
  console.log(`Model wajah siap di ${modelDir}`);
}

downloadModels().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const vendorAssets = {
  "/vendor/alpine.min.js": "alpinejs/dist/cdn.min.js",
  "/vendor/fontawesome/css/all.min.css": "@fortawesome/fontawesome-free/css/all.min.css",
  "/vendor/leaflet/leaflet.css": "leaflet/dist/leaflet.css",
  "/vendor/leaflet/leaflet.js": "leaflet/dist/leaflet.js",
};

function renderDashboard(publicDir) {
  const html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  return html.replace(/(?:src|href)="(\/[\w./-]+\.(?:js|css))"/g, (attribute, url) => {
    const file = vendorAssets[url] ? require.resolve(vendorAssets[url]) : path.join(publicDir, url);
    const version = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 12);
    return attribute.replace(url, `${url}?v=${version}`);
  });
}

module.exports = { renderDashboard };

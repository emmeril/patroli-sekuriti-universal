const haversine = require("haversine-distance");

const DEFAULT_PATROL_RADIUS = 1;

function numeric(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return NaN;
  return Number(value);
}

function coordinates(input) {
  const latitude = numeric(input?.latitude);
  const longitude = numeric(input?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error("Koordinat GPS tidak valid.");
  }
  return { latitude, longitude };
}

function patrolPointInput(input) {
  const name = String(input?.name || "").trim();
  if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) throw new Error("Nama titik harus berisi 1–100 karakter.");
  const radius = input.radius === undefined ? DEFAULT_PATROL_RADIUS : numeric(input.radius);
  if (!Number.isFinite(radius) || radius <= 0) throw new Error("Radius harus lebih besar dari 0 meter.");
  return { name, ...coordinates(input), radius };
}

function validatePatrolLocation(point, input) {
  const location = coordinates(input);
  const accuracy = numeric(input?.accuracy);
  if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > point.radius) {
    throw new Error(`Akurasi GPS harus ${point.radius} meter atau lebih baik. Coba di area terbuka.`);
  }
  const distance = haversine(location, point);
  if (distance > point.radius) {
    throw new Error(`Posisi berada di luar radius titik patroli (${distance.toFixed(2)} m dari titik, maksimal ${point.radius} m).`);
  }
  return { ...location, accuracy, distance };
}

function findPatrolPoint(units, id) {
  for (const [unitName, unit] of Object.entries(units)) {
    if (unit.patrolPoints && Object.hasOwn(unit.patrolPoints, id)) {
      return { unitName, unit, point: unit.patrolPoints[id] };
    }
  }
  return null;
}

function patrolUnitIds(units, names) {
  return names.map((name) => units[name]?.patrolId).filter(Boolean);
}

module.exports = { DEFAULT_PATROL_RADIUS, patrolPointInput, validatePatrolLocation, findPatrolPoint, patrolUnitIds };

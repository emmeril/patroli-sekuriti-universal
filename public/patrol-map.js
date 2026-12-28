"use strict";

function patrolMap() {
  // Leaflet instances must stay outside Alpine's reactive proxies.
  let map, marker, circle, resizeObserver, baseLayer;

  function validCoordinate(value, limit) {
    return value != null && value !== "" && Math.abs(value) <= limit;
  }

  return {
    mapError: "",
    mapMode: "peta",
    openMap() {
      if (!this.$refs.map?.isConnected) return;
      if (!window.L) {
        this.$refs.map.hidden = true;
        this.mapError = "Peta tidak tersedia. Gunakan GPS atau masukkan koordinat.";
        return;
      }

      map = L.map(this.$refs.map, { scrollWheelZoom: false, zoomAnimation: false, zoomControl: false });
      L.control.zoom({ zoomInTitle: "Perbesar peta", zoomOutTitle: "Perkecil peta" }).addTo(map);
      map.attributionControl.setPrefix(false);
      this.setMapMode("peta");

      map.on("click", ({ latlng }) => this.pickLocation(latlng));
      resizeObserver = new ResizeObserver(() => map.invalidateSize({ pan: false }));
      resizeObserver.observe(this.$refs.map);

      const form = this.patrolForm;
      this.updateMap(form.latitude, form.longitude, form.radius);
      if (!marker) {
        const nearby = this.patrolPoints.find(point => point.unitName === form.unitName);
        if (nearby) map.setView([nearby.latitude, nearby.longitude], 16);
        else map.fitBounds([[-11, 95], [6, 141]]);
      }
    },
    setMapMode(mode) {
      if (!map || (baseLayer && mode === this.mapMode && !this.mapError)) return;
      const satellite = mode === "satelit";
      const url = satellite
        ? "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
      const attribution = satellite
        ? '<a href="https://www.esri.com/">Powered by Esri</a> · Esri, Vantor, Earthstar Geographics, GIS User Community'
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

      baseLayer?.remove();
      this.mapMode = mode;
      this.mapError = "";
      baseLayer = L.tileLayer(url, { maxZoom: 19, referrerPolicy: "origin", attribution })
        .on("loading", () => { this.mapError = ""; })
        .on("tileerror", ({ target }) => {
          if (target !== baseLayer) return;
          this.mapError = satellite
            ? "Citra satelit gagal dimuat. Pilih Peta atau gunakan GPS."
            : "Peta gagal dimuat. Periksa koneksi, gunakan GPS, atau masukkan koordinat.";
        });
      baseLayer.addTo(map);
    },
    chooseCenter() {
      if (map) this.pickLocation(map.getCenter());
    },
    pickLocation(position) {
      const { lat, lng } = position.wrap();
      this.selectPatrolLocation(Number(lat.toFixed(7)), Number(lng.toFixed(7)));
    },
    updateMap(latitude, longitude, radius) {
      if (!map) return;
      if (!validCoordinate(latitude, 90) || !validCoordinate(longitude, 180)) {
        marker?.remove();
        circle?.remove();
        marker = circle = null;
        return;
      }

      const position = L.latLng(Number(latitude), Number(longitude));
      if (!marker) {
        marker = L.marker(position, { draggable: true, alt: "Titik patroli" })
          .on("dragend", () => this.pickLocation(marker.getLatLng()))
          .addTo(map);
        circle = L.circle(position, { color: "#225b7c", weight: 2, interactive: false }).addTo(map);
        map.setView(position, 18);
      } else if (!circle.getLatLng().equals(position, 0)) {
        marker.setLatLng(position);
        circle.setLatLng(position);
        map.setView(position, Math.max(17, map.getZoom()));
      }
      const meters = Number(radius);
      circle.setRadius(Number.isFinite(meters) && meters > 0 ? meters : 0);
    },
    destroy() {
      resizeObserver?.disconnect();
      map?.remove();
    },
  };
}

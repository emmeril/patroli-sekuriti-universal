"use strict";

function patrolMap() {
  // Leaflet instances must stay outside Alpine's reactive proxies.
  let map, marker, circle, resizeObserver;

  function validCoordinate(value, limit) {
    return value != null && value !== "" && Math.abs(value) <= limit;
  }

  return {
    mapError: "",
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
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        referrerPolicy: "origin",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).on("tileerror", () => {
        this.mapError = "Peta gagal dimuat. Periksa koneksi, gunakan GPS, atau masukkan koordinat.";
      }).on("loading", () => { this.mapError = ""; }).addTo(map);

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

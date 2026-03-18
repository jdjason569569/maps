import { Component, OnInit, AfterViewInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import * as L from 'leaflet';

interface SatelliteManifest {
  folders: string[];
}

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrls: ['./map.component.css']
})
export class MapComponent implements OnInit, AfterViewInit {
  private map: any;
  private layersControl: L.Control.Layers | undefined;

  searchLat: number = 4.5709;
  searchLng: number = -74.2973;

  constructor(private http: HttpClient) { }

  ngOnInit(): void {
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.loadManifest();
  }

  private initMap(): void {
    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap'
    });

    const googleSat = L.tileLayer('http://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: '&copy; Google Maps'
    });

    this.map = L.map('map', {
      center: [4.5709, -74.2973], // Centro de Colombia
      zoom: 6,
      layers: [osm]
    });

    const baseMaps = {
      "Mapa Base (OSM)": osm,
      "Híbrido Satelital": googleSat
    };

    this.layersControl = L.control.layers(baseMaps, {}).addTo(this.map);
  }

  private loadManifest(): void {
    this.http.get<SatelliteManifest>('assets/satelite/manifest.json').subscribe({
      next: (manifest) => {
        manifest.folders.forEach(folderName => {
          this.loadFolderData(folderName);
        });
      },
      error: (err) => {
        console.error('Error cargando manifest.json:', err);
      }
    });
  }

  private loadFolderData(folderName: string): void {
    const geoJsonPath = `assets/satelite/${folderName}/${folderName}.geojson`;
    const imagePath = `assets/satelite/${folderName}/${folderName}_RGB.png`;

    this.http.get(geoJsonPath).subscribe({
      next: (geoJson: any) => {
        const feature = geoJson.features[0];
        const coords = feature.geometry.coordinates[0];

        let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
        coords.forEach((c: number[]) => {
          if (c[1] < minLat) minLat = c[1];
          if (c[1] > maxLat) maxLat = c[1];
          if (c[0] < minLng) minLng = c[0];
          if (c[0] > maxLng) maxLng = c[0];
        });

        const bounds: L.LatLngBoundsExpression = [[minLat, minLng], [maxLat, maxLng]];
        const props = feature.properties.product;

        const overlay = L.imageOverlay(imagePath, bounds, {
          opacity: 0.8,
          interactive: true
        }).addTo(this.map);

        const centerLat = (minLat + maxLat) / 2;
        const centerLng = (minLng + maxLng) / 2;

        const popupContent = `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 12px; min-width: 280px;">
            <h3 style="margin-top: 0; color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 8px; font-size: 16px;">${folderName.split('_')[0]}</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #34495e;">
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold; width: 40%;">Producto:</td><td>${props.descriptor.productId}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Satélite:</td><td>${props.descriptor.spacecraft}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Fecha:</td><td>${props.descriptor.temporalRange.from.split('T')[0]}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0; background-color: #f8f9fa;"><td style="padding: 8px 0; font-weight: bold; color: #2980b9;" colspan="2">Coordenadas del Centro:</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Latitud:</td><td>${centerLat.toFixed(6)}°</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Longitud:</td><td>${centerLng.toFixed(6)}°</td></tr>
            </table>
            <div style="margin-top: 10px; font-size: 11px; color: #95a5a6; font-style: italic;">
              Rango: [${minLat.toFixed(4)}, ${minLng.toFixed(4)}] a [${maxLat.toFixed(4)}, ${maxLng.toFixed(4)}]
            </div>
          </div>
        `;

        overlay.bindPopup(popupContent);
        overlay.on('click', () => overlay.openPopup());

        if (this.layersControl) {
          this.layersControl.addOverlay(overlay, `Sat: ${folderName.split('_')[2]}`);
        }
      },
      error: (err) => console.error(`Error cargando datos de carpeta ${folderName}:`, err)
    });
  }

  goToCoordinates(): void {
    if (this.map && this.searchLat != null && this.searchLng != null) {
      this.map.flyTo([this.searchLat, this.searchLng], 13);

      L.marker([this.searchLat, this.searchLng])
        .addTo(this.map)
        .bindPopup(`Coordenadas: ${this.searchLat}, ${this.searchLng}`)
        .openPopup();
    }
  }
}

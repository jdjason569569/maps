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

  // Coordenadas en GMS para el buscador
  latDeg: number = 4; latMin: number = 34; latSec: number = 15; latDir: string = 'N';
  lngDeg: number = 74; lngMin: number = 17; lngSec: number = 50; lngDir: string = 'W';
  
  uploading: boolean = false;
  statusMessage: string = '';
  isErrorStatus: boolean = false;
  private lastFolderName: string = '';
  private lastMarker: L.Marker | undefined;
  private overlaysGroup: L.LayerGroup = L.layerGroup();

  constructor(private http: HttpClient) { }

  ngOnInit(): void {
  }

  ngAfterViewInit(): void {
    this.initMap();
    this.loadManifest();

    // Exponer la función de eliminar globalmente para poder usarla desde el HTML de los popups
    (window as any).deleteFolder = (folderName: string) => {
      this.deleteFolder(folderName);
    };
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
    this.overlaysGroup.addTo(this.map);
  }

  private loadManifest(): void {
    this.http.get<SatelliteManifest>('assets/satelite/manifest.json').subscribe({
      next: (manifest) => {
        console.log('Manifest cargado:', manifest);
        
        // Limpiar SIEMPRE antes de volver a dibujar
        this.overlaysGroup.clearLayers();
        if (this.lastMarker) {
          this.map.removeLayer(this.lastMarker);
          this.lastMarker = undefined;
        }

        if (manifest.folders && manifest.folders.length > 0) {
          this.lastFolderName = manifest.folders[manifest.folders.length - 1];
          manifest.folders.forEach(folderName => {
            this.loadFolderData(folderName, folderName === this.lastFolderName);
          });
        } else {
          console.log('No hay carpetas satelitales registradas.');
          this.lastFolderName = '';
        }
      },
      error: (err) => {
        console.error('Error cargando manifest.json:', err);
      }
    });
  }

  private loadFolderData(folderName: string, isLast: boolean = false): void {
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
        }).addTo(this.overlaysGroup);

        const centerLat = (minLat + maxLat) / 2;
        const centerLng = (minLng + maxLng) / 2;

        const popupContent = `
          <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 12px; min-width: 280px;">
            <h3 style="margin-top: 0; color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 8px; font-size: 16px;">${folderName.split('_')[0]}</h3>
            ${isLast ? '<span style="background: #e74c3c; color: white; padding: 2px 8px; border-radius: 10px; font-size: 10px; position: absolute; top: 12px; right: 12px;">NUEVA</span>' : ''}
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #34495e;">
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold; width: 40%;">Producto:</td><td>${props.descriptor.productId}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Satélite:</td><td>${props.descriptor.spacecraft}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Fecha:</td><td>${props.descriptor.temporalRange.from.split('T')[0]}</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0; background-color: #f8f9fa;"><td style="padding: 8px 0; font-weight: bold; color: #2980b9;" colspan="2">Coordenadas del Centro:</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Latitud:</td><td>${centerLat.toFixed(6)}°</td></tr>
              <tr style="border-bottom: 1px solid #f0f0f0;"><td style="padding: 6px 0; font-weight: bold;">Longitud:</td><td>${centerLng.toFixed(6)}°</td></tr>
            </table>
            <div style="margin-top: 10px; font-size: 11px; color: #95a5a6; font-style: italic; display: flex; justify-content: space-between; align-items: center;">
              <span>Rango: [${minLat.toFixed(2)}, ${minLng.toFixed(2)}]</span>
              <button onclick="deleteFolder('${folderName}')" 
                style="background: #ff4757; color: white; border: none; padding: 4px 10px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 11px; transition: all 0.2s; box-shadow: 0 2px 5px rgba(255, 71, 87, 0.2);">
                🗑️ Eliminar
              </button>
            </div>
          </div>
        `;

        overlay.bindPopup(popupContent);
        overlay.on('click', () => overlay.openPopup());

        if (this.layersControl) {
          this.layersControl.addOverlay(overlay, `Sat: ${folderName.split('_')[2]}`);
        }

        // Si es la última subida, poner un marcador especial y volar hacia ella
        if (isLast) {
          const lastIcon = L.divIcon({
            html: `
              <div class="last-upload-marker">
                <div class="pin"></div>
                <div class="pulse"></div>
              </div>
            `,
            className: 'custom-div-icon',
            iconSize: [30, 30],
            iconAnchor: [15, 15]
          });

          this.lastMarker = L.marker([centerLat, centerLng], { icon: lastIcon })
            .addTo(this.map)
            .bindPopup('<b>Última Imagen Subida</b><br>' + folderName.split('_')[0])
            .openPopup();

          this.map.flyTo([centerLat, centerLng], 12);
        }
      },
      error: (err) => console.error(`Error cargando datos de carpeta ${folderName}:`, err)
    });
  }

  onFolderSelected(event: any): void {
    const files = event.target.files;
    if (files.length === 0) return;

    this.uploading = true;
    const formData = new FormData();

    // El nombre de la carpeta (tomado de la ruta webkitRelativePath)
    const folderName = files[0].webkitRelativePath.split('/')[0];
    formData.append('folderName', folderName);

    for (let i = 0; i < files.length; i++) {
      formData.append('files', files[i], files[i].webkitRelativePath);
    }

    this.http.post('http://localhost:3000/upload', formData).subscribe({
      next: () => {
        this.showStatus(`Carpeta "${folderName}" subida con éxito.`, false);
        this.uploading = false;
        this.loadManifest(); // Recargar el manifest para ver los cambios
      },
      error: (err) => {
        console.error('Error subiendo carpeta:', err);
        const errorMessage = err.error?.error || 'Error al subir la carpeta.';
        this.showStatus(errorMessage, true);
        this.uploading = false;
      }
    });
  }

  private showStatus(message: string, isError: boolean): void {
    this.statusMessage = message;
    this.isErrorStatus = isError;
    // Ocultar el mensaje después de 5 segundos
    setTimeout(() => {
      this.statusMessage = '';
    }, 5000);
  }

  deleteFolder(folderName: string): void {
    if (confirm(`¿Estás seguro de que deseas eliminar la carpeta "${folderName}"? Esta acción eliminará permanentemente los archivos y el registro.`)) {
      this.http.delete(`http://localhost:3000/delete/${folderName}`).subscribe({
        next: () => {
          this.showStatus(`Carpeta "${folderName}" eliminada correctamente.`, false);
          this.loadManifest();
        },
        error: (err) => {
          console.error('Error al eliminar la carpeta:', err);
          this.showStatus('Error al eliminar la carpeta del servidor.', true);
        }
      });
    }
  }


  goToCoordinates(): void {
    const lat = this.dmsToDecimal(this.latDeg, this.latMin, this.latSec, this.latDir);
    const lng = this.dmsToDecimal(this.lngDeg, this.lngMin, this.lngSec, this.lngDir);
    
    if (this.map) {
      this.map.flyTo([lat, lng], 13);
      L.marker([lat, lng])
        .addTo(this.map)
        .bindPopup(`Coordenadas GMS: ${this.latDeg}°${this.latMin}'${this.latSec}"${this.latDir}, ${this.lngDeg}°${this.lngMin}'${this.lngSec}"${this.lngDir}`)
        .openPopup();
    }
  }

  private dmsToDecimal(degrees: number, minutes: number, seconds: number, direction: string): number {
    let decimal = Math.abs(degrees) + (minutes / 60) + (seconds / 3600);
    if (direction === 'S' || direction === 'W') {
      decimal = decimal * -1;
    }
    return decimal;
  }

}

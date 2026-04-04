const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs-extra');
const cors = require('cors');

const app = express();
const port = 3000;

app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// Límites aproximados de Colombia para validación
const COLOMBIA_BOUNDS = {
    minLat: -4.3,
    maxLat: 13.5,
    minLng: -81.7,
    maxLng: -66.0
};

// Almacenamiento temporal para recibir los archivos
const storage = multer.diskStorage({
    destination: async (req, file, cb) => {
        const folderName = req.body.folderName || 'unknown-folder';
        const destPath = path.join(__dirname, 'src/assets/satelite', folderName);

        await fs.ensureDir(destPath);
        cb(null, destPath);
    },
    filename: (req, file, cb) => {
        cb(null, path.basename(file.originalname));
    }
});

const upload = multer({ storage });

function isVisibleOnMap(geoJson) {
    try {
        if (!geoJson.features || !geoJson.features[0] || !geoJson.features[0].geometry) return false;
        
        const coordinates = geoJson.features[0].geometry.coordinates[0];
        // Si es un Polígono, las coordenadas son un array de puntos [lng, lat]
        // Validamos si al menos un punto está dentro de los límites
        return coordinates.some(coord => {
            const [lng, lat] = coord;
            return lat >= COLOMBIA_BOUNDS.minLat && 
                   lat <= COLOMBIA_BOUNDS.maxLat && 
                   lng >= COLOMBIA_BOUNDS.minLng && 
                   lng <= COLOMBIA_BOUNDS.maxLng;
        });
    } catch (e) {
        console.error('Error validando visibilidad:', e);
        return false;
    }
}

app.post('/upload', upload.array('files'), async (req, res) => {
    const folderName = (req.body.folderName || '').trim();
    const destPath = path.join(__dirname, 'src/assets/satelite', folderName);

    try {
        console.log('Validando subida para carpeta:', folderName);

        // Buscar y normalizar archivos críticos para que coincidan con folderName
        let files = await fs.readdir(destPath);
        for (const file of files) {
            const ext = path.extname(file).toLowerCase();
            const lowerFile = file.toLowerCase();
            let newName = '';

            // Solo normalizamos si el archivo no tiene ya el nombre correcto
            if (ext === '.geojson' && file !== `${folderName}.geojson`) {
                newName = `${folderName}.geojson`;
            } else if ((lowerFile.endsWith('_rgb.png') || lowerFile.endsWith('rgb.png')) && file !== `${folderName}_RGB.png`) {
                newName = `${folderName}_RGB.png`;
            } else if (ext === '.product' && file !== `${folderName}.product`) {
                newName = `${folderName}.product`;
            }

            if (newName) {
                console.log(`Renombrando ${file} a ${newName}...`);
                await fs.rename(path.join(destPath, file), path.join(destPath, newName));
            }
        }

        // Validar existencia después de normalizar
        files = await fs.readdir(destPath);
        const geoJsonFile = files.find(f => f === `${folderName}.geojson`);
        const imageFile = files.find(f => f === `${folderName}_RGB.png`);

        if (!geoJsonFile || !imageFile) {
            console.warn(`⚠️ Faltan archivos requeridos en ${folderName} después de normalizar.`);
            await fs.remove(destPath);
            return res.status(400).send({ error: 'La carpeta debe contener un .geojson y una imagen _RGB.png para visualizarse.' });
        }

        const geoJsonPath = path.join(destPath, geoJsonFile);
        const geoJsonContent = await fs.readJson(geoJsonPath);

        if (!isVisibleOnMap(geoJsonContent)) {
            console.log(`❌ La carpeta "${folderName}" no es visible en el mapa de Colombia. Procediendo al retroceso.`);
            // Retroceso: Eliminar la carpeta recién subida
            await fs.remove(destPath);
            return res.status(400).send({ error: 'Ubicación fuera del área de interés (Colombia). No se guardará la carpeta.' });
        }

        // Si es válido, actualizar manifest.json
        const manifestPath = path.join(__dirname, 'src/assets/satelite/manifest.json');
        const manifest = await fs.readJson(manifestPath);

        if (!manifest.folders.includes(folderName)) {
            manifest.folders.push(folderName);
            await fs.writeJson(manifestPath, manifest, { spaces: 4 });
            console.log(`✅ Folder "${folderName}" normalizado, validado y añadido.`);
        }

        res.status(200).send({ message: 'Upload successful, validated and normalized' });
    } catch (error) {
        console.error('Error procesando subida:', error);
        // En caso de error crítico, intentar limpiar la carpeta si se creó
        if (await fs.pathExists(destPath)) {
            await fs.remove(destPath);
        }
        res.status(500).send({ error: 'Error processing upload' });
    }
});

app.delete('/delete/:folderName', async (req, res) => {
    const folderName = req.params.folderName;
    const folderPath = path.join(__dirname, 'src/assets/satelite', folderName);
    const manifestPath = path.join(__dirname, 'src/assets/satelite/manifest.json');

    try {
        console.log(`Intentando eliminar carpeta: ${folderName}`);
        
        if (await fs.pathExists(folderPath)) {
            await fs.remove(folderPath);
            console.log(`Carpeta ${folderName} eliminada del disco.`);
        }

        if (await fs.pathExists(manifestPath)) {
            const manifest = await fs.readJson(manifestPath);
            manifest.folders = manifest.folders.filter(f => f !== folderName);
            await fs.writeJson(manifestPath, manifest, { spaces: 4 });
            console.log(`Carpeta ${folderName} eliminada de manifest.json.`);
        }

        res.status(200).send({ message: `Carpeta ${folderName} eliminada correctamente.` });
    } catch (error) {
        console.error('Error al eliminar la carpeta:', error);
        res.status(500).send({ error: 'Error al eliminar la carpeta del servidor.' });
    }
});

app.listen(port, () => {
    console.log(`Backend de subida corriendo en http://localhost:${port}`);
});



const os = require('os');
const fs = require('fs');
const path = require('path');

// Obtener una IP alcanzable por el teléfono en la red local.
const interfaces = os.networkInterfaces();
let localIp = '127.0.0.1';
const entries = Object.entries(interfaces).flatMap(([name, addresses]) =>
  (addresses || [])
    .filter((iface) => iface.family === 'IPv4' && !iface.internal)
    .map((iface) => ({ name, address: iface.address }))
);

// Wi-Fi es lo habitual para conectar un teléfono. No elegir primero vEthernet,
// WSL, Hyper-V, VPN u otros adaptadores virtuales aunque contengan "Ethernet".
const wifi = entries.find(({ name }) => /wi-?fi|wireless/i.test(name));
const virtualAdapter = /virtual|vEthernet|WSL|Hyper-V|VPN|loopback|docker|vethernet/i;
const ethernet = entries.find(({ name }) =>
  /ethernet|conexión de área local/i.test(name) && !virtualAdapter.test(name)
);
const usableAdapter = wifi || ethernet || entries.find(({ name }) => !virtualAdapter.test(name));
if (usableAdapter) localIp = usableAdapter.address;

if (localIp === '127.0.0.1') {
  console.warn('[Auto-IP] No se encontró una interfaz de red local; se conserva 127.0.0.1.');
}

// Ruta al archivo .env.local en la app móvil
const envFilePath = path.resolve(__dirname, '../.env.local');

if (fs.existsSync(envFilePath)) {
  let content = fs.readFileSync(envFilePath, 'utf8');
  // Reemplazar la URL base actual con la nueva IP
  const updatedContent = content.replace(
    /EXPO_PUBLIC_API_URL=http:\/\/[0-9\.]+:\d+/, 
    `EXPO_PUBLIC_API_URL=http://${localIp}:3000`
  );
  
  if (content !== updatedContent) {
    fs.writeFileSync(envFilePath, updatedContent, 'utf8');
    console.log(`\x1b[32m[Auto-IP]\x1b[0m Archivo .env.local actualizado: http://${localIp}:3000`);
  } else {
    console.log(`\x1b[36m[Auto-IP]\x1b[0m La IP ya está correctamente configurada en .env.local (http://${localIp}:3000)`);
  }
} else {
  console.log(`\x1b[33m[Auto-IP]\x1b[0m No se encontró el archivo ${envFilePath}`);
}

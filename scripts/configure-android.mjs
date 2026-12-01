import fs from 'fs';
import path from 'path';

const manifestPath = path.resolve(
  process.cwd(),
  'android/app/src/main/AndroidManifest.xml'
);

if (!fs.existsSync(manifestPath)) {
  console.error('No se encontró AndroidManifest.xml en:', manifestPath);
  process.exit(1);
}

let manifest = fs.readFileSync(manifestPath, 'utf-8');

const permissions = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
];

for (const perm of permissions) {
  const nameMatch = perm.match(/android:name="([^"]+)"/);
  if (nameMatch && !manifest.includes(nameMatch[1])) {
    manifest = manifest.replace(
      /<application\b/,
      `    ${perm}\n\n    <application`
    );
  }
}

if (!manifest.includes('android:requestLegacyExternalStorage')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application android:requestLegacyExternalStorage="true"'
  );
}

if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application android:usesCleartextTraffic="true"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf-8');
console.log('AndroidManifest.xml actualizado con permisos de almacenamiento y red.');

// Copy app icons into Android mipmap folders if available
const resDir = path.resolve(process.cwd(), 'android/app/src/main/res');
const icon512 = path.resolve(process.cwd(), 'public/pwa-512x512.png');
const icon192 = path.resolve(process.cwd(), 'public/pwa-192x192.png');

if (fs.existsSync(resDir) && fs.existsSync(icon512)) {
  const mipmapDirs = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];
  for (const dir of mipmapDirs) {
    const targetDir = path.join(resDir, dir);
    if (!fs.existsSync(targetDir)) continue;
    const sourceIcon = dir === 'mipmap-mdpi' || dir === 'mipmap-hdpi' ? (fs.existsSync(icon192) ? icon192 : icon512) : icon512;
    for (const targetName of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const dest = path.join(targetDir, targetName);
      fs.copyFileSync(sourceIcon, dest);
    }
  }
  console.log('Iconos de aplicación copiados a mipmap-*.');
}

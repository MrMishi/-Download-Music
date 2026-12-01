import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import JSZip from 'jszip';
import { AppSettings, QueuedTrack } from '../types/music';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  baseFolderName: 'Biblioteca_Musical',
  groupByGenre: true,
  groupByArtist: true,
  filenameFormat: 'artist-title',
  includeLyrics: true,
  avoidDuplicates: true,
  audioQuality: '192',
  minDurationSec: 60,
  maxDurationSec: 420,
  forbiddenWords:
    'mix, enganchado, popurri, popurrí, compilacion, compilación, megamix, playlist, álbum completo, album completo',
  lyricsLang: 'spa',
  serverUrl: '',
};

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function resolveApiUrl(endpoint: string, customServerUrl?: string): string {
  const cleanCustom = (customServerUrl || '').trim().replace(/\/+$/, '');
  if (cleanCustom) {
    return `${cleanCustom}${endpoint}`;
  }
  if (isCapacitorNative()) {
    const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
    if (envBase) {
      return `${envBase}${endpoint}`;
    }
  }
  return endpoint;
}

export async function checkNativeStoragePermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isCapacitorNative()) return 'granted';
  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage === 'granted') return 'granted';
    if (status.publicStorage === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestNativeStoragePermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isCapacitorNative()) return 'granted';
  try {
    const status = await Filesystem.requestPermissions();
    if (status.publicStorage === 'granted') return 'granted';
    if (status.publicStorage === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'denied';
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('No se pudo convertir el audio para guardarlo.'));
    reader.readAsDataURL(blob);
  });
}

export async function writeBlobToNativeStorage(relativePath: string, blob: Blob): Promise<string> {
  const base64Data = await blobToBase64(blob);
  const res = await Filesystem.writeFile({
    path: relativePath,
    data: base64Data,
    directory: Directory.Documents,
    recursive: true,
  });
  return res.uri;
}

export async function writeHistoryJsonToNativeStorage(
  baseFolderName: string,
  keys: string[]
): Promise<void> {
  const historyPath = baseFolderName.trim()
    ? `${limpiarNombreArchivo(baseFolderName)}/historial_descargas.json`
    : 'historial_descargas.json';
  await Filesystem.writeFile({
    path: historyPath,
    data: JSON.stringify(keys, null, 2),
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
    recursive: true,
  });
}

export function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function limpiarNombreCarpeta(nombre: string): string {
  const sinColab = nombre.split(/\s+(?:ft\.?|feat\.?|y|&|,)\s+/i)[0] || nombre;
  const sinTildes = sinColab
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '')
    .trim();

  if (!sinTildes) return 'Desconocido';

  return sinTildes
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export function limpiarNombreArchivo(nombre: string): string {
  return nombre.replace(/[<>:"/\\|?*]/g, '').trim();
}

export function construirClaveUnica(artista: string, titulo: string): string {
  return `${normalizarTexto(artista)} - ${normalizarTexto(titulo)}`;
}

export function formatearDuracion(segundos: number): string {
  if (!segundos || Number.isNaN(segundos)) return '--:--';
  const mins = Math.floor(segundos / 60);
  const secs = Math.floor(segundos % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function buildTrackRelativePath(
  mode: 'genre' | 'artist' | 'single',
  artistClean: string,
  titleClean: string,
  settings: AppSettings,
  genreLabel?: string
): { folders: string[]; fileName: string; relativePath: string } {
  const folders: string[] = [];
  if (settings.baseFolderName.trim()) {
    folders.push(limpiarNombreArchivo(settings.baseFolderName));
  }

  if (mode === 'genre') {
    if (settings.groupByGenre && genreLabel) {
      folders.push(limpiarNombreCarpeta(genreLabel));
    }
    if (settings.groupByArtist) {
      folders.push(limpiarNombreCarpeta(artistClean));
    }
  } else if (mode === 'artist') {
    if (settings.groupByArtist) {
      folders.push(limpiarNombreCarpeta(artistClean));
    }
  }

  const baseName =
    settings.filenameFormat === 'title-artist'
      ? `${limpiarNombreArchivo(titleClean)} - ${limpiarNombreArchivo(artistClean)}`
      : `${limpiarNombreArchivo(artistClean)} - ${limpiarNombreArchivo(titleClean)}`;

  const fileName = `${baseName}.mp3`;
  const relativePath = [...folders, fileName].join('/');
  return { folders, fileName, relativePath };
}

// File System Access API helpers (Chrome Desktop & Android)
export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (!supportsDirectoryPicker()) return null;
  const picker = (window as unknown as {
    showDirectoryPicker: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  return await picker({ mode: 'readwrite' });
}

export async function writeBlobToDirectory(
  rootHandle: FileSystemDirectoryHandle,
  pathParts: string[],
  fileName: string,
  blob: Blob
): Promise<void> {
  let currentDir = rootHandle;
  for (const folder of pathParts) {
    if (!folder) continue;
    currentDir = await currentDir.getDirectoryHandle(folder, { create: true });
  }
  const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function writeHistoryJsonToDirectory(
  rootHandle: FileSystemDirectoryHandle,
  baseFolderName: string,
  keys: string[]
): Promise<void> {
  let targetDir = rootHandle;
  if (baseFolderName.trim()) {
    targetDir = await targetDir.getDirectoryHandle(limpiarNombreArchivo(baseFolderName), { create: true });
  }
  const fileHandle = await targetDir.getFileHandle('historial_descargas.json', { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(keys, null, 2));
  await writable.close();
}

export function triggerSingleDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportQueueAsZip(
  tracks: QueuedTrack[],
  historyKeys: string[],
  baseFolderName: string
): Promise<Blob> {
  const zip = new JSZip();
  for (const track of tracks) {
    if (track.blob) {
      zip.file(track.relativePath, track.blob);
    }
  }
  const historyPath = baseFolderName.trim()
    ? `${limpiarNombreArchivo(baseFolderName)}/historial_descargas.json`
    : 'historial_descargas.json';
  zip.file(historyPath, JSON.stringify(historyKeys, null, 2));
  return await zip.generateAsync({ type: 'blob' });
}

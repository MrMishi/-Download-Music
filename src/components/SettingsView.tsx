import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderOpen,
  Monitor,
  Moon,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
} from 'lucide-react';
import { AppSettings, ThemeMode } from '../types/music';
import {
  isCapacitorNative,
  resolveApiUrl,
  supportsDirectoryPicker,
} from '../utils/musicHelpers';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  directoryName: string | null;
  onPickDirectory: () => void;
  onClearDirectory: () => void;
  ytdlpAvailable: boolean;
  nativeStoragePermission: 'granted' | 'denied' | 'prompt';
  onRequestNativeStorage: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  directoryName,
  onPickDirectory,
  onClearDirectory,
  ytdlpAvailable,
  nativeStoragePermission,
  onRequestNativeStorage,
}) => {
  const canPickFolder = supportsDirectoryPicker();
  const isNative = isCapacitorNative();
  const [minDurText, setMinDurText] = useState(String(settings.minDurationSec));
  const [maxDurText, setMaxDurText] = useState(String(settings.maxDurationSec));

  useEffect(() => {
    setMinDurText(String(settings.minDurationSec));
  }, [settings.minDurationSec]);

  useEffect(() => {
    setMaxDurText(String(settings.maxDurationSec));
  }, [settings.maxDurationSec]);

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: 'light', label: 'Claro', icon: <Sun className="w-4 h-4 shrink-0" /> },
    { value: 'dark', label: 'Oscuro', icon: <Moon className="w-4 h-4 shrink-0" /> },
    { value: 'system', label: 'Sistema', icon: <Monitor className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-7 space-y-6">
        {/* Appearance */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Apariencia
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Cambia entre modo claro, modo oscuro o sigue la configuración del teléfono.
          </p>

          <div className="mt-4 grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
            {themeOptions.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateSettings({ theme: opt.value })}
                className={`min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  settings.theme === opt.value
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Storage & Folders */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Ubicación y carpetas de destino
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Selecciona en qué carpeta del teléfono o computadora se guardará tu música en lugar de usar una ruta fija.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {isNative
                  ? 'Permiso de almacenamiento en Android'
                  : 'Carpeta vinculada del dispositivo'}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 font-mono truncate">
                {isNative
                  ? nativeStoragePermission === 'granted'
                    ? `Permitido · Documentos/${settings.baseFolderName}`
                    : 'Permiso requerido para guardar MP3 en el teléfono'
                  : directoryName
                  ? directoryName
                  : canPickFolder
                  ? 'Ninguna seleccionada (se usará Descargas / ZIP)'
                  : 'Modo Descargas / ZIP (tu navegador protege el acceso directo)'}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isNative ? (
                <button
                  type="button"
                  onClick={onRequestNativeStorage}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {nativeStoragePermission === 'granted'
                      ? 'Permiso activo'
                      : 'Conceder permiso'}
                  </span>
                </button>
              ) : (
                <>
                  {canPickFolder && (
                    <button
                      type="button"
                      onClick={onPickDirectory}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4 shrink-0" />
                      <span>{directoryName ? 'Cambiar carpeta' : 'Seleccionar carpeta'}</span>
                    </button>
                  )}
                  {directoryName && (
                    <button
                      type="button"
                      onClick={onClearDirectory}
                      className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      Desvincular
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="base-folder-name"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Nombre de carpeta principal
              </label>
              <input
                id="base-folder-name"
                type="text"
                value={settings.baseFolderName}
                onChange={(e) => onUpdateSettings({ baseFolderName: e.target.value })}
                placeholder="Biblioteca_Musical"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="filename-format"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Formato del archivo MP3
              </label>
              <select
                id="filename-format"
                value={settings.filenameFormat}
                onChange={(e) =>
                  onUpdateSettings({
                    filenameFormat: e.target.value as AppSettings['filenameFormat'],
                  })
                }
                className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="artist-title">Artista - Canción.mp3</option>
                <option value="title-artist">Canción - Artista.mp3</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                Crear subcarpeta por género (en modo Género)
              </span>
              <input
                type="checkbox"
                checked={settings.groupByGenre}
                onChange={(e) => onUpdateSettings({ groupByGenre: e.target.checked })}
                className="w-5 h-5 accent-teal-700 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                Crear subcarpeta por cantante
              </span>
              <input
                type="checkbox"
                checked={settings.groupByArtist}
                onChange={(e) => onUpdateSettings({ groupByArtist: e.target.checked })}
                className="w-5 h-5 accent-teal-700 rounded cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Audio & ID3 Filters */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Filtros y calidad de audio
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="audio-quality"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Calidad MP3
              </label>
              <select
                id="audio-quality"
                value={settings.audioQuality}
                onChange={(e) =>
                  onUpdateSettings({
                    audioQuality: e.target.value as AppSettings['audioQuality'],
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
              >
                <option value="128">128 kbps</option>
                <option value="192">192 kbps</option>
                <option value="320">320 kbps</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="min-dur"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Mínimo (seg)
              </label>
              <input
                id="min-dur"
                type="number"
                min={15}
                max={300}
                value={minDurText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMinDurText(raw);
                  const val = parseInt(raw, 10);
                  if (!Number.isNaN(val)) {
                    onUpdateSettings({ minDurationSec: val });
                  }
                }}
                onBlur={() => {
                  const val = parseInt(minDurText, 10);
                  const clamped = Number.isNaN(val) ? 60 : Math.min(Math.max(val, 15), 300);
                  const nextMax = Math.max(settings.maxDurationSec, clamped + 10);
                  setMinDurText(String(clamped));
                  setMaxDurText(String(nextMax));
                  onUpdateSettings({
                    minDurationSec: clamped,
                    maxDurationSec: nextMax,
                  });
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="max-dur"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Máximo (seg)
              </label>
              <input
                id="max-dur"
                type="number"
                min={120}
                max={1200}
                value={maxDurText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMaxDurText(raw);
                  const val = parseInt(raw, 10);
                  if (!Number.isNaN(val)) {
                    onUpdateSettings({ maxDurationSec: val });
                  }
                }}
                onBlur={() => {
                  const val = parseInt(maxDurText, 10);
                  const minAllowed = Math.max(120, settings.minDurationSec + 10);
                  const clamped = Number.isNaN(val) ? 420 : Math.min(Math.max(val, minAllowed), 1200);
                  setMaxDurText(String(clamped));
                  onUpdateSettings({ maxDurationSec: clamped });
                }}
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="forbidden-words"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
            >
              Palabras excluidas en títulos (anti-mixes)
            </label>
            <textarea
              id="forbidden-words"
              rows={2}
              value={settings.forbiddenWords}
              onChange={(e) => onUpdateSettings({ forbiddenWords: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </section>
      </div>

      {/* Right Column: Mobile App Installation & APK Guide */}
      <div className="lg:col-span-5 space-y-6">
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0" />
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Uso en teléfono y archivo APK
            </h2>
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Para tu amigo que no usa consola, la forma más rápida es instalar esta aplicación directamente en su Android o iPhone desde el navegador, sin instalar Python ni dependencias.
          </p>

          <div className="pt-1">
            <PWAInstallButton variant="card" />
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5 text-sm text-zinc-600 dark:text-zinc-400">
            <h3 className="font-semibold text-zinc-900 dark:text-zinc-100">
              Estado del motor de audio del servidor
            </h3>
            <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 break-all">
              Conectado a: {settings.serverUrl.trim() || (typeof window !== 'undefined' ? window.location.origin : 'mismo origen')}
            </p>
            <p className="leading-relaxed">
              {ytdlpAvailable
                ? 'Este servidor tiene yt-dlp y ffmpeg activos (YouTube + SoundCloud): descargará los MP3 completos aplicando tus filtros de duración y anti-mix.'
                : 'En este servidor no está instalado yt-dlp, por lo que las descargas entregan el MP3 etiquetado con carátula Deezer, letra LRCLIB y muestra de 30s. Para canciones completas, entra desde tu servidor Render o pega la URL de tu servidor Docker abajo.'}
            </p>
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <div>
              <label
                htmlFor="backend-server-url"
                className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1"
              >
                Servidor backend (opcional para APK o vista previa)
              </label>
              <input
                id="backend-server-url"
                type="url"
                value={settings.serverUrl}
                onChange={(e) => onUpdateSettings({ serverUrl: e.target.value })}
                onBlur={(e) => onUpdateSettings({ serverUrl: e.target.value.trim() })}
                placeholder="https://tu-servidor.onrender.com (vacío = predeterminado)"
                className="w-full min-h-[44px] px-3.5 py-2 text-xs font-mono rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <a
              href={resolveApiUrl('/api/export/python-script', settings.serverUrl)}
              download="descargar_musica_bot.py"
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar script Python corregido</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};

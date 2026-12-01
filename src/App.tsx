import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Compass,
  FolderOpen,
  ListChecks,
  Moon,
  Pause,
  Settings as SettingsIcon,
  Sun,
  X,
} from 'lucide-react';
import { DiscoverView } from './components/DiscoverView';
import { LibraryView } from './components/LibraryView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { QueueView } from './components/QueueView';
import { SettingsView } from './components/SettingsView';
import {
  AppSettings,
  CurationMode,
  DiscoverState,
  HistoryEntry,
  QueuedTrack,
  TrackCandidate,
} from './types/music';
import {
  buildTrackRelativePath,
  checkNativeStoragePermission,
  DEFAULT_SETTINGS,
  exportQueueAsZip,
  isCapacitorNative,
  pickDirectoryHandle,
  requestNativeStoragePermission,
  resolveApiUrl,
  triggerSingleDownload,
  writeBlobToDirectory,
  writeBlobToNativeStorage,
  writeHistoryJsonToDirectory,
  writeHistoryJsonToNativeStorage,
} from './utils/musicHelpers';

type ActiveTab = 'discover' | 'queue' | 'library' | 'settings';

const SETTINGS_STORAGE_KEY = 'sonora_settings_v1';
const HISTORY_STORAGE_KEY = 'sonora_history_v1';

const INITIAL_DISCOVER_STATE: DiscoverState = {
  mode: 'genre',
  query: '',
  extraHint: '',
  focus: '',
  count: 12,
  loading: false,
  error: null,
  candidates: [],
  lastCuratedMode: 'genre',
  lastGenreLabel: undefined,
};

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // ignore corrupted storage
  }
  return DEFAULT_SETTINGS;
}

function loadInitialHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return [];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('discover');
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [history, setHistory] = useState<HistoryEntry[]>(loadInitialHistory);
  const [discoverState, setDiscoverState] = useState<DiscoverState>(INITIAL_DISCOVER_STATE);
  const [queue, setQueue] = useState<QueuedTrack[]>([]);
  const [isQueueRunning, setIsQueueRunning] = useState(false);
  const [directoryHandle, setDirectoryHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [nativeStoragePermission, setNativeStoragePermission] = useState<'granted' | 'denied' | 'prompt'>('prompt');
  const [ytdlpAvailable, setYtdlpAvailable] = useState(false);
  const [folderFeedback, setFolderFeedback] = useState<string | null>(null);

  const cancelQueueRef = useRef(false);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [playingLabel, setPlayingLabel] = useState<{ title: string; artist: string } | null>(null);

  // Sync theme with documentElement & localStorage
  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    localStorage.setItem('sonora_theme', settings.theme);

    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark =
        settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings]);

  // Persist history
  useEffect(() => {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  }, [history]);

  // Request Android storage permission automatically inside compiled APK
  useEffect(() => {
    if (!isCapacitorNative()) return;
    checkNativeStoragePermission().then(async (state) => {
      if (state === 'granted') {
        setNativeStoragePermission('granted');
      } else {
        const requested = await requestNativeStoragePermission();
        setNativeStoragePermission(requested);
      }
    });
  }, []);

  // Check backend capabilities on mount or serverUrl change
  useEffect(() => {
    fetch(resolveApiUrl('/api/health', settings.serverUrl))
      .then((r) => r.json())
      .then((data: { ytdlpAvailable?: boolean }) => {
        setYtdlpAvailable(Boolean(data.ytdlpAvailable));
      })
      .catch(() => {
        setYtdlpAvailable(false);
      });
  }, [settings.serverUrl]);

  const historyKeys = useMemo(() => new Set(history.map((h) => h.key)), [history]);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const updateDiscover = useCallback((partial: Partial<DiscoverState>) => {
    setDiscoverState((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleCurate = async () => {
    const trimmed = discoverState.query.trim();
    if (!trimmed) {
      updateDiscover({ error: 'Escribe un género, cantante o canción para comenzar.' });
      return;
    }

    const { mode, extraHint, focus, count } = discoverState;
    updateDiscover({ loading: true, error: null });

    try {
      const resp = await fetch(resolveApiUrl('/api/curate', settings.serverUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          query: trimmed,
          extraHint: extraHint.trim(),
          focus: focus.trim(),
          count,
          avoidKeys: settings.avoidDuplicates ? Array.from(historyKeys) : [],
          includeLyrics: settings.includeLyrics,
        }),
      });

      const rawBody = await resp.text();
      let data: { tracks?: TrackCandidate[]; error?: string } = {};
      try {
        data = JSON.parse(rawBody) as { tracks?: TrackCandidate[]; error?: string };
      } catch {
        throw new Error(
          resp.ok
            ? 'El servidor respondió en un formato inesperado.'
            : `Error del servidor (${resp.status}). Verifica la URL del backend o su configuración.`
        );
      }

      if (!resp.ok) {
        throw new Error(data.error || 'No se pudo generar el repertorio.');
      }

      updateDiscover({
        candidates: data.tracks || [],
        lastCuratedMode: mode,
        lastGenreLabel: mode === 'genre' ? trimmed : undefined,
        loading: false,
      });
    } catch (err) {
      updateDiscover({
        error: err instanceof Error ? err.message : 'Error de conexión con el servidor.',
        loading: false,
      });
    }
  };

  const toggleQuickTheme = () => {
    const isDarkNow = document.documentElement.classList.contains('dark');
    updateSettings({ theme: isDarkNow ? 'light' : 'dark' });
  };

  const handleRequestNativeStorage = async () => {
    const status = await requestNativeStoragePermission();
    setNativeStoragePermission(status);
    setFolderFeedback(
      status === 'granted'
        ? `Almacenamiento permitido: se guardará en Documentos/${settings.baseFolderName}`
        : 'Permiso de almacenamiento denegado. Actívalo en Ajustes del teléfono.'
    );
    setTimeout(() => setFolderFeedback(null), 4000);
  };

  const handlePickDirectory = async () => {
    if (isCapacitorNative()) {
      await handleRequestNativeStorage();
      return;
    }
    try {
      const handle = await pickDirectoryHandle();
      if (handle) {
        setDirectoryHandle(handle);
        setFolderFeedback(`Carpeta vinculada: ${handle.name}`);
        setTimeout(() => setFolderFeedback(null), 4000);
      } else {
        setFolderFeedback(
          'Tu navegador usa descarga estándar o ZIP. Puedes configurar el nombre de carpeta en Ajustes.'
        );
        setTimeout(() => setFolderFeedback(null), 5000);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setFolderFeedback('No se concedió permiso para acceder a la carpeta.');
        setTimeout(() => setFolderFeedback(null), 4000);
      }
    }
  };

  const processSingleTrack = useCallback(
    async (
      track: QueuedTrack,
      currentSettings: AppSettings,
      currentDir: FileSystemDirectoryHandle | null,
      signal?: AbortSignal
    ) => {
      setQueue((prev) =>
        prev.map((q) => (q.id === track.id ? { ...q, status: 'fetching_audio', statusNote: undefined } : q))
      );

      try {
        const resp = await fetch(resolveApiUrl('/api/track/prepare', currentSettings.serverUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            artist: track.artistClean,
            title: track.titleClean,
            album: track.album,
            coverUrl: track.coverUrl,
            lyrics: track.lyricsText,
            includeLyrics: currentSettings.includeLyrics,
            audioQuality: currentSettings.audioQuality,
            minDurationSec: currentSettings.minDurationSec,
            maxDurationSec: currentSettings.maxDurationSec,
            forbiddenWords: currentSettings.forbiddenWords,
            extraHint: track.extraHint || '',
            lyricsLang: currentSettings.lyricsLang,
            previewUrl: track.previewUrl,
          }),
        });

        if (!resp.ok) {
          const errJson = (await resp.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || 'No se pudo preparar la canción.');
        }

        setQueue((prev) =>
          prev.map((q) => (q.id === track.id ? { ...q, status: 'tagging_id3' } : q))
        );

        const audioSource = (resp.headers.get('X-Audio-Source') as 'yt-dlp' | 'deezer-preview') || 'deezer-preview';
        const fallbackReason = decodeURIComponent(resp.headers.get('X-Audio-Fallback-Reason') || '');
        const lyricsFound = resp.headers.get('X-Lyrics-Found') === 'true';
        const blob = await resp.blob();
        if (signal?.aborted) {
          throw new DOMException('Cancelada', 'AbortError');
        }
        const blobUrl = URL.createObjectURL(blob);

        let savedToFolder = false;
        if (isCapacitorNative()) {
          const perm = await checkNativeStoragePermission();
          if (perm === 'granted') {
            setQueue((prev) =>
              prev.map((q) => (q.id === track.id ? { ...q, status: 'saving' } : q))
            );
            await writeBlobToNativeStorage(track.relativePath, blob);
            savedToFolder = true;
          }
        } else if (currentDir) {
          setQueue((prev) =>
            prev.map((q) => (q.id === track.id ? { ...q, status: 'saving' } : q))
          );
          const parts = track.relativePath.split('/');
          const fileName = parts.pop() || track.fileName;
          await writeBlobToDirectory(currentDir, parts, fileName, blob);
          savedToFolder = true;
        }

        let previewNote = 'Muestra oficial 30s con ID3';
        if (audioSource === 'deezer-preview') {
          if (fallbackReason === 'servidor-sin-ytdlp') {
            previewNote = 'Muestra 30s (este servidor no tiene yt-dlp)';
          } else if (fallbackReason === 'bloqueo-ip-youtube-y-sin-alternativa') {
            previewNote = 'Muestra 30s (YouTube bloqueó el servidor y SoundCloud sin resultado)';
          } else if (fallbackReason === 'fuentes-completas-sin-coincidencia') {
            previewNote = 'Muestra 30s (sin pista completa válida en YouTube/SoundCloud)';
          }
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === track.id
              ? {
                  ...q,
                  status: 'done',
                  blob,
                  blobUrl,
                  audioSource,
                  hasLyrics: lyricsFound || q.hasLyrics,
                  savedToFolder,
                  statusNote:
                    audioSource === 'deezer-preview'
                      ? previewNote
                      : 'Audio completo con ID3',
                }
              : q
          )
        );

        setHistory((prev) => {
          if (prev.some((h) => h.key === track.uniqueKey)) return prev;
          const next = [
            {
              key: track.uniqueKey,
              artist: track.artistClean,
              title: track.titleClean,
              album: track.album,
              coverUrl: track.coverUrl,
              addedAt: new Date().toISOString(),
              hasLyrics: lyricsFound || track.hasLyrics,
            },
            ...prev,
          ];
          if (isCapacitorNative()) {
            writeHistoryJsonToNativeStorage(
              currentSettings.baseFolderName,
              next.map((n) => n.key)
            ).catch(() => {});
          } else if (currentDir) {
            writeHistoryJsonToDirectory(
              currentDir,
              currentSettings.baseFolderName,
              next.map((n) => n.key)
            ).catch(() => {});
          }
          return next;
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || signal?.aborted) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === track.id ? { ...q, status: 'skipped', statusNote: 'Cancelada' } : q
            )
          );
          return;
        }
        const message = err instanceof Error ? err.message : 'Error procesando MP3.';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === track.id ? { ...q, status: 'error', statusNote: message } : q
          )
        );
      }
    },
    []
  );

  const runQueueBatch = async (itemsToRun: QueuedTrack[]) => {
    if (itemsToRun.length === 0) return;
    cancelQueueRef.current = false;
    setIsQueueRunning(true);
    try {
      for (const item of itemsToRun) {
        if (cancelQueueRef.current) break;
        const controller = new AbortController();
        activeAbortRef.current = controller;
        await processSingleTrack(item, settings, directoryHandle, controller.signal);
      }
    } finally {
      activeAbortRef.current = null;
      setIsQueueRunning(false);
    }
  };

  const handleCancelQueue = () => {
    cancelQueueRef.current = true;
    activeAbortRef.current?.abort();
    setQueue((prev) =>
      prev.map((q) =>
        q.status === 'pending' ||
        q.status === 'fetching_audio' ||
        q.status === 'tagging_id3' ||
        q.status === 'saving'
          ? { ...q, status: 'skipped', statusNote: 'Cancelada' }
          : q
      )
    );
    setIsQueueRunning(false);
  };

  const handleQueueTracks = async (
    candidates: TrackCandidate[],
    mode: CurationMode,
    genreLabel?: string
  ) => {
    const newItems: QueuedTrack[] = candidates.map((c) => {
      const { fileName, relativePath } = buildTrackRelativePath(
        mode,
        c.artistClean,
        c.titleClean,
        settings,
        genreLabel
      );
      return {
        ...c,
        status: 'pending',
        fileName,
        relativePath,
      };
    });

    setQueue((prev) => [...newItems, ...prev]);
    setActiveTab('queue');
    await runQueueBatch(newItems);
  };

  const handleRetryTrack = (id: string) => {
    const target = queue.find((t) => t.id === id);
    if (!target) return;
    if (target.blobUrl) {
      if (playingUrl === target.blobUrl) stopAudio();
      URL.revokeObjectURL(target.blobUrl);
    }
    processSingleTrack(target, settings, directoryHandle);
  };

  const handleRetryFailed = async () => {
    const failed = queue.filter((t) => t.status === 'error');
    if (failed.length === 0) return;
    setQueue((prev) =>
      prev.map((q) => (q.status === 'error' ? { ...q, status: 'pending', statusNote: undefined } : q))
    );
    await runQueueBatch(failed);
  };

  const handleRemoveTrack = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.blobUrl) {
        if (playingUrl === target.blobUrl) stopAudio();
        URL.revokeObjectURL(target.blobUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleClearCompleted = () => {
    setQueue((prev) => {
      for (const item of prev) {
        if (item.status === 'done' && item.blobUrl) {
          if (playingUrl === item.blobUrl) stopAudio();
          URL.revokeObjectURL(item.blobUrl);
        }
      }
      return prev.filter((item) => item.status !== 'done');
    });
  };

  const handleSaveAllToDirectory = async () => {
    if (!directoryHandle) return;
    try {
      const ready = queue.filter((t) => t.status === 'done' && t.blob && !t.savedToFolder);
      for (const track of ready) {
        if (!track.blob) continue;
        const parts = track.relativePath.split('/');
        const fileName = parts.pop() || track.fileName;
        await writeBlobToDirectory(directoryHandle, parts, fileName, track.blob);
        setQueue((prev) =>
          prev.map((q) => (q.id === track.id ? { ...q, savedToFolder: true } : q))
        );
      }
      await writeHistoryJsonToDirectory(
        directoryHandle,
        settings.baseFolderName,
        history.map((h) => h.key)
      );
      setFolderFeedback(`Archivos guardados en ${directoryHandle.name}`);
      setTimeout(() => setFolderFeedback(null), 4000);
    } catch {
      setFolderFeedback('No se pudo guardar en la carpeta. Verifica los permisos e intenta de nuevo.');
      setTimeout(() => setFolderFeedback(null), 5000);
    }
  };

  const handleExportZip = async () => {
    const ready = queue.filter((t) => t.status === 'done' && t.blob);
    if (ready.length === 0) return;
    try {
      const zipBlob = await exportQueueAsZip(
        ready,
        history.map((h) => h.key),
        settings.baseFolderName
      );
      const zipName = `${settings.baseFolderName || 'Biblioteca_Musical'}.zip`;
      triggerSingleDownload(zipBlob, zipName);
    } catch {
      setFolderFeedback('No se pudo generar el archivo ZIP.');
      setTimeout(() => setFolderFeedback(null), 4000);
    }
  };

  const handleImportKeys = (keys: string[]) => {
    setHistory((prev) => {
      const existing = new Set(prev.map((p) => p.key));
      const added: HistoryEntry[] = [];
      for (const rawKey of keys) {
        const cleanKey = rawKey.trim();
        if (!cleanKey || existing.has(cleanKey)) continue;
        existing.add(cleanKey);
        const sepIdx = cleanKey.indexOf(' - ');
        const [art, tit] =
          sepIdx !== -1
            ? [cleanKey.slice(0, sepIdx), cleanKey.slice(sepIdx + 3)]
            : ['Importado', cleanKey];
        added.push({
          key: cleanKey,
          artist: art,
          title: tit,
          addedAt: new Date().toISOString(),
        });
      }
      return [...added, ...prev];
    });
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  const handleTogglePlay = (url: string, label: { title: string; artist: string }) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.addEventListener('ended', () => {
        setPlayingUrl(null);
        setPlayingLabel(null);
      });
      audioRef.current.addEventListener('error', () => {
        setPlayingUrl(null);
        setPlayingLabel(null);
      });
    }

    if (playingUrl === url) {
      audioRef.current.pause();
      setPlayingUrl(null);
      setPlayingLabel(null);
    } else {
      audioRef.current.src = url;
      setPlayingUrl(url);
      setPlayingLabel(label);
      audioRef.current.play().catch(() => {
        setPlayingUrl(null);
        setPlayingLabel(null);
      });
    }
  };

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingUrl(null);
    setPlayingLabel(null);
  };

  const pendingQueueCount = queue.filter(
    (q) =>
      q.status === 'pending' ||
      q.status === 'fetching_audio' ||
      q.status === 'tagging_id3' ||
      q.status === 'saving'
  ).length;

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'discover', label: 'Descubrir', icon: <Compass className="w-5 h-5" /> },
    {
      id: 'queue',
      label: pendingQueueCount > 0 ? `Cola (${pendingQueueCount})` : 'Cola',
      icon: <ListChecks className="w-5 h-5" />,
    },
    { id: 'library', label: 'Biblioteca', icon: <BookMarked className="w-5 h-5" /> },
    { id: 'settings', label: 'Ajustes', icon: <SettingsIcon className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className="font-display text-base sm:text-xl font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer bg-gradient-to-r from-teal-700 via-emerald-600 to-amber-600 dark:from-emerald-400 dark:via-cyan-300 dark:to-amber-300 bg-clip-text text-transparent"
          >
            音楽 · Download Music
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'border-teal-700 dark:border-teal-400 text-zinc-900 dark:text-zinc-100'
                    : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handlePickDirectory}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer ml-2 first:ml-0"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[140px]">
                {directoryHandle ? directoryHandle.name : 'Carpeta destino'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {/* Workspace Utility Toolbar (outside header) */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
            <span>{history.length} canciones en historial</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">
              {directoryHandle ? directoryHandle.name : settings.baseFolderName}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleQuickTheme}
            className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sun className="w-4 h-4 hidden dark:block shrink-0" />
            <Moon className="w-4 h-4 block dark:hidden shrink-0" />
            <span className="hidden dark:inline">Modo claro</span>
            <span className="inline dark:hidden">Modo oscuro</span>
          </button>
        </div>

        {folderFeedback && (
          <div className="mb-5 p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 text-sm text-teal-900 dark:text-teal-200">
            {folderFeedback}
          </div>
        )}

        {activeTab === 'discover' && (
          <DiscoverView
            discoverState={discoverState}
            onUpdateDiscover={updateDiscover}
            onCurate={handleCurate}
            settings={settings}
            onUpdateSettings={updateSettings}
            historyKeys={historyKeys}
            directoryName={directoryHandle?.name || null}
            onPickDirectory={handlePickDirectory}
            onQueueTracks={handleQueueTracks}
            playingPreviewUrl={playingUrl}
            onTogglePreview={(track) =>
              handleTogglePlay(track.previewUrl, {
                title: track.titleClean,
                artist: track.artistClean,
              })
            }
            ytdlpAvailable={ytdlpAvailable}
          />
        )}

        {activeTab === 'queue' && (
          <QueueView
            queue={queue}
            directoryName={directoryHandle?.name || null}
            isQueueRunning={isQueueRunning}
            onPickDirectory={handlePickDirectory}
            onSaveAllToDirectory={handleSaveAllToDirectory}
            onExportZip={handleExportZip}
            onCancelQueue={handleCancelQueue}
            onRetryFailed={handleRetryFailed}
            onRemoveTrack={handleRemoveTrack}
            onClearCompleted={handleClearCompleted}
            onRetryTrack={handleRetryTrack}
            playingUrl={playingUrl}
            onTogglePlay={(url, track) =>
              handleTogglePlay(url, { title: track.titleClean, artist: track.artistClean })
            }
          />
        )}

        {activeTab === 'library' && (
          <LibraryView
            history={history}
            onImportKeys={handleImportKeys}
            onRemoveEntry={(key) =>
              setHistory((prev) => prev.filter((item) => item.key !== key))
            }
            onClearHistory={() => setHistory([])}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={updateSettings}
            directoryName={directoryHandle?.name || null}
            onPickDirectory={handlePickDirectory}
            onClearDirectory={() => setDirectoryHandle(null)}
            ytdlpAvailable={ytdlpAvailable}
            nativeStoragePermission={nativeStoragePermission}
            onRequestNativeStorage={handleRequestNativeStorage}
          />
        )}
      </main>

      {/* Active Audio Mini-Player */}
      {playingUrl && playingLabel && (
        <div className="fixed bottom-16 md:bottom-4 right-4 left-4 md:left-auto md:w-96 z-40 rounded-2xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-3 shadow-xl flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{playingLabel.title}</p>
            <p className="text-xs opacity-75 truncate">{playingLabel.artist}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleTogglePlay(playingUrl, playingLabel)}
              aria-label="Pausar audio"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/10 dark:hover:bg-black/10 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stopAudio}
              aria-label="Cerrar reproductor"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-white/10 dark:hover:bg-black/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                isActive
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {item.icon}
              <span className="text-[11px] font-medium tracking-tight truncate max-w-[76px]">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}

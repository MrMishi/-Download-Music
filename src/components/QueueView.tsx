import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Disc3,
  Download,
  FileArchive,
  FileText,
  FolderCheck,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { QueuedTrack } from '../types/music';
import { triggerSingleDownload } from '../utils/musicHelpers';
import { AlbumCover } from './AlbumCover';

interface QueueViewProps {
  queue: QueuedTrack[];
  directoryName: string | null;
  isQueueRunning: boolean;
  onPickDirectory: () => void;
  onSaveAllToDirectory: () => Promise<void>;
  onExportZip: () => Promise<void>;
  onCancelQueue: () => void;
  onRetryFailed: () => void;
  onRemoveTrack: (id: string) => void;
  onClearCompleted: () => void;
  onRetryTrack: (id: string) => void;
  playingUrl: string | null;
  onTogglePlay: (url: string, track: QueuedTrack) => void;
}

export const QueueView: React.FC<QueueViewProps> = ({
  queue,
  directoryName,
  isQueueRunning,
  onPickDirectory,
  onSaveAllToDirectory,
  onExportZip,
  onCancelQueue,
  onRetryFailed,
  onRemoveTrack,
  onClearCompleted,
  onRetryTrack,
  playingUrl,
  onTogglePlay,
}) => {
  const [lyricsModalTrack, setLyricsModalTrack] = useState<QueuedTrack | null>(null);
  const [savingFolder, setSavingFolder] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [downloadingBatch, setDownloadingBatch] = useState(false);

  const readyTracks = queue.filter((t) => t.status === 'done' && t.blob);
  const failedTracks = queue.filter((t) => t.status === 'error');
  const processingCount = queue.filter(
    (t) => t.status === 'pending' || t.status === 'fetching_audio' || t.status === 'tagging_id3' || t.status === 'saving'
  ).length;

  const handleSaveFolder = async () => {
    setSavingFolder(true);
    try {
      await onSaveAllToDirectory();
    } finally {
      setSavingFolder(false);
    }
  };

  const handleZip = async () => {
    setExportingZip(true);
    try {
      await onExportZip();
    } finally {
      setExportingZip(false);
    }
  };

  const handleDownloadAllIndividual = async () => {
    if (readyTracks.length === 0 || downloadingBatch) return;
    setDownloadingBatch(true);
    try {
      for (const track of readyTracks) {
        if (!track.blob) continue;
        triggerSingleDownload(track.blob, track.fileName);
        await new Promise((r) => setTimeout(r, 350));
      }
    } finally {
      setDownloadingBatch(false);
    }
  };

  const renderStatus = (track: QueuedTrack) => {
    switch (track.status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>En espera</span>
          </span>
        );
      case 'fetching_audio':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Obteniendo audio</span>
          </span>
        );
      case 'tagging_id3':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Etiquetando ID3</span>
          </span>
        );
      case 'saving':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Guardando en carpeta</span>
          </span>
        );
      case 'done':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {track.savedToFolder
                ? 'Guardada en carpeta'
                : track.audioSource === 'yt-dlp'
                ? 'MP3 completo listo'
                : 'MP3 etiquetado listo'}
            </span>
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{track.statusNote || 'Error al procesar'}</span>
          </span>
        );
      case 'skipped':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{track.statusNote || 'Cancelada'}</span>
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Cola de descargas y etiquetado
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
              {readyTracks.length} listas · {processingCount} en proceso · {queue.length} total
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(isQueueRunning || processingCount > 0) && (
              <button
                type="button"
                onClick={onCancelQueue}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>Detener cola</span>
              </button>
            )}

            {failedTracks.length > 0 && !isQueueRunning && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Reintentar fallidas ({failedTracks.length})</span>
              </button>
            )}

            {!directoryName ? (
              <button
                type="button"
                onClick={onPickDirectory}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>Vincular carpeta</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={readyTracks.length === 0 || savingFolder}
                onClick={handleSaveFolder}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savingFolder ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <FolderCheck className="w-4 h-4 shrink-0" />
                )}
                <span>Guardar en {directoryName}</span>
              </button>
            )}

            {readyTracks.length > 1 && (
              <button
                type="button"
                disabled={downloadingBatch}
                onClick={handleDownloadAllIndividual}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {downloadingBatch ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>Descargar MP3s</span>
              </button>
            )}

            <button
              type="button"
              disabled={readyTracks.length === 0 || exportingZip}
              onClick={handleZip}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              {exportingZip ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <FileArchive className="w-4 h-4 shrink-0" />
              )}
              <span>Exportar ZIP</span>
            </button>

            {readyTracks.length > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Limpiar listas
              </button>
            )}
          </div>
        </div>

        {queue.length === 0 ? (
          <div className="py-16 text-center">
            <Disc3 className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              No hay canciones en cola
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Ve a Descubrir para buscar por género, cantante o canción individual.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800 mt-2">
            {queue.map((track) => {
              const audioUrl = track.blobUrl || track.previewUrl;
              const isPlaying = Boolean(audioUrl) && playingUrl === audioUrl;

              return (
                <div
                  key={track.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                    <AlbumCover
                      src={track.coverUrl}
                      alt={`Carátula de ${track.titleClean}`}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {track.artistClean} — {track.titleClean}
                        </p>
                        {renderStatus(track)}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 font-mono truncate">
                        {track.relativePath}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{track.album}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{track.hasLyrics ? 'Letra ID3 incrustada' : 'Sin letra disponible'}</span>
                        {track.statusNote && track.status === 'done' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{track.statusNote}</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    {audioUrl && (
                      <button
                        type="button"
                        onClick={() => onTogglePlay(audioUrl, track)}
                        aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    {track.lyricsText && (
                      <button
                        type="button"
                        onClick={() => setLyricsModalTrack(track)}
                        aria-label="Ver letra"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                    )}

                    {track.blob && (
                      <button
                        type="button"
                        onClick={() => triggerSingleDownload(track.blob!, track.fileName)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span>MP3</span>
                      </button>
                    )}

                    {(track.status === 'error' || track.status === 'skipped') && (
                      <button
                        type="button"
                        onClick={() => onRetryTrack(track.id)}
                        className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Reintentar
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveTrack(track.id)}
                      aria-label="Quitar de la cola"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lyrics Modal */}
      {lyricsModalTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-6 shadow-xl flex flex-col max-h-[80vh]">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {lyricsModalTrack.titleClean}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {lyricsModalTrack.artistClean} · {lyricsModalTrack.album}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLyricsModalTrack(null)}
                aria-label="Cerrar letra"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="mt-4 flex-1 overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              {lyricsModalTrack.lyricsText}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

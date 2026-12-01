import React, { useRef, useState } from 'react';
import { Disc3, Download, Search, Trash2, Upload } from 'lucide-react';
import { HistoryEntry } from '../types/music';
import { normalizarTexto } from '../utils/musicHelpers';
import { AlbumCover } from './AlbumCover';

interface LibraryViewProps {
  history: HistoryEntry[];
  onImportKeys: (keys: string[]) => void;
  onRemoveEntry: (key: string) => void;
  onClearHistory: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  history,
  onImportKeys,
  onRemoveEntry,
  onClearHistory,
}) => {
  const [search, setSearch] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = history.filter((entry) => {
    if (!search.trim()) return true;
    const q = normalizarTexto(search);
    return (
      normalizarTexto(entry.artist).includes(q) ||
      normalizarTexto(entry.title).includes(q) ||
      entry.key.includes(q)
    );
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error('El archivo debe ser una lista JSON como historial_descargas.json.');
      }
      const validKeys = parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
      onImportKeys(validKeys);
      setImportFeedback(`Se importaron ${validKeys.length} claves del historial.`);
    } catch (err) {
      setImportFeedback(
        err instanceof Error ? err.message : 'No se pudo leer el archivo JSON.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportJson = () => {
    const keys = history.map((h) => h.key);
    const blob = new Blob([JSON.stringify(keys, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'historial_descargas.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Biblioteca e historial
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 tabular-nums">
            {history.length} canciones registradas para evitar descargas duplicadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Importar JSON</span>
          </button>

          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleExportJson}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Exportar JSON</span>
          </button>

          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="min-h-[44px] px-3.5 py-2 text-sm font-medium rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vaciar
            </button>
          )}
        </div>
      </div>

      {importFeedback && (
        <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 text-sm text-teal-900 dark:text-teal-200">
          {importFeedback}
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por artista o canción..."
          className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center">
          <Disc3 className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {history.length === 0
              ? 'Tu historial está vacío'
              : 'No hay coincidencias con tu búsqueda'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Puedes importar tu archivo historial_descargas.json de la PC o empezar a preparar canciones.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[540px] overflow-y-auto">
          {filtered.map((entry) => {
            const parsedTs = Date.parse(entry.addedAt);
            const dateLabel = Number.isNaN(parsedTs)
              ? null
              : new Date(parsedTs).toLocaleDateString('es-ES');
            return (
              <div key={entry.key} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AlbumCover
                    src={entry.coverUrl}
                    alt={entry.title}
                    sizeClass="w-10 h-10 rounded-lg"
                    iconSizeClass="w-4 h-4"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      {entry.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      <span>{entry.artist}</span>
                      {entry.album && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{entry.album}</span>
                        </>
                      )}
                      {dateLabel && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{dateLabel}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

              <button
                type="button"
                onClick={() => onRemoveEntry(entry.key)}
                aria-label="Eliminar del historial"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

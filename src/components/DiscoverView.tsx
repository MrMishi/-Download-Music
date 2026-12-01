import React, { useState } from 'react';
import {
  Check,
  Disc3,
  FolderOpen,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  Sparkles,
  User,
} from 'lucide-react';
import { AppSettings, CurationMode, TrackCandidate } from '../types/music';
import { formatearDuracion, resolveApiUrl } from '../utils/musicHelpers';
import { AlbumCover } from './AlbumCover';

interface DiscoverViewProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  historyKeys: Set<string>;
  directoryName: string | null;
  onPickDirectory: () => void;
  onQueueTracks: (
    tracks: TrackCandidate[],
    mode: CurationMode,
    genreLabel?: string
  ) => void;
  playingPreviewUrl: string | null;
  onTogglePreview: (track: TrackCandidate) => void;
}

const GENRE_PRESETS = [
  'Rancheras',
  'Música Llanera',
  'Vallenato',
  'Salsa Clásica',
  'Boleros',
  'Rock en Español',
];

const FOCUS_PRESETS = [
  { label: 'Variado (60% éxitos / 40% joyas)', value: '' },
  { label: 'Las más escuchadas', value: 'las más escuchadas y populares' },
  { label: 'Clásicas imprescindibles', value: 'clásicas antiguas imprescindibles' },
  { label: 'Más recientes', value: 'lanzamientos y éxitos más recientes' },
];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  settings,
  onUpdateSettings,
  historyKeys,
  directoryName,
  onPickDirectory,
  onQueueTracks,
  playingPreviewUrl,
  onTogglePreview,
}) => {
  const [mode, setMode] = useState<CurationMode>('genre');
  const [query, setQuery] = useState('');
  const [extraHint, setExtraHint] = useState('');
  const [focus, setFocus] = useState('');
  const [count, setCount] = useState(12);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<TrackCandidate[]>([]);
  const [lastCuratedMode, setLastCuratedMode] = useState<CurationMode>('genre');
  const [lastGenreLabel, setLastGenreLabel] = useState<string | undefined>(undefined);

  const handleCurate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setError('Escribe un género, cantante o canción para comenzar.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch(resolveApiUrl('/api/curate', settings.serverUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          query: query.trim(),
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

      const list = data.tracks || [];
      setCandidates(list);
      setLastCuratedMode(mode);
      setLastGenreLabel(mode === 'genre' ? query.trim() : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (id: string) => {
    setCandidates((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const toggleAll = (select: boolean) => {
    setCandidates((prev) =>
      prev.map((item) => ({
        ...item,
        selected: item.isDuplicate && settings.avoidDuplicates ? false : select,
      }))
    );
  };

  const selectedTracks = candidates.filter((c) => c.selected);

  const handleAddToQueue = () => {
    if (selectedTracks.length === 0) return;
    onQueueTracks(selectedTracks, lastCuratedMode, lastGenreLabel);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left Configuration Form */}
      <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Nueva descarga musical
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Elige cómo buscar tu música y prepárala con carátula y letra.
            </p>
          </div>
        </div>

        {/* Mode Segmented Control */}
        <div
          role="tablist"
          aria-label="Modo de búsqueda"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 mb-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'genre'}
            onClick={() => {
              setMode('genre');
              setError(null);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'genre'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <ListMusic className="w-4 h-4 shrink-0" />
            <span>Género</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'artist'}
            onClick={() => {
              setMode('artist');
              setError(null);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'artist'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>Cantante</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'single'}
            onClick={() => {
              setMode('single');
              setError(null);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'single'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Music2 className="w-4 h-4 shrink-0" />
            <span>1 Canción</span>
          </button>
        </div>

        <form onSubmit={handleCurate} className="space-y-4">
          {/* Primary Input */}
          <div>
            <label
              htmlFor="music-query"
              className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
            >
              {mode === 'genre'
                ? '¿Qué género deseas descargar?'
                : mode === 'artist'
                ? '¿De qué cantante o agrupación?'
                : 'Canción y cantante'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="music-query"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mode === 'genre'
                    ? 'Ej. Rancheras, Vallenato, Salsa...'
                    : mode === 'artist'
                    ? 'Ej. Vicente Fernández, Reynaldo Armas...'
                    : 'Ej. Vicente Fernández - El Rey'
                }
                className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {mode === 'genre' && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {GENRE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuery(preset)}
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      query.toLowerCase() === preset.toLowerCase()
                        ? 'border-teal-600 bg-teal-600/10 text-teal-800 dark:text-teal-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Extra Hint for Artist mode */}
          {mode === 'artist' && (
            <div>
              <label
                htmlFor="artist-hint"
                className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
              >
                Pista extra opcional
              </label>
              <input
                id="artist-hint"
                type="text"
                value={extraHint}
                onChange={(e) => setExtraHint(e.target.value)}
                placeholder="Ej. salsa bailable Venezuela, música llanera"
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          )}

          {/* Focus & Count for Genre/Artist */}
          {mode !== 'single' && (
            <>
              <div>
                <label
                  htmlFor="curation-focus"
                  className="block text-sm font-medium text-zinc-800 dark:text-zinc-200 mb-1.5"
                >
                  Enfoque de selección
                </label>
                <select
                  id="curation-focus"
                  value={FOCUS_PRESETS.some((f) => f.value === focus) ? focus : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') setFocus(e.target.value);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {FOCUS_PRESETS.map((preset) => (
                    <option key={preset.label} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="custom">Personalizado...</option>
                </select>
                <input
                  type="text"
                  value={focus}
                  onChange={(e) => setFocus(e.target.value)}
                  placeholder="O escribe un enfoque propio (opcional)"
                  className="mt-2 w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="track-count"
                    className="text-sm font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    Cantidad de canciones
                  </label>
                  <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                    {count}
                  </span>
                </div>
                <input
                  id="track-count"
                  type="range"
                  min={5}
                  max={50}
                  step={1}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full accent-teal-700 dark:accent-teal-500 cursor-pointer h-2"
                />
                <div className="flex justify-between text-xs text-zinc-500 dark:text-zinc-400 font-mono mt-1">
                  <span>5</span>
                  <span>20</span>
                  <span>35</span>
                  <span>50</span>
                </div>
              </div>
            </>
          )}

          {/* Quick Options */}
          <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                Incrustar letras (LRCLIB) en los MP3
              </span>
              <input
                type="checkbox"
                checked={settings.includeLyrics}
                onChange={(e) => onUpdateSettings({ includeLyrics: e.target.checked })}
                className="w-5 h-5 accent-teal-700 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 min-h-[44px] cursor-pointer">
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                Saltar duplicados del historial ({historyKeys.size})
              </span>
              <input
                type="checkbox"
                checked={settings.avoidDuplicates}
                onChange={(e) => onUpdateSettings({ avoidDuplicates: e.target.checked })}
                className="w-5 h-5 accent-teal-700 rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Destination Folder Quick Bar */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs text-zinc-500 dark:text-zinc-400">Destino configurado</div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate font-mono">
                {directoryName
                  ? `${directoryName}/${settings.baseFolderName}`
                  : `Descargas / ${settings.baseFolderName}`}
              </div>
            </div>
            <button
              type="button"
              onClick={onPickDirectory}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>{directoryName ? 'Cambiar' : 'Elegir carpeta'}</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Buscando repertorio y metadatos...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {mode === 'single' ? 'Buscar y preparar canción' : 'Generar lista con IA'}
                </span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Right Results / Review Panel */}
      <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 sm:p-6 min-h-[420px] flex flex-col">
        {loading ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-6 w-48 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-5 w-24 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
            </div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 py-3 border-b border-zinc-100 dark:border-zinc-800"
              >
                <div className="w-12 h-12 rounded-xl bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
                  <div className="h-3 w-1/2 rounded bg-zinc-100 dark:bg-zinc-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : candidates.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
            <div className="w-14 h-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4 text-teal-700 dark:text-teal-400">
              <Disc3 className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              Prepara tu tanda de música
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Escribe un género, artista o canción puntual. La aplicación consultará la lista, verificará carátulas en Deezer y letras en LRCLIB, y evitará repetir temas de tu historial.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                  Repertorio encontrado
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {selectedTracks.length} seleccionadas · {candidates.length} propuestas
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAll(true)}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Marcar nuevas
                </button>
                <button
                  type="button"
                  onClick={() => toggleAll(false)}
                  className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[520px] overflow-y-auto my-2">
              {candidates.map((track) => {
                const isPlaying = playingPreviewUrl === track.previewUrl && Boolean(track.previewUrl);
                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-3.5 py-3 transition-opacity ${
                      track.isDuplicate ? 'opacity-65' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSelect(track.id)}
                      aria-label={track.selected ? 'Deseleccionar canción' : 'Seleccionar canción'}
                      className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        track.selected
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'border-zinc-300 dark:border-zinc-700 bg-transparent'
                      }`}
                    >
                      {track.selected && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <AlbumCover
                      src={track.coverUrl}
                      alt={`Carátula de ${track.titleClean}`}
                    />

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {track.titleClean}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        <span>{track.artistClean}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{track.album}</span>
                        {track.durationSec > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono tabular-nums">
                              {formatearDuracion(track.durationSec)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true"> · </span>
                        <span>{track.hasLyrics ? 'Con letra' : 'Sin letra'}</span>
                        {track.isDuplicate && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              Ya en historial
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    {track.previewUrl && (
                      <button
                        type="button"
                        onClick={() => onTogglePreview(track)}
                        aria-label={isPlaying ? 'Pausar muestra' : 'Escuchar muestra'}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Se organizarán en{' '}
                <span className="font-mono text-zinc-800 dark:text-zinc-200">
                  {settings.baseFolderName || 'Descargas'}
                  {lastCuratedMode === 'genre' && settings.groupByGenre && lastGenreLabel
                    ? `/${lastGenreLabel}`
                    : ''}
                  {lastCuratedMode !== 'single' && settings.groupByArtist ? '/Artista' : ''}
                </span>
              </p>
              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={handleAddToQueue}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                Preparar {selectedTracks.length} {selectedTracks.length === 1 ? 'canción' : 'canciones'}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};

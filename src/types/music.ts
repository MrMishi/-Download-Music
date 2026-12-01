export type ThemeMode = 'light' | 'dark' | 'system';

export type CurationMode = 'genre' | 'artist' | 'single';

export type FilenameFormat = 'artist-title' | 'title-artist';

export interface AppSettings {
  theme: ThemeMode;
  baseFolderName: string;
  groupByGenre: boolean;
  groupByArtist: boolean;
  filenameFormat: FilenameFormat;
  includeLyrics: boolean;
  avoidDuplicates: boolean;
  audioQuality: '128' | '192' | '320';
  minDurationSec: number;
  maxDurationSec: number;
  forbiddenWords: string;
  lyricsLang: 'spa' | 'eng';
  serverUrl: string;
}

export interface TrackCandidate {
  id: string;
  artistRaw: string;
  artistClean: string;
  titleRaw: string;
  titleClean: string;
  uniqueKey: string;
  album: string;
  coverUrl: string;
  durationSec: number;
  previewUrl: string;
  hasLyrics: boolean;
  lyricsText: string;
  isDuplicate: boolean;
  selected: boolean;
  genreLabel?: string;
  artistFolderLabel?: string;
  extraHint?: string;
}

export type QueueStatus =
  | 'pending'
  | 'fetching_audio'
  | 'tagging_id3'
  | 'saving'
  | 'done'
  | 'skipped'
  | 'error';

export interface QueuedTrack extends TrackCandidate {
  status: QueueStatus;
  statusNote?: string;
  audioSource?: 'yt-dlp' | 'deezer-preview';
  blob?: Blob;
  blobUrl?: string;
  relativePath: string;
  fileName: string;
  savedToFolder?: boolean;
}

export interface HistoryEntry {
  key: string;
  artist: string;
  title: string;
  album?: string;
  coverUrl?: string;
  addedAt: string;
  hasLyrics?: boolean;
}

export interface DiscoverState {
  mode: CurationMode;
  query: string;
  extraHint: string;
  focus: string;
  count: number;
  loading: boolean;
  error: string | null;
  candidates: TrackCandidate[];
  lastCuratedMode: CurationMode;
  lastGenreLabel?: string;
}


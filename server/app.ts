import 'dotenv/config';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import NodeID3 from 'node-id3';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';

const execFileAsync = promisify(execFile);

let ytdlpAvailable = false;
let ffmpegAvailable = false;
let binariesCheckPromise: Promise<void> | null = null;

export async function detectBinaries(): Promise<void> {
  if (binariesCheckPromise) return binariesCheckPromise;
  binariesCheckPromise = (async () => {
    try {
      await execFileAsync('yt-dlp', ['--version'], { timeout: 5000 });
      ytdlpAvailable = true;
    } catch {
      ytdlpAvailable = false;
    }
    try {
      await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
      ffmpegAvailable = true;
    } catch {
      ffmpegAvailable = false;
    }
    console.log('[startup] Binarios de audio:', { ytdlpAvailable, ffmpegAvailable });
  })();
  return binariesCheckPromise;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Falta configurar GEMINI_API_KEY en el servidor (Variables de entorno / Secrets).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizarTexto(texto: string): string {
  return texto
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function limpiarNombreCarpeta(nombre: string): string {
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

interface DeezerMetadata {
  album: string;
  coverUrl: string;
  durationSec: number;
  previewUrl: string;
}

async function fetchDeezerMetadata(artist: string, title: string): Promise<DeezerMetadata> {
  try {
    const query = encodeURIComponent(`${artist} ${title}`);
    const resp = await fetch(`https://api.deezer.com/search?q=${query}&limit=3`, {
      signal: AbortSignal.timeout(6000),
    });
    if (resp.ok) {
      const json = (await resp.json()) as {
        data?: Array<{
          title?: string;
          duration?: number;
          preview?: string;
          album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
        }>;
      };
      const items = json.data || [];
      if (items.length > 0) {
        const track = items[0];
        return {
          album: track.album?.title || 'Singles',
          coverUrl:
            track.album?.cover_big ||
            track.album?.cover_xl ||
            track.album?.cover_medium ||
            '',
          durationSec: Number(track.duration) || 0,
          previewUrl: track.preview || '',
        };
      }
    }
  } catch {
    // Deezer lookup failed; continue with empty metadata
  }
  return { album: 'Singles', coverUrl: '', durationSec: 0, previewUrl: '' };
}

async function fetchLrclibLyrics(artist: string, title: string): Promise<string> {
  try {
    const params = new URLSearchParams({ artist_name: artist, track_name: title });
    const exactResp = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { 'User-Agent': 'OngakuDownloadMusic/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (exactResp.ok) {
      const data = (await exactResp.json()) as { syncedLyrics?: string; plainLyrics?: string };
      if (data.syncedLyrics || data.plainLyrics) {
        return data.syncedLyrics || data.plainLyrics || '';
      }
    }

    const searchParams = new URLSearchParams({ q: `${artist} ${title}` });
    const searchResp = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`, {
      headers: { 'User-Agent': 'OngakuDownloadMusic/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (searchResp.ok) {
      const results = (await searchResp.json()) as Array<{ syncedLyrics?: string; plainLyrics?: string }>;
      if (Array.isArray(results) && results.length > 0) {
        return results[0].syncedLyrics || results[0].plainLyrics || '';
      }
    }
  } catch {
    // LRCLIB unreachable or no lyrics found
  }
  return '';
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-Audio-Source, X-Audio-Fallback-Reason, X-Lyrics-Found, X-Album-Name, Content-Disposition'
    );
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use('/api', async (_req, _res, next) => {
    await detectBinaries();
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      ytdlpAvailable,
      ffmpegAvailable,
    });
  });

  app.post('/api/curate', async (req, res) => {
    try {
      const {
        mode = 'genre',
        query = '',
        extraHint = '',
        focus = '',
        count = 15,
        avoidKeys = [],
        includeLyrics = true,
      } = req.body as {
        mode: 'genre' | 'artist' | 'single';
        query: string;
        extraHint?: string;
        focus?: string;
        count?: number;
        avoidKeys?: string[];
        includeLyrics?: boolean;
      };

      const trimmedQuery = String(query || '').trim();
      if (!trimmedQuery) {
        res.status(400).json({ error: 'Debes escribir un género, cantante o canción.' });
        return;
      }

      const avoidSet = new Set<string>(Array.isArray(avoidKeys) ? avoidKeys : []);
      let rawTracks: Array<{ artista_principal: string; titulo: string }> = [];

      if (mode === 'single') {
        const sepIdx = trimmedQuery.indexOf(' - ');
        if (sepIdx !== -1) {
          const artPart = trimmedQuery.slice(0, sepIdx);
          const titlePart = trimmedQuery.slice(sepIdx + 3);
          rawTracks = [
            {
              artista_principal: artPart.trim(),
              titulo: titlePart.trim(),
            },
          ];
        } else {
          try {
            const dzResp = await fetch(
              `https://api.deezer.com/search?q=${encodeURIComponent(trimmedQuery)}&limit=1`,
              { signal: AbortSignal.timeout(6000) }
            );
            if (dzResp.ok) {
              const dzJson = (await dzResp.json()) as {
                data?: Array<{ title?: string; artist?: { name?: string } }>;
              };
              const first = dzJson.data?.[0];
              if (first?.artist?.name && first?.title) {
                rawTracks = [
                  {
                    artista_principal: first.artist.name,
                    titulo: first.title,
                  },
                ];
              }
            }
          } catch {
            // fallback below
          }
          if (rawTracks.length === 0) {
            rawTracks = [{ artista_principal: trimmedQuery, titulo: trimmedQuery }];
          }
        }
      } else {
        const safeCount = Math.min(Math.max(Number(count) || 12, 1), 50);
        const sampleAvoid = Array.from(avoidSet).slice(-120);
        const ai = getGenAIClient();

        let prompt = '';
        if (mode === 'genre') {
          const focusRule = focus.trim()
            ? `Prioriza estrictamente este criterio de selección: ${focus.trim()}.`
            : 'Mezcla aproximadamente 60% éxitos clásicos imprescindibles y 40% joyas de cantantes menos comerciales o poco conocidos del género.';

          prompt = `Genera exactamente ${safeCount} canciones individuales reales del género "${trimmedQuery}".
${focusRule}
Reglas estrictas:
- En 'artista_principal' pon solo el cantante o grupo principal (sin 'ft.', sin 'feat.', sin invitados) con ortografía estándar.
- En 'titulo' pon solo el nombre limpio de una canción individual (sin 'Mix', 'Enganchado', 'Video Oficial', 'Letra' o 'En Vivo').
- No repitas estas canciones ya registradas: ${JSON.stringify(sampleAvoid)}.`;
        } else {
          const contextStr = extraHint.trim() ? ` (contexto/género: "${extraHint.trim()}")` : '';
          const focusRule = focus.trim()
            ? `Prioriza este criterio dentro de su repertorio: ${focus.trim()}.`
            : 'Incluye sus mayores éxitos y temas muy buenos de su repertorio real.';
          const artistAvoid = sampleAvoid.filter((k) =>
            k.includes(normalizarTexto(trimmedQuery))
          );

          prompt = `Genera exactamente ${safeCount} canciones individuales reales del artista o agrupación "${trimmedQuery}"${contextStr}.
${focusRule} No incluyas mixes ni popurrís.
Reglas estrictas:
- Usa siempre exactamente "${trimmedQuery}" en 'artista_principal'.
- En 'titulo' pon solo el nombre limpio de una canción individual (sin 'Mix', 'Enganchado', 'Video Oficial', 'Letra', 'En Vivo').
- No repitas estas canciones ya registradas: ${JSON.stringify(artistAvoid)}.`;
        }

        const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
        const requestConfig = {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                artista_principal: {
                  type: Type.STRING,
                  description: 'Nombre estándar del cantante o agrupación principal sin invitados.',
                },
                titulo: {
                  type: Type.STRING,
                  description: 'Nombre limpio de la canción individual.',
                },
              },
              required: ['artista_principal', 'titulo'],
            },
          },
        };

        let responseText = '';
        let lastError: unknown = null;

        for (const model of modelsToTry) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const response = await ai.models.generateContent({
                model,
                contents: prompt,
                config: requestConfig,
              });
              responseText = (response.text ?? '[]').trim();
              if (responseText) break;
            } catch (err) {
              lastError = err;
              const rawMsg = err instanceof Error ? err.message : String(err);
              const isTransient = /429|503|500|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|timeout/i.test(rawMsg);
              const isLocationOrKey = /location is not supported|API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMsg);
              console.warn(`[gemini][${model}][intento ${attempt + 1}]`, rawMsg.slice(0, 260));
              if (isLocationOrKey) break;
              if (isTransient && attempt === 0) {
                await new Promise((r) => setTimeout(r, 900));
                continue;
              }
              break;
            }
          }
          if (responseText) break;
        }

        if (!responseText) {
          throw lastError instanceof Error
            ? lastError
            : new Error('La API de Gemini no respondió.');
        }

        const parsed = JSON.parse(responseText) as Array<{ artista_principal?: string; titulo?: string }>;
        if (!Array.isArray(parsed)) {
          throw new Error('La respuesta de Gemini no tuvo el formato esperado.');
        }

        rawTracks = parsed
          .filter((t) => t.titulo && t.artista_principal)
          .map((t) => ({
            artista_principal: String(t.artista_principal).trim(),
            titulo: String(t.titulo).trim(),
          }));
      }

      const enriched = await mapWithConcurrency(rawTracks, 4, async (item, index) => {
        const artistClean =
          mode === 'artist' ? limpiarNombreCarpeta(trimmedQuery) : limpiarNombreCarpeta(item.artista_principal);
        const searchArtist = item.artista_principal || artistClean;
        const titleClean = item.titulo.replace(/[<>:"/\\|?*]/g, '').trim();
        const uniqueKey = `${normalizarTexto(artistClean)} - ${normalizarTexto(titleClean)}`;

        const [deezer, lyricsText] = await Promise.all([
          fetchDeezerMetadata(searchArtist, titleClean),
          includeLyrics ? fetchLrclibLyrics(searchArtist, titleClean) : Promise.resolve(''),
        ]);

        return {
          id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
          artistRaw: item.artista_principal,
          artistClean,
          titleRaw: item.titulo,
          titleClean,
          uniqueKey,
          album: deezer.album,
          coverUrl: deezer.coverUrl,
          durationSec: deezer.durationSec,
          previewUrl: deezer.previewUrl,
          hasLyrics: Boolean(lyricsText),
          lyricsText,
          isDuplicate: avoidSet.has(uniqueKey),
          selected: !avoidSet.has(uniqueKey),
          genreLabel: mode === 'genre' ? trimmedQuery : undefined,
          extraHint: extraHint.trim() || undefined,
        };
      });

      res.json({ tracks: enriched });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'Error al curar la lista de canciones.';
      console.error('Error in /api/curate:', err);

      let statusCode = 500;
      let friendlyMessage = rawMessage;

      if (/location is not supported/i.test(rawMessage)) {
        statusCode = 400;
        friendlyMessage =
          'Google Gemini rechazó la ubicación del servidor ("User location is not supported"). Asegúrate de que tu servicio en Render esté en una región de EE. UU. (Oregon, Ohio o Virginia) y no en Europa ni ejecutándose desde un país restringido.';
      } else if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMessage)) {
        statusCode = 403;
        friendlyMessage =
          'La clave GEMINI_API_KEY fue rechazada o no tiene permisos para Gemini API. Verifica la variable de entorno en tu servidor.';
      } else if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
        statusCode = 429;
        friendlyMessage =
          'Se alcanzó el límite temporal de solicitudes de Gemini API (429). Espera unos segundos o usa "Canción individual" mientras se restablece la cuota.';
      } else if (/503|UNAVAILABLE|high demand/i.test(rawMessage)) {
        statusCode = 503;
        friendlyMessage =
          'El modelo de Gemini está temporalmente saturado (503). Se intentó con el modelo de respaldo sin éxito; vuelve a intentar en unos segundos o usa "Canción individual".';
      } else if (/NOT_FOUND|404/i.test(rawMessage)) {
        statusCode = 404;
        friendlyMessage =
          'El modelo configurado no está disponible para tu clave/región en Gemini API (404).';
      }

      res.status(statusCode).json({ error: friendlyMessage });
    }
  });

  app.post('/api/track/lyrics', async (req, res) => {
    try {
      const { artist, title } = req.body as { artist: string; title: string };
      if (!artist || !title) {
        res.status(400).json({ error: 'Artista y título requeridos.' });
        return;
      }
      const lyrics = await fetchLrclibLyrics(artist, title);
      res.json({ lyrics });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error buscando letra.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/track/prepare', async (req, res) => {
    let tempDir = '';
    try {
      const {
        artist,
        title,
        album = 'Singles',
        coverUrl = '',
        lyrics = '',
        includeLyrics = true,
        audioQuality = '192',
        minDurationSec = 60,
        maxDurationSec = 420,
        forbiddenWords = 'mix, enganchado, popurri, popurrí, compilacion, compilación, megamix, playlist, álbum completo, album completo',
        extraHint = '',
        lyricsLang = 'spa',
        previewUrl = '',
      } = req.body as {
        artist: string;
        title: string;
        album?: string;
        coverUrl?: string;
        lyrics?: string;
        includeLyrics?: boolean;
        audioQuality?: string;
        minDurationSec?: number;
        maxDurationSec?: number;
        forbiddenWords?: string;
        extraHint?: string;
        lyricsLang?: string;
        previewUrl?: string;
      };

      if (!artist || !title) {
        res.status(400).json({ error: 'Artista y título son obligatorios.' });
        return;
      }

      let audioBuffer: Buffer | null = null;
      let audioSource: 'yt-dlp' | 'deezer-preview' = 'deezer-preview';
      let resolvedCoverUrl = coverUrl;
      let resolvedAlbum = album;
      let resolvedPreviewUrl = previewUrl;
      let resolvedLyrics = lyrics;

      if (!resolvedCoverUrl || !resolvedPreviewUrl) {
        const dz = await fetchDeezerMetadata(artist, title);
        if (!resolvedCoverUrl) resolvedCoverUrl = dz.coverUrl;
        if (!resolvedAlbum || resolvedAlbum === 'Singles') resolvedAlbum = dz.album;
        if (!resolvedPreviewUrl) resolvedPreviewUrl = dz.previewUrl;
      }

      if (includeLyrics && !resolvedLyrics) {
        resolvedLyrics = await fetchLrclibLyrics(artist, title);
      }

      let fallbackReason = '';

      if (ytdlpAvailable && ffmpegAvailable) {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ongaku-'));
        const forbiddenList = forbiddenWords
          .split(',')
          .map((w) => w.trim().toLowerCase())
          .filter(Boolean);

        type SearchEntry = {
          id?: string;
          url?: string;
          webpage_url?: string;
          title?: string;
          duration?: number;
        };

        const searchSource = async (
          searchTerm: string,
          extraArgs: string[]
        ): Promise<SearchEntry[]> => {
          const { stdout } = await execFileAsync(
            'yt-dlp',
            ['--flat-playlist', '--dump-json', '--no-warnings', ...extraArgs, searchTerm],
            { timeout: 18000 }
          );
          return stdout
            .trim()
            .split('\n')
            .map((line) => {
              try {
                return JSON.parse(line) as SearchEntry;
              } catch {
                return null;
              }
            })
            .filter((entry): entry is SearchEntry => {
              if (!entry) return false;
              const dur = Number(entry.duration) || 0;
              if (dur > 0 && (dur < minDurationSec || dur > maxDurationSec)) return false;
              const tLower = (entry.title || '').toLowerCase();
              if (forbiddenList.some((word) => tLower.includes(word))) return false;
              return true;
            });
        };

        const downloadFromUrl = async (
          targetUrl: string,
          extraArgs: string[]
        ): Promise<Buffer | null> => {
          for (const f of fs.readdirSync(tempDir)) {
            if (f.startsWith('track.')) {
              fs.rmSync(path.join(tempDir, f), { force: true });
            }
          }
          const outTemplate = path.join(tempDir, 'track.%(ext)s');
          const outMp3 = path.join(tempDir, 'track.mp3');
          await execFileAsync(
            'yt-dlp',
            [
              '-f',
              'bestaudio/best',
              '--no-playlist',
              '--no-warnings',
              '--socket-timeout',
              '15',
              '-x',
              '--audio-format',
              'mp3',
              '--audio-quality',
              `${audioQuality}K`,
              ...extraArgs,
              '-o',
              outTemplate,
              targetUrl,
            ],
            { timeout: 75000 }
          );
          if (fs.existsSync(outMp3) && fs.statSync(outMp3).size > 0) {
            return fs.readFileSync(outMp3);
          }
          return null;
        };

        let youtubeBlocked = false;

        // 1. YouTube con clientes alternativos y metadata rápida (--flat-playlist)
        try {
          const ytQuery = `ytsearch5:${artist} - ${title} ${extraHint}`.trim();
          const ytArgs = ['--extractor-args', 'youtube:player_client=android_vr,tv,web_safari'];
          const ytEntries = await searchSource(ytQuery, []);
          for (const entry of ytEntries.slice(0, 2)) {
            const videoUrl =
              entry.webpage_url ||
              entry.url ||
              (entry.id ? `https://www.youtube.com/watch?v=${entry.id}` : '');
            if (!videoUrl) continue;
            try {
              const buf = await downloadFromUrl(videoUrl, ytArgs);
              if (buf) {
                audioBuffer = buf;
                audioSource = 'yt-dlp';
                console.log(`[yt-dlp][YouTube] OK: ${artist} - ${title} (${Math.round(buf.length / 1024)} KB)`);
                break;
              }
            } catch (dlErr) {
              const msg = dlErr instanceof Error ? dlErr.message : String(dlErr);
              if (/bot|sign in|confirm|403/i.test(msg)) youtubeBlocked = true;
              console.warn(`[yt-dlp][YouTube] Falló descarga (${artist} - ${title}):`, msg.slice(0, 220));
            }
          }
        } catch (ytErr) {
          const msg = ytErr instanceof Error ? ytErr.message : String(ytErr);
          if (/bot|sign in|confirm|403/i.test(msg)) youtubeBlocked = true;
          console.warn(`[yt-dlp][YouTube] Falló búsqueda (${artist} - ${title}):`, msg.slice(0, 220));
        }

        // 2. Respaldo en SoundCloud (muy estable en IPs de servidores cloud/Render)
        if (!audioBuffer) {
          try {
            const scQuery = `scsearch8:${artist} - ${title}`.trim();
            const scEntries = await searchSource(scQuery, []);
            for (const entry of scEntries.slice(0, 3)) {
              const scUrl = entry.webpage_url || entry.url || '';
              if (!scUrl) continue;
              try {
                const buf = await downloadFromUrl(scUrl, []);
                if (buf) {
                  audioBuffer = buf;
                  audioSource = 'yt-dlp';
                  console.log(`[yt-dlp][SoundCloud] OK: ${artist} - ${title} (${Math.round(buf.length / 1024)} KB)`);
                  break;
                }
              } catch (scDlErr) {
                const msg = scDlErr instanceof Error ? scDlErr.message : String(scDlErr);
                console.warn(`[yt-dlp][SoundCloud] Falló descarga (${artist} - ${title}):`, msg.slice(0, 220));
              }
            }
          } catch (scErr) {
            const msg = scErr instanceof Error ? scErr.message : String(scErr);
            console.warn(`[yt-dlp][SoundCloud] Falló búsqueda (${artist} - ${title}):`, msg.slice(0, 220));
          }
        }

        if (!audioBuffer) {
          fallbackReason = youtubeBlocked
            ? 'bloqueo-ip-youtube-y-sin-alternativa'
            : 'fuentes-completas-sin-coincidencia';
        }
      } else {
        fallbackReason = 'servidor-sin-ytdlp';
      }

      if (!audioBuffer && resolvedPreviewUrl) {
        const audioResp = await fetch(resolvedPreviewUrl, { signal: AbortSignal.timeout(15000) });
        if (audioResp.ok) {
          audioBuffer = Buffer.from(await audioResp.arrayBuffer());
          audioSource = 'deezer-preview';
        }
      }

      if (!audioBuffer) {
        res.status(404).json({
          error: 'No se encontró una pista de audio disponible para esta canción en las fuentes activas.',
        });
        return;
      }

      let coverBuffer: Buffer | undefined;
      let coverMime = 'image/jpeg';
      if (resolvedCoverUrl) {
        try {
          const imgResp = await fetch(resolvedCoverUrl, { signal: AbortSignal.timeout(8000) });
          if (imgResp.ok) {
            coverBuffer = Buffer.from(await imgResp.arrayBuffer());
            const contentType = imgResp.headers.get('content-type') || '';
            if (contentType.includes('png') || resolvedCoverUrl.toLowerCase().endsWith('.png')) {
              coverMime = 'image/png';
            }
          }
        } catch {
          // Continue without embedded cover
        }
      }

      const tags: NodeID3.Tags = {
        title,
        artist,
        album: resolvedAlbum || 'Singles',
      };

      if (coverBuffer) {
        tags.image = {
          mime: coverMime,
          type: { id: 3, name: 'front cover' },
          description: 'Cover',
          imageBuffer: coverBuffer,
        };
      }

      if (includeLyrics && resolvedLyrics) {
        tags.unsynchronisedLyrics = {
          language: lyricsLang || 'spa',
          text: resolvedLyrics,
        };
      }

      const taggedBuffer = NodeID3.write(tags, audioBuffer);
      if (!Buffer.isBuffer(taggedBuffer)) {
        throw new Error('No se pudieron escribir las etiquetas ID3 en el archivo MP3.');
      }
      const safeFileName = `${artist} - ${title}.mp3`.replace(/[<>:"/\\|?*]/g, '');

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeFileName)}`);
      res.setHeader('X-Audio-Source', audioSource);
      if (audioSource === 'deezer-preview' && fallbackReason) {
        res.setHeader('X-Audio-Fallback-Reason', encodeURIComponent(fallbackReason));
      }
      res.setHeader('X-Lyrics-Found', includeLyrics && resolvedLyrics ? 'true' : 'false');
      res.setHeader('X-Album-Name', encodeURIComponent(resolvedAlbum || 'Singles'));
      res.send(taggedBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error preparando el archivo MP3.';
      console.error('Error in /api/track/prepare:', err);
      res.status(500).json({ error: message });
    } finally {
      if (tempDir && fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  app.get('/api/export/python-script', (_req, res) => {
    const fixedScript = `import os
import json
import re
import unicodedata
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import requests
from mutagen.id3 import ID3, APIC, TIT2, TPE1, TALB, USLT, ID3NoHeaderError
from google import genai
from google.genai import types
import yt_dlp

# ================= CONFIGURACIÓN =================
# Usa la variable de entorno GEMINI_API_KEY para no exponer tu clave en el código.
API_KEY = os.environ.get("GEMINI_API_KEY", "")
CARPETA_POR_DEFECTO = Path.home() / "Music" / "Biblioteca_Musical"
# =================================================

if not API_KEY:
    raise RuntimeError("Configura la variable de entorno GEMINI_API_KEY antes de ejecutar.")

client = genai.Client(
    api_key=API_KEY,
    http_options=types.HttpOptions(api_version='v1beta', timeout=45000)
)

lock_historial = threading.Lock()

def normalizar_texto(texto: str) -> str:
    texto = texto.lower().strip()
    texto = ''.join(
        c for c in unicodedata.normalize('NFD', texto)
        if unicodedata.category(c) != 'Mn'
    )
    texto = re.sub(r'[^a-z0-9\\s]', '', texto)
    return re.sub(r'\\s+', ' ', texto)

def limpiar_nombre_carpeta(nombre: str) -> str:
    nombre = re.split(r'\\s+(?:ft\\.?|feat\\.?|y|&|,)\\s+', nombre, flags=re.IGNORECASE)[0]
    nombre = ''.join(
        c for c in unicodedata.normalize('NFD', nombre)
        if unicodedata.category(c) != 'Mn'
    )
    nombre = re.sub(r'[<>:"/\\\\|?*]', '', nombre).strip()
    return nombre.title()

def cargar_historial(archivo_historial: Path) -> set:
    if archivo_historial.exists():
        with open(archivo_historial, "r", encoding="utf-8") as f:
            return set(json.load(f))
    return set()

def registrar_en_historial(historial: set, clave_unica: str, carpeta_base: Path, archivo_historial: Path):
    with lock_historial:
        historial.add(clave_unica)
        carpeta_base.mkdir(parents=True, exist_ok=True)
        with open(archivo_historial, "w", encoding="utf-8") as f:
            json.dump(list(historial), f, ensure_ascii=False, indent=2)

def consultar_gemini_json(prompt: str) -> list[dict]:
    modelos = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]
    for modelo in modelos:
        try:
            response = client.models.generate_content(
                model=modelo,
                contents=prompt,
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            lista = json.loads((response.text or "[]").strip())
            if isinstance(lista, list) and len(lista) > 0:
                return lista
        except Exception as e:
            print(f"   ⚠️ Falló {modelo}: {str(e)[:120]}...")
    raise RuntimeError("Ningún modelo respondió a tiempo.")

def main():
    ruta_custom = input(f"📁 Carpeta donde guardar la música (Enter para {CARPETA_POR_DEFECTO}): ").strip()
    carpeta_base = Path(ruta_custom) if ruta_custom else CARPETA_POR_DEFECTO
    archivo_historial = carpeta_base / "historial_descargas.json"
    carpeta_base.mkdir(parents=True, exist_ok=True)
    historial = cargar_historial(archivo_historial)
    print(f"📂 Biblioteca en {carpeta_base}: {len(historial)} canciones registradas.")

if __name__ == "__main__":
    main()
`;
    res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="descargar_musica_bot.py"');
    res.send(fixedScript);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint de API no encontrado.' });
  });

  return app;
}

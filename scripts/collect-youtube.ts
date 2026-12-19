// scripts/config.ts의 채널들(최자로드 + 라꼰즈의 최자로드 재생목록)에서 영상을 모아 data/videos.json에 쌓는다.
// 시즌1~9는 라꼰즈(옛 더밥스튜디오) 채널 영상이라 최자로드 채널 업로드 목록에는 없다.
// 쿼터: playlists.list 1 + playlistItems.list 페이지당 1 + videos.list 50개당 1 (search.list는 100이라 쓰지 않음)

import type { VideoRecord } from '../src/types.ts';
import { YOUTUBE_SOURCES } from './config.ts';
import { requireEnv } from './lib/env.ts';
import { fetchJson } from './lib/http.ts';
import { readData, writeData } from './lib/io.ts';

const API = 'https://www.googleapis.com/youtube/v3';

type ListResponse<T> = { items: T[]; nextPageToken?: string };

function url(path: string, params: Record<string, string>): string {
  return `${API}/${path}?${new URLSearchParams({ ...params, key: requireEnv('YOUTUBE_API_KEY') })}`;
}

async function listAll<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | undefined;
  do {
    const res = await fetchJson<ListResponse<T>>(
      url(path, { ...params, maxResults: '50', ...(pageToken ? { pageToken } : {}) }),
    );
    items.push(...res.items);
    pageToken = res.nextPageToken;
  } while (pageToken);
  return items;
}

async function channelPlaylists(channelId: string): Promise<{ id: string; title: string }[]> {
  const items = await listAll<{ id: string; snippet: { title: string } }>('playlists', {
    part: 'snippet',
    channelId,
  });
  return items.map((p) => ({ id: p.id, title: p.snippet.title }));
}

async function uploadsPlaylistId(channelId: string): Promise<string> {
  const res = await fetchJson<
    ListResponse<{ contentDetails: { relatedPlaylists: { uploads: string } } }>
  >(url('channels', { part: 'contentDetails', id: channelId }));
  const id = res.items[0]?.contentDetails.relatedPlaylists.uploads;
  if (!id) throw new Error(`채널 ${channelId}를 찾지 못했습니다. scripts/config.ts의 채널 ID를 확인하세요.`);
  return id;
}

async function playlistVideoIds(playlistId: string): Promise<string[]> {
  const items = await listAll<{ contentDetails: { videoId: string } }>('playlistItems', {
    part: 'contentDetails',
    playlistId,
  });
  return items.map((i) => i.contentDetails.videoId);
}

async function fetchVideos(ids: string[]): Promise<VideoRecord[]> {
  const videos: VideoRecord[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const res = await fetchJson<
      ListResponse<{
        id: string;
        snippet: {
          title: string;
          description: string;
          publishedAt: string;
          channelId: string;
          tags?: string[];
        };
      }>
    >(url('videos', { part: 'snippet', id: ids.slice(i, i + 50).join(',') }));
    for (const v of res.items) {
      videos.push({
        videoId: v.id,
        title: v.snippet.title,
        description: v.snippet.description,
        publishedAt: v.snippet.publishedAt,
        channelId: v.snippet.channelId,
        tags: v.snippet.tags ?? [],
      });
    }
  }
  return videos;
}

export async function collectYoutube(): Promise<{ added: number; total: number }> {
  const existing = readData<VideoRecord[]>('videos.json', []);
  const byId = new Map(existing.map((v) => [v.videoId, v]));

  // 영상 → 시리즈(재생목록 이름). 재생목록은 수십 편 규모라 매번 전부 읽는다.
  // 같은 영상이 여러 재생목록(시즌 + 모음집)에 있으면 먼저 본 시즌 재생목록 이름을 쓴다
  const seriesOf = new Map<string, string>();
  const allIds = new Set<string>();
  for (const source of YOUTUBE_SOURCES) {
    const playlists = (await channelPlaylists(source.channelId))
      .filter((p) => !source.playlistFilter || source.playlistFilter.test(p.title))
      .sort((a, b) => Number(/시즌|SEASON/i.test(b.title)) - Number(/시즌|SEASON/i.test(a.title)));
    for (const playlist of playlists) {
      for (const id of await playlistVideoIds(playlist.id)) {
        allIds.add(id);
        if (!seriesOf.has(id)) seriesOf.set(id, playlist.title);
      }
    }
    // 재생목록에 안 들어간 업로드(쇼츠 등)도 포함
    if (source.includeUploads) {
      for (const id of await playlistVideoIds(await uploadsPlaylistId(source.channelId))) allIds.add(id);
    }
  }

  const fresh = await fetchVideos([...allIds].filter((id) => !byId.has(id)));
  for (const v of fresh) byId.set(v.videoId, v);
  for (const [id, series] of seriesOf) {
    const v = byId.get(id);
    if (v) v.series = series;
  }

  const all = [...byId.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  writeData('videos.json', all);
  return { added: fresh.length, total: all.length };
}

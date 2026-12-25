import { TMDB_BASE_URL, filterReleasedMedia, getTmdbKey } from "./tmdb.js";
import {
  filterItemsByServerAvailability,
  hasJapaneseOrKoreanScript,
  isChineseTitle,
  toSimplifiedChinese,
  type CatalogDbLike,
} from "./tvboxService.js";

/** Strip a leading category word users often type before a title, e.g. "韩剧天赋" -> "天赋". TMDB matches titles only, so the prefix would otherwise return nothing. Only strips when a non-empty title remains. */
const CATEGORY_PREFIX_RE =
  /^(国产剧|电视剧|微短剧|纪录片|韩剧|美剧|日剧|泰剧|港剧|台剧|英剧|内地剧|大陆剧|欧美剧|日韩剧|海外剧|华语剧|动画片|动作片|喜剧片|爱情片|科幻片|恐怖片|悬疑片|战争片|剧情片|冒险片|家庭片|奇幻片|历史片|音乐片|犯罪片|惊悚片|西部片|灾难片|传记片|电影|短剧|网剧|动漫|动画|综艺|韩综|美综|日综|韩影|美影|日影|港影|国产片)[\s·•:：\-—_]*(.+)$/;
export function stripLeadingCategory(rawQuery: string): string {
  const trimmed = rawQuery.trim();
  const match = trimmed.match(CATEGORY_PREFIX_RE);
  if (!match) return trimmed;
  const rest = match[2].trim();
  return rest ? rest : trimmed;
}

/** Open-source baseline query parser; extended ranking/alias logic stays in private build overlay. */
export function extractTrailingYear(rawQuery: string): {
  cleanTitle: string;
  targetYear?: string;
} {
  const trimmed = rawQuery.trim();
  const match = trimmed.match(/^(.*?)\s+[（(]?((?:19|20)\d{2})[)）]?\s*$/);
  if (!match) return { cleanTitle: trimmed };
  const candidateTitle = match[1].replace(/[:：\-\s]+$/, "").trim();
  if (!candidateTitle || /^\d+$/.test(candidateTitle)) {
    return { cleanTitle: trimmed };
  }
  return { cleanTitle: candidateTitle, targetYear: match[2] };
}

/** Open-source baseline relevance scorer. */
export function computeSearchRelevance(
  item: any,
  query: string,
  cleanQuery: string,
  targetYear?: string
): number {
  const norm = (s: string) =>
    toSimplifiedChinese(String(s || ""))
      .toLowerCase()
      .replace(/[:：\s\-_'"’“”·.,!?！？()（）]/g, "");

  const titles = [
    item?.title,
    item?.name,
    item?.zh_title,
    item?.original_title,
    item?.original_name,
  ]
    .filter(Boolean)
    .map((s) => norm(String(s)));

  const q = norm(query);
  const cq = norm(cleanQuery);
  let score = 0;

  if (titles.some((t) => t === q || (cq && t === cq))) {
    score += 1000;
  } else if (titles.some((t) => (q && t.startsWith(q)) || (cq && t.startsWith(cq)))) {
    score += 500;
  } else if (titles.some((t) => (q && t.includes(q)) || (cq && t.includes(cq)))) {
    score += 200;
  }

  const votes = Math.max(0, Number(item?.vote_count) || 0);
  const pop = Math.max(0, Number(item?.popularity) || 0);
  score += Math.log10(votes + 1) * 100 + Math.log10(pop + 1) * 40;

  const yearStr = String(item?.release_date || item?.first_air_date || "").slice(0, 4);
  if (targetYear && yearStr === targetYear) {
    score += 400;
  }
  return score;
}

/** Open-source baseline TMDB multi-search + VOD availability filter. */
export async function searchTmdbWithVodAvailability(
  query: string,
  apiKey: string,
  catalogDb?: CatalogDbLike
): Promise<any[]> {
  if (!query || !apiKey) return [];

  const normalizedQuery = stripLeadingCategory(query);
  const { cleanTitle, targetYear } = extractTrailingYear(normalizedQuery);
  const effectiveQuery = targetYear && cleanTitle ? cleanTitle : normalizedQuery.trim();

  const configs = [
    {
      url: `${TMDB_BASE_URL}/search/multi?query=${encodeURIComponent(effectiveQuery)}&page=1&api_key=${apiKey}`,
      isZh: false,
    },
    {
      url: `${TMDB_BASE_URL}/search/multi?query=${encodeURIComponent(effectiveQuery)}&page=1&language=zh-CN&api_key=${apiKey}`,
      isZh: true,
    },
  ];

  const responses = await Promise.allSettled<any>(
    configs.map((cfg) =>
      fetch(cfg.url, { signal: AbortSignal.timeout(4500) }).then((r) => r.json())
    )
  );

  const zhMap = new Map<string, string>();
  const enMap = new Map<string, string>();
  const candidates = new Map<string, any>();

  responses.forEach((res, i) => {
    if (res.status !== "fulfilled" || !Array.isArray(res.value?.results)) return;
    const isZh = configs[i].isZh;
    for (const item of res.value.results) {
      if (!item || typeof item.id !== "number") continue;
      if (item.media_type !== "movie" && item.media_type !== "tv") continue;
      const key = `${item.media_type}:${item.id}`;
      const title = item.title || item.name;
      if (title) {
        if (isChineseTitle(title)) {
          zhMap.set(key, toSimplifiedChinese(title.trim()));
        } else if ((!isZh || !hasJapaneseOrKoreanScript(title)) && !enMap.has(key)) {
          enMap.set(key, title.trim());
        }
      }
      if (!candidates.has(key)) candidates.set(key, item);
    }
  });

  const merged = Array.from(candidates.values()).map((item) => {
    const key = `${item.media_type}:${item.id}`;
    const zhTitle = zhMap.get(key);
    const enTitle =
      enMap.get(key) ||
      item.original_title ||
      item.original_name ||
      item.title ||
      item.name ||
      "";
    return {
      ...item,
      title: item.title !== undefined ? enTitle || item.title : undefined,
      name: item.name !== undefined ? enTitle || item.name : undefined,
      zh_title: zhTitle,
    };
  });

  merged.sort(
    (a, b) =>
      computeSearchRelevance(b, normalizedQuery, effectiveQuery, targetYear) -
      computeSearchRelevance(a, normalizedQuery, effectiveQuery, targetYear)
  );

  const released = filterReleasedMedia(merged, 1).slice(0, 18);
  return filterItemsByServerAvailability(
    released,
    "movie",
    apiKey,
    18,
    { used: 0, max: 30 },
    catalogDb
  );
}

export { getTmdbKey };

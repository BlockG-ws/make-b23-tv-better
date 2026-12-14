import { GM_getValue, GM_setValue, unsafeWindow } from '$';

type CdnGroup = 'policy' | 'domestic' | 'overseas';

export interface CdnInfo {
  key: string;
  group: CdnGroup;
  short: string;
  provider: string;
  label: string;
  host: string | null;
  desc: string;
}

export interface SpeedInfo {
  ok?: boolean;
  speed?: number;
  text: string;
  errType?: '403' | '404' | 'http' | 'empty' | 'timeout' | 'network';
  aborted?: boolean;
  testing?: boolean;
}

export type HealthLevel = 'ok' | 'warn' | 'alert' | 'muted';

export interface HealthStatus {
  level: HealthLevel;
  badgeText: string;
  headline: string;
  code?: 'cold_miss' | 'fallback_pcdn' | 'fallback_backup' | 'interceptor_error';
}

/** 页面侧全局对象；索引签名让脚本能挂载 B 站自己的全局量。 */
export const uw = unsafeWindow as unknown as Window & { [key: string]: unknown };

export const CDN_LIST: CdnInfo[] = [
  { key: 'backupUrl', group: 'policy', short: '备用', provider: '策略', label: '备用 URL', host: null, desc: '仅排除PCDN' },
  { key: 'baseUrl', group: 'policy', short: '基础', provider: '策略', label: '基础  URL （不推荐）', host: null, desc: '恢复 B 站原生分配' },

  { key: 'ali', group: 'domestic', short: 'ali', provider: '阿里云', label: '阿里云（主线）', host: 'upos-sz-mirrorali.bilivideo.com', desc: 'upos-sz-mirrorali.bilivideo.com' },
  { key: 'alib', group: 'domestic', short: 'alib', provider: '阿里云', label: '阿里云（备用）', host: 'upos-sz-mirroralib.bilivideo.com', desc: 'upos-sz-mirroralib.bilivideo.com' },
  { key: 'alio1', group: 'domestic', short: 'alio1', provider: '阿里云', label: '阿里云（O1）', host: 'upos-sz-mirroralio1.bilivideo.com', desc: 'upos-sz-mirroralio1.bilivideo.com' },

  { key: 'hw', group: 'domestic', short: 'hw', provider: '华为云', label: '华为云（融合CDN）', host: 'upos-sz-mirrorhw.bilivideo.com', desc: 'upos-sz-mirrorhw.bilivideo.com' },
  { key: 'hwb', group: 'domestic', short: 'hwb', provider: '华为云', label: '华为云（融合CDN备用）', host: 'upos-sz-mirrorhwb.bilivideo.com', desc: 'upos-sz-mirrorhwb.bilivideo.com' },
  { key: 'hwo1', group: 'domestic', short: 'hwo1', provider: '华为云', label: '华为云（O1）', host: 'upos-sz-mirrorhwo1.bilivideo.com', desc: 'upos-sz-mirrorhwo1.bilivideo.com' },
  { key: 'hw_08c', group: 'domestic', short: '08c', provider: '华为云', label: '华为云（08c）', host: 'upos-sz-mirror08c.bilivideo.com', desc: 'upos-sz-mirror08c.bilivideo.com' },
  { key: 'hw_08h', group: 'domestic', short: '08h', provider: '华为云', label: '华为云（08h）', host: 'upos-sz-mirror08h.bilivideo.com', desc: 'upos-sz-mirror08h.bilivideo.com' },
  { key: 'hw_08ct', group: 'domestic', short: '08ct', provider: '华为云', label: '华为云（08ct）', host: 'upos-sz-mirror08ct.bilivideo.com', desc: 'upos-sz-mirror08ct.bilivideo.com' },
  { key: 'tf_hw', group: 'domestic', short: 'tf_hw', provider: '华为云', label: '华为云（聚合调度）', host: 'upos-tf-all-hw.bilivideo.com', desc: 'upos-tf-all-hw.bilivideo.com' },

  { key: 'cos', group: 'domestic', short: 'cos', provider: '腾讯云', label: '腾讯云（主线）', host: 'upos-sz-mirrorcos.bilivideo.com', desc: 'upos-sz-mirrorcos.bilivideo.com' },
  { key: 'cosb', group: 'domestic', short: 'cosb', provider: '腾讯云', label: '腾讯云（VOD加速）', host: 'upos-sz-mirrorcosb.bilivideo.com', desc: 'upos-sz-mirrorcosb.bilivideo.com' },
  { key: 'coso1', group: 'domestic', short: 'coso1', provider: '腾讯云', label: '腾讯云 · O1 节点', host: 'upos-sz-mirrorcoso1.bilivideo.com', desc: 'upos-sz-mirrorcoso1.bilivideo.com' },
  { key: 'tf_tx', group: 'domestic', short: 'tf_tx', provider: '腾讯云', label: '腾讯云（聚合调度）', host: 'upos-tf-all-tx.bilivideo.com', desc: 'upos-tf-all-tx.bilivideo.com' },

  { key: 'akamai', group: 'overseas', short: 'akam', provider: '海外', label: 'Akamai', host: 'upos-hz-mirrorakam.akamaized.net', desc: 'upos-hz-mirrorakam.akamaized.net' },
  { key: 'aliov', group: 'overseas', short: 'aliov', provider: '海外', label: '阿里云（海外）', host: 'upos-sz-mirroraliov.bilivideo.com', desc: 'upos-sz-mirroraliov.bilivideo.com' },
  { key: 'cosov', group: 'overseas', short: 'cosov', provider: '海外', label: '腾讯云（海外）', host: 'upos-sz-mirrorcosov.bilivideo.com', desc: 'upos-sz-mirrorcosov.bilivideo.com' },
  { key: 'hwov', group: 'overseas', short: 'hwov', provider: '海外', label: '华为云（海外）', host: 'upos-sz-mirrorhwov.bilivideo.com', desc: 'upos-sz-mirrorhwov.bilivideo.com' },
  { key: 'hk_bcache', group: 'overseas', short: 'hk', provider: '海外', label: 'Bilibili 海外', host: 'cn-hk-eq-bcache-01.bilivideo.com', desc: 'cn-hk-eq-bcache-01.bilivideo.com' },
];

export const CDN_MAP: Record<string, CdnInfo> = Object.fromEntries(CDN_LIST.map((item) => [item.key, item]));
export const HOST_TO_CDN: Record<string, CdnInfo> = Object.fromEntries(
  CDN_LIST.filter((i) => i.host).map((i) => [i.host!.toLowerCase(), i]),
);
export const DEFAULT_FALLBACK_KEYS = ['hw_08c', 'hwo1', 'ali', 'cosb'];

export const STORE_KEYS = {
  cdn: 'agy_bili_cdn_service',
  lastSpeeds: 'agy_bili_cdn_last_speeds',
  lastTestTs: 'agy_bili_cdn_last_test_ts',
  topFallbacks: 'agy_bili_cdn_top_fallbacks',
};

export function gmGet<T>(key: string, def: T): T {
  try {
    return GM_getValue(key, def) as T;
  } catch {
    /* fall through to localStorage */
  }
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? def : (JSON.parse(raw) as T);
  } catch {
    return def;
  }
}

export function gmSet(key: string, value: unknown): void {
  try {
    GM_setValue(key, value);
    return;
  } catch {
    /* fall through to localStorage */
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export const nativeFetch: typeof fetch | null = typeof uw.fetch === 'function' ? uw.fetch.bind(uw) : null;

let currentCdn = gmGet(STORE_KEYS.cdn, 'backupUrl');
if (!CDN_MAP[currentCdn]) currentCdn = 'backupUrl';

export function getCurrentCdn(): string {
  return currentCdn;
}

export function setCurrentCdn(key: string): void {
  currentCdn = CDN_MAP[key] ? key : 'backupUrl';
}

export const lastSpeedMap: Record<string, SpeedInfo> = gmGet(STORE_KEYS.lastSpeeds, {}) ?? {};
export let lastTestTs = Number(gmGet(STORE_KEYS.lastTestTs, 0)) || 0;
export function setLastTestTs(ts: number): void {
  lastTestTs = ts;
}

export function computeDynamicFallbacks(speedMap: Record<string, SpeedInfo>): string[] {
  const candidates = CDN_LIST
    .filter((i) => i.group === 'domestic')
    .map((i) => ({ item: i, s: speedMap[i.key] }))
    .filter((x): x is { item: CdnInfo; s: SpeedInfo & { speed: number } } =>
      Boolean(x.s && x.s.ok && typeof x.s.speed === 'number' && x.s.speed > 0),
    )
    .sort((a, b) => b.s.speed - a.s.speed);

  if (candidates.length === 0) return DEFAULT_FALLBACK_KEYS.slice();

  const picked: string[] = [];
  const usedProviders = new Set<string>();
  for (const c of candidates) {
    if (picked.length >= 4) break;
    if (!usedProviders.has(c.item.provider)) {
      usedProviders.add(c.item.provider);
      picked.push(c.item.key);
    }
  }
  for (const c of candidates) {
    if (picked.length >= 4) break;
    if (!picked.includes(c.item.key)) picked.push(c.item.key);
  }
  return picked;
}

export let dynamicFallbacks: string[] = gmGet(STORE_KEYS.topFallbacks, null as string[] | null) ?? [];
if (!Array.isArray(dynamicFallbacks) || dynamicFallbacks.length === 0) {
  dynamicFallbacks = computeDynamicFallbacks(lastSpeedMap);
}

export function setDynamicFallbacks(keys: string[]): void {
  dynamicFallbacks = keys;
}

export interface RuntimeState {
  latestSampleUrls: string[] | null;
  originalBaseHost: string;
  appliedBaseHost: string;
  actualVideoHost: string;
  actualAudioHost: string;
  rewrittenCount: number;
  isLegacyDurl: boolean;
  allowedHosts: Set<string>;
  safeBypass: boolean;
  interceptorErrors: number;
  lastErrorMsg: string;
  speedTestFailReason: '' | 'proxy_timeout' | 'blocked_403';
}

export const runtimeState: RuntimeState = {
  latestSampleUrls: null,
  originalBaseHost: '',
  appliedBaseHost: '',
  actualVideoHost: '',
  actualAudioHost: '',
  rewrittenCount: 0,
  isLegacyDurl: false,
  allowedHosts: new Set(),
  safeBypass: false,
  interceptorErrors: 0,
  lastErrorMsg: '',
  speedTestFailReason: '',
};

// =============================================================================
// 换源引擎：DASH 媒体项择优与跨云备胎
// =============================================================================
const PROXY_TF = 'proxy-tf-all-ws.bilivideo.com';
const MIRROR_REGEX = /^https?:\/\/(?:upos-\w+-(?!302)\w+|(?:upos|proxy)-tf-[^/]+)\.(?:bilivideo|akamaized)\.(?:com|net)\/upgcxcode/i;
const BCACHE_REGEX = /^https?:\/\/cn-[^/]+\.bilivideo\.com\/upgcxcode/i;
const MCDN_TF_REGEX = /^https?:\/\/(?:(?:\d{1,3}\.){3}\d{1,3}|[^/]+\.(?:mcdn\.bilivideo\.(?:com|cn|net)|mountaintoys\.cn|xycdn\.com))(?::\d{1,5})?\/v\d\/resource/i;
const PCDN_HOST_REGEX = /(?:mcdn\.bilivideo\.|szbdyd\.com|mountaintoys\.cn|xycdn\.com|^\d{1,3}(?:\.\d{1,3}){3}$)/i;
const PLAYURL_API_RE = /\/(?:x\/player\/(?:wbi\/)?playurl|pgc\/player\/web(?:\/v2)?\/playurl|pugv\/player\/web\/playurl)(?:\?|$)/i;

export interface MediaItem {
  baseUrl?: string;
  base_url?: string;
  backupUrl?: string[];
  backup_url?: string[];
}

interface Dash {
  video?: MediaItem[];
  audio?: MediaItem[];
  dolby?: { audio?: MediaItem[] };
  flac?: { audio?: MediaItem };
}

interface PlayInfo {
  data?: { dash?: Dash; durl?: unknown[] };
  result?: { dash?: Dash; durl?: unknown[]; video_info?: { dash?: Dash; durl?: unknown[] } };
  dash?: Dash;
}

export function safeParseUrl(str: unknown): URL | null {
  if (typeof str !== 'string') return null;
  try {
    return new URL(str);
  } catch {
    return null;
  }
}

function replaceHost(urlStr: string, newHost: string | null): string {
  const u = safeParseUrl(urlStr);
  if (!u || !newHost) return urlStr;
  u.protocol = 'https:';
  u.hostname = newHost;
  u.port = '';
  return u.toString();
}

export function isPcdnHost(hostname: string | null | undefined): boolean {
  return Boolean(hostname && PCDN_HOST_REGEX.test(hostname));
}

export function isPcdnUrl(urlStr: string): boolean {
  const u = safeParseUrl(urlStr);
  if (!u) return false;
  if (isPcdnHost(u.hostname)) return true;
  return u.searchParams.get('os') === 'mcdn';
}

export function describeHostShort(hostStr: string | null | undefined): string {
  if (!hostStr) return '';
  const cleanHost = hostStr.split(':')[0].toLowerCase();
  if (HOST_TO_CDN[cleanHost]) return HOST_TO_CDN[cleanHost].short;
  if (isPcdnHost(cleanHost)) return 'PCDN';
  if (/^cn-[^.]+\.bilivideo\.com$/i.test(cleanHost)) return 'bcache';
  if (cleanHost.includes('bilivideo.com')) {
    const m = cleanHost.match(/mirror([a-z0-9]+)/i) || cleanHost.match(/upos-[^-]+-([^.]+)/i);
    return m ? m[1] : 'upos';
  }
  return cleanHost.slice(0, 10);
}

export function describeHostFriendly(hostStr: string | null | undefined): string {
  if (!hostStr) return '未知节点';
  const cleanHost = hostStr.split(':')[0].toLowerCase();
  if (HOST_TO_CDN[cleanHost]) return HOST_TO_CDN[cleanHost].label;
  if (isPcdnHost(cleanHost)) return `边缘 PCDN (${cleanHost})`;
  if (/^cn-[^.]+\.bilivideo\.com$/i.test(cleanHost)) return `B 站自建缓存 (${cleanHost.split('.')[0]})`;
  return cleanHost;
}

export function getActiveFallbackList(): CdnInfo[] {
  const list: CdnInfo[] = [];
  for (const key of dynamicFallbacks) {
    if (key === currentCdn) continue;
    const item = CDN_MAP[key];
    if (item?.host) list.push(item);
    if (list.length >= 2) break;
  }
  return list;
}

export function getCdnUrl(urls: string[], serviceKey: string = currentCdn): string {
  if (!Array.isArray(urls) || urls.length === 0) return '';
  const targetService = CDN_MAP[serviceKey] || CDN_MAP.backupUrl;

  if (targetService.key === 'baseUrl') return urls[0];

  // Akamai 拥有独立签名 hdnts，严禁强改其他流域名
  if (targetService.key === 'akamai') {
    const found = urls.find((raw) => {
      const u = safeParseUrl(raw);
      return u && u.hostname === targetService.host;
    });
    return found || urls[0];
  }

  let mcdnTf: string | null = null;
  let bcacheUpgcxcode: string | null = null;
  let mcdnUpgcxcode: string | null = null;
  let last = urls[0];

  for (const url of urls) {
    last = url;
    if (MIRROR_REGEX.test(url)) {
      const u = safeParseUrl(url);
      if (u && u.searchParams.get('os') === 'mcdn') {
        mcdnUpgcxcode ||= url;
        continue;
      }
      if (targetService.key === 'backupUrl') return url;
      return replaceHost(url, targetService.host);
    }

    if (MCDN_TF_REGEX.test(url)) {
      mcdnTf ||= url;
      continue;
    }

    // 正规 B 站自建 bcache（cn-*.bilivideo.com 且 os≠mcdn），优先级高于边缘 PCDN
    if (BCACHE_REGEX.test(url)) {
      const u = safeParseUrl(url);
      if (u && u.searchParams.get('os') !== 'mcdn') {
        bcacheUpgcxcode ||= url;
        continue;
      }
    }

    // 边缘 /upgcxcode/（严禁命中 /v1/resource/ 防 403）
    if (url.includes('/upgcxcode/') && !url.includes('/v1/resource/')) {
      mcdnUpgcxcode ||= url;
      continue;
    }

    // 老式 szbdyd PCDN 还原 xy_usource
    if (url.includes('szbdyd.com')) {
      const u = safeParseUrl(url);
      if (u) {
        const host = u.searchParams.get('xy_usource') || targetService.host;
        if (host) return replaceHost(url, host);
      }
    }
  }

  if (bcacheUpgcxcode) {
    if (targetService.key === 'backupUrl') return bcacheUpgcxcode;
    return replaceHost(bcacheUpgcxcode, targetService.host || CDN_MAP.ali.host);
  }
  if (mcdnUpgcxcode) {
    return replaceHost(mcdnUpgcxcode, targetService.host || CDN_MAP.ali.host);
  }
  if (mcdnTf) {
    return `https://${PROXY_TF}/?url=${encodeURIComponent(mcdnTf)}`;
  }
  return last;
}

function rewriteMediaItem(item: MediaItem, isAudio: boolean, captureSample: boolean): void {
  if (!item || typeof item !== 'object') return;
  const base = item.baseUrl || item.base_url;
  const backups = Array.isArray(item.backupUrl)
    ? item.backupUrl
    : Array.isArray(item.backup_url)
      ? item.backup_url
      : [];

  const origUrls: string[] = [];
  const seenOrig = new Set<string>();
  for (const u of [base, ...backups]) {
    if (typeof u === 'string' && u.startsWith('http') && !seenOrig.has(u)) {
      seenOrig.add(u);
      origUrls.push(u);
      const parsed = safeParseUrl(u);
      if (parsed) runtimeState.allowedHosts.add(parsed.hostname.toLowerCase());
    }
  }
  if (origUrls.length === 0) return;

  if (captureSample && !isAudio) {
    runtimeState.latestSampleUrls = origUrls.slice();
    const origU = safeParseUrl(origUrls[0]);
    if (origU) runtimeState.originalBaseHost = origU.host;
  }

  if (currentCdn === 'baseUrl' || runtimeState.safeBypass) {
    if (captureSample && !isAudio) {
      const u = safeParseUrl(origUrls[0]);
      if (u) runtimeState.appliedBaseHost = u.host;
    }
    return;
  }

  const preferred = getCdnUrl(origUrls, currentCdn);
  if (!preferred) return;

  // 动态跨云商业备胎（跳过主选，最多补 3 个）
  const commercialBackups: string[] = [];
  if (currentCdn !== 'backupUrl' && currentCdn !== 'akamai') {
    const prefU = safeParseUrl(preferred);
    if (prefU && prefU.pathname.startsWith('/upgcxcode/')) {
      for (const fbKey of dynamicFallbacks) {
        if (fbKey === currentCdn) continue;
        const fbHost = CDN_MAP[fbKey]?.host;
        if (!fbHost || fbHost === prefU.hostname) continue;
        const fbUrl = replaceHost(preferred, fbHost);
        if (fbUrl && fbUrl !== preferred) {
          commercialBackups.push(fbUrl);
          runtimeState.allowedHosts.add(fbHost.toLowerCase());
        }
        if (commercialBackups.length >= 3) break;
      }
    }
  }

  const prefParsed = safeParseUrl(preferred);
  if (prefParsed) runtimeState.allowedHosts.add(prefParsed.hostname.toLowerCase());

  const cleanFallbacks: string[] = [];
  const dirtyFallbacks: string[] = [];
  const seenFinal = new Set<string>([preferred, ...commercialBackups]);
  for (const u of origUrls) {
    if (seenFinal.has(u)) continue;
    seenFinal.add(u);
    if (isPcdnUrl(u)) dirtyFallbacks.push(u);
    else cleanFallbacks.push(u);
  }
  const finalBackups = [...commercialBackups, ...cleanFallbacks, ...dirtyFallbacks];

  if ('baseUrl' in item) item.baseUrl = preferred;
  if ('base_url' in item) item.base_url = preferred;
  if ('backupUrl' in item) item.backupUrl = finalBackups;
  if ('backup_url' in item) item.backup_url = finalBackups;

  if (captureSample && !isAudio) {
    if (prefParsed) runtimeState.appliedBaseHost = prefParsed.host;
    runtimeState.rewrittenCount += 1;
    runtimeState.isLegacyDurl = false;
  }
}

/** API 响应结构随场景变化，按已知的 DASH 形状逐层取值。 */
export function processPlayInfoPayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || runtimeState.safeBypass) return payload;
  const p = payload as PlayInfo;
  const dash = p.data?.dash ?? p.result?.dash ?? p.result?.video_info?.dash ?? p.dash;

  if (!dash) {
    const durl = p.data?.durl ?? p.result?.durl ?? p.result?.video_info?.durl;
    if (Array.isArray(durl) && durl.length > 0) runtimeState.isLegacyDurl = true;
    return payload;
  }

  dash.video?.forEach((v, idx) => rewriteMediaItem(v, false, idx === 0));
  dash.audio?.forEach((a) => rewriteMediaItem(a, true, false));
  dash.dolby?.audio?.forEach((a) => rewriteMediaItem(a, true, false));
  if (dash.flac?.audio) rewriteMediaItem(dash.flac.audio, true, false);
  return payload;
}

function recordInterceptorError(source: string, err: unknown): void {
  runtimeState.interceptorErrors += 1;
  runtimeState.lastErrorMsg = `${source}: ${(err as Error)?.message || String(err)}`;
  if (runtimeState.interceptorErrors >= 2 && !runtimeState.safeBypass) {
    runtimeState.safeBypass = true;
  }
}

interface PlayurlXhr extends XMLHttpRequest {
  __mbtvIsPlayurl?: boolean;
  __mbtvRewrittenText?: string;
  __mbtvRewrittenObj?: boolean;
  __mbtvInRespTextGetter?: boolean;
  __mbtvInRespGetter?: boolean;
}

export function installCdnHooks(): void {
  // 劫持 window.__playinfo__
  try {
    let playinfo = uw.__playinfo__;
    if (playinfo) processPlayInfoPayload(playinfo);
    Object.defineProperty(uw, '__playinfo__', {
      configurable: true,
      enumerable: true,
      get() {
        return playinfo;
      },
      set(val: unknown) {
        try {
          playinfo = processPlayInfoPayload(val);
        } catch (e) {
          recordInterceptorError('__playinfo__', e);
          playinfo = val;
        }
      },
    });
  } catch (e) {
    recordInterceptorError('defineProperty(__playinfo__)', e);
  }

  // 劫持 fetch，改写 playurl 响应
  if (typeof uw.fetch === 'function') {
    const originalFetch = uw.fetch;
    uw.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
      const req = args[0];
      const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
      const res = await originalFetch.apply(this, args);
      if (!url || runtimeState.safeBypass || !PLAYURL_API_RE.test(url)) return res;

      try {
        const json = await res.clone().json();
        processPlayInfoPayload(json);
        const headers = new Headers(res.headers);
        headers.delete('content-length');
        return new Response(JSON.stringify(json), { status: res.status, statusText: res.statusText, headers });
      } catch (e) {
        recordInterceptorError('fetch', e);
        return res;
      }
    };
  }

  // 劫持 XHR：open 标记 + 响应改写
  if (typeof XMLHttpRequest === 'function') {
    const xhrProto = XMLHttpRequest.prototype;
    const nativeOpen: (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ) => void = xhrProto.open;
    xhrProto.open = function (
      this: PlayurlXhr,
      method: string,
      url: string | URL,
      ...rest: [async?: boolean, username?: string | null, password?: string | null]
    ): void {
      this.__mbtvIsPlayurl = PLAYURL_API_RE.test(String(url || ''));
      this.__mbtvRewrittenText = undefined;
      this.__mbtvRewrittenObj = false;
      return nativeOpen.call(this, method, url, ...rest);
    };

    const origRespTextDesc = Object.getOwnPropertyDescriptor(xhrProto, 'responseText');
    const origRespDesc = Object.getOwnPropertyDescriptor(xhrProto, 'response');

    const rewritePlayurlText = (xhr: PlayurlXhr, raw: string): string => {
      if (runtimeState.safeBypass) return raw;
      if (xhr.__mbtvRewrittenText !== undefined) return xhr.__mbtvRewrittenText;
      try {
        const json = JSON.parse(raw) as unknown;
        processPlayInfoPayload(json);
        xhr.__mbtvRewrittenText = JSON.stringify(json);
        return xhr.__mbtvRewrittenText;
      } catch (e) {
        recordInterceptorError('xhr.text', e);
        return raw;
      }
    };

    if (origRespTextDesc?.get) {
      Object.defineProperty(xhrProto, 'responseText', {
        configurable: true,
        get(this: PlayurlXhr) {
          if (this.__mbtvInRespTextGetter) return origRespTextDesc.get!.call(this);
          this.__mbtvInRespTextGetter = true;
          try {
            const raw: unknown = origRespTextDesc.get!.call(this);
            if (!this.__mbtvIsPlayurl || this.readyState !== 4 || typeof raw !== 'string') return raw;
            return rewritePlayurlText(this, raw);
          } finally {
            this.__mbtvInRespTextGetter = false;
          }
        },
      });
    }

    if (origRespDesc?.get) {
      Object.defineProperty(xhrProto, 'response', {
        configurable: true,
        get(this: PlayurlXhr) {
          if (this.__mbtvInRespGetter) return origRespDesc.get!.call(this);
          this.__mbtvInRespGetter = true;
          try {
            const raw: unknown = origRespDesc.get!.call(this);
            if (!this.__mbtvIsPlayurl || this.readyState !== 4) return raw;
            if (typeof raw === 'string') return rewritePlayurlText(this, raw);
            if (raw && typeof raw === 'object' && !this.__mbtvRewrittenObj && !runtimeState.safeBypass) {
              try {
                processPlayInfoPayload(raw);
                this.__mbtvRewrittenObj = true;
              } catch (e) {
                recordInterceptorError('xhr.obj', e);
              }
            }
            return raw;
          } finally {
            this.__mbtvInRespGetter = false;
          }
        },
      });
    }
  }
}

// =============================================================================
// 状态展示
// =============================================================================
export function syncActualPlayerHosts(): void {
  try {
    const player = uw.player as { getMediaInfo?: () => { playUrl?: string } } | undefined;
    const rawPlayUrl = player?.getMediaInfo?.()?.playUrl;
    if (typeof rawPlayUrl === 'string' && rawPlayUrl.includes('http')) {
      const matches = rawPlayUrl.match(/https?:\/\/[^/,\s]+/g);
      if (matches && matches.length > 0) {
        const vHost = matches[0].replace(/^https?:\/\//, '');
        const aHost = (matches[1] || '').replace(/^https?:\/\//, '');
        if (vHost !== runtimeState.actualVideoHost || aHost !== runtimeState.actualAudioHost) {
          runtimeState.actualVideoHost = vHost;
          runtimeState.actualAudioHost = aHost;
        }
      }
    }
  } catch {
    /* player not ready */
  }
}

export function computeHealthStatus(): HealthStatus {
  if (runtimeState.safeBypass) {
    return { level: 'alert', badgeText: '已熔断', headline: '检测到脚本兼容异常，已自动退回 B 站原版防黑屏', code: 'interceptor_error' };
  }
  if (currentCdn === 'baseUrl') {
    return { level: 'muted', badgeText: '原源', headline: '已暂停接管 · 当前使用 B 站原始分配' };
  }
  if (runtimeState.isLegacyDurl) {
    return { level: 'muted', badgeText: '单流', headline: '当前为传统单流视频，无需换源' };
  }

  const actualHost = runtimeState.actualVideoHost || runtimeState.appliedBaseHost;
  const actualClean = (actualHost || '').split(':')[0].toLowerCase();
  const appliedClean = (runtimeState.appliedBaseHost || '').split(':')[0].toLowerCase();

  // 本页加载快于脚本注入
  if (runtimeState.rewrittenCount === 0 && actualClean && isPcdnHost(actualClean)) {
    return { level: 'alert', badgeText: 'PCDN', code: 'cold_miss', headline: '本页加载快于脚本注入，当前正走边缘 PCDN' };
  }

  if (!actualClean) {
    return { level: 'ok', badgeText: CDN_MAP[currentCdn]?.short || 'CDN', headline: `当前：${CDN_MAP[currentCdn]?.label}` };
  }

  // 实际播到了 PCDN
  if (isPcdnHost(actualClean)) {
    return { level: 'alert', badgeText: 'PCDN', code: 'fallback_pcdn', headline: '所选节点暂缺该视频缓存，已自动回退' };
  }

  // 实际播的与预期主节点不同（自动切到了跨云后备）
  if (appliedClean && actualClean !== appliedClean && currentCdn !== 'backupUrl') {
    const actualShort = describeHostShort(actualClean);
    return {
      level: 'warn',
      badgeText: `使用 ${actualShort} 后备`,
      code: 'fallback_backup',
      headline: `${describeHostFriendly(appliedClean)} 暂不可用，已切换至 ${describeHostFriendly(actualClean)}`,
    };
  }

  const shortName = describeHostShort(actualClean);
  const headline = `当前使用 ${describeHostFriendly(actualClean)}`;
  return { level: 'ok', badgeText: shortName || CDN_MAP[currentCdn]?.short || 'CDN', headline };
}

export function buildDiagnosticReport(): string {
  const health = computeHealthStatus();
  const topSpeeds = Object.entries(lastSpeedMap)
    .filter(([, v]) => v && v.ok && typeof v.speed === 'number')
    .sort((a, b) => (b[1].speed as number) - (a[1].speed as number))
    .slice(0, 3)
    .map(([k, v]) => `${k}:${v.speed!.toFixed(1)}MB/s`);

  return [
    `[B23 CDN v1 脱敏诊断报告]`,
    `策略: ${currentCdn} | 状态: ${health.level}${health.code ? ` (${health.code})` : ''}`,
    `原始分配: ${runtimeState.originalBaseHost || '未知'}`,
    `改写目标: ${runtimeState.appliedBaseHost || '未改写'} (次数: ${runtimeState.rewrittenCount})`,
    `实际播放: 视频=${runtimeState.actualVideoHost || '未知'} / 音频=${runtimeState.actualAudioHost || '未知'}`,
    `后备顺序: ${dynamicFallbacks.join(' -> ')}`,
    `测速节点排行: ${topSpeeds.join(', ') || '未测速'}`,
    `停止替换: ${runtimeState.safeBypass ? `发生错误 (${runtimeState.lastErrorMsg})` : '正常'}`,
  ].join('\n');
}

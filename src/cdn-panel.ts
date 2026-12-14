import { GM_registerMenuCommand } from '$';
import {
  CDN_LIST,
  CDN_MAP,
  STORE_KEYS,
  buildDiagnosticReport,
  computeDynamicFallbacks,
  computeHealthStatus,
  getActiveFallbackList,
  getCdnUrl,
  getCurrentCdn,
  gmSet,
  lastSpeedMap,
  lastTestTs,
  nativeFetch,
  runtimeState,
  setCurrentCdn,
  setDynamicFallbacks,
  setLastTestTs,
  syncActualPlayerHosts,
} from './cdn';
import type { CdnInfo, HealthStatus, SpeedInfo } from './cdn';
import panelCss from './cdn-panel.css?inline';

// =============================================================================
// 串行拉流测速
// =============================================================================
const TEST_MAX_BYTES = 6 * 1024 * 1024;
const TEST_TIMEOUT_MS = 6000;
const FALLBACK_SAMPLES = [
  { bvid: 'BV1fK4y1t7hj', cid: '196018899' },
  { bvid: 'BV1GJ411x7h7', cid: '137649199' },
];

async function fetchFallbackSampleUrls(): Promise<string[]> {
  const fetcher = nativeFetch || window.fetch.bind(window);
  let lastErr: unknown = null;
  for (const s of FALLBACK_SAMPLES) {
    try {
      const apiUrl = `https://api.bilibili.com/x/player/playurl?bvid=${s.bvid}&cid=${s.cid}&qn=80&fnval=16&fourk=0`;
      const res = await fetcher(apiUrl, { credentials: 'include', cache: 'no-store' });
      const json = (await res.json()) as {
        data?: { dash?: { video?: { baseUrl?: string; base_url?: string; backupUrl?: string[]; backup_url?: string[] }[] } };
      };
      const firstVideo = json?.data?.dash?.video?.[0];
      if (!firstVideo) continue;
      const list = [
        firstVideo.baseUrl || firstVideo.base_url,
        ...(firstVideo.backupUrl || firstVideo.backup_url || []),
      ].filter((u): u is string => Boolean(u));
      if (list.length > 0) return list;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('样本流获取失败，请先打开任意视频页');
}

async function measureSingleUrl(url: string, onAbortRegister?: (fn: () => void) => void): Promise<SpeedInfo> {
  const fetcher = nativeFetch || window.fetch.bind(window);
  const ctrl = new AbortController();
  let userAborted = false;
  let timedOut = false;

  onAbortRegister?.(() => {
    userAborted = true;
    ctrl.abort();
  });

  const startTs = performance.now();
  let loadedBytes = 0;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TEST_TIMEOUT_MS);

  const calcSpeed = (bytes: number, ms: number) => (bytes > 0 && ms > 0 ? bytes / (ms * 1000) : 0);

  try {
    const res = await fetcher(url, {
      method: 'GET',
      headers: { Range: `bytes=0-${TEST_MAX_BYTES - 1}` },
      credentials: 'omit',
      cache: 'no-store',
      signal: ctrl.signal,
    });

    if (res.status === 403) {
      clearTimeout(timer);
      return { ok: false, errType: '403', text: '节点拒绝 (403)' };
    }
    if (res.status === 404) {
      clearTimeout(timer);
      return { ok: false, errType: '404', text: '无缓存 (404)' };
    }
    if (!res.ok && res.status !== 206) {
      clearTimeout(timer);
      return { ok: false, errType: 'http', text: `异常 (${res.status})` };
    }
    if (!res.body || typeof res.body.getReader !== 'function') {
      const buf = await res.arrayBuffer();
      clearTimeout(timer);
      const mbps = calcSpeed(buf.byteLength, performance.now() - startTs);
      return { ok: true, speed: mbps, text: `${mbps.toFixed(1)} MB/s` };
    }

    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      loadedBytes += value.byteLength;
      if (loadedBytes >= TEST_MAX_BYTES) {
        ctrl.abort();
        break;
      }
    }
    clearTimeout(timer);
    const ms = performance.now() - startTs;
    if (loadedBytes <= 0) return { ok: false, errType: 'empty', text: '空响应' };
    const mbps = calcSpeed(loadedBytes, ms);
    return { ok: true, speed: mbps, text: `${mbps.toFixed(1)} MB/s` };
  } catch {
    clearTimeout(timer);
    if (userAborted) return { ok: false, aborted: true, text: '已取消' };
    const ms = performance.now() - startTs;
    if (timedOut && loadedBytes > 64 * 1024) {
      const mbps = calcSpeed(loadedBytes, ms);
      return { ok: true, speed: mbps, text: `${mbps.toFixed(1)} MB/s` };
    }
    if (timedOut) return { ok: false, errType: 'timeout', text: '连接超时' };
    if (loadedBytes >= TEST_MAX_BYTES) {
      const mbps = calcSpeed(loadedBytes, ms);
      return { ok: true, speed: mbps, text: `${mbps.toFixed(1)} MB/s` };
    }
    return { ok: false, errType: 'network', text: '网络异常' };
  }
}

function formatRelativeTime(ts: number): string {
  if (!ts) return '尚未测速';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 2) return '刚刚测速';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH} 小时前`;
  const diffD = Math.floor(diffH / 24);
  return `${diffD} 天前`;
}

// =============================================================================
// UI 状态
// =============================================================================
const SETTING_ITEM_ID = 'bilisage-setting-item';
const PANEL_WIDTH = 286;
const RESUME_STORE_KEY = 'bilisage_resume_progress';

let panelHost: HTMLDivElement | null = null;
let panelMode: 'modal' | 'popover' | 'native' = 'modal';
interface NativeCdnState {
  right: HTMLElement;
  content: DocumentFragment;
  host: HTMLElement | null;
}
let nativeState: NativeCdnState | null = null;
let ignoreMoreClick = false;
let outsideClickHandler: ((e: MouseEvent) => void) | null = null;
let isTesting = false;
let abortCurrentTest: (() => void) | null = null;
let badgeRefreshTimer: number | null = null;

function injectBadgeStyles(): void {
  if (document.getElementById('bilisage-badge-css')) return;
  const style = document.createElement('style');
  style.id = 'bilisage-badge-css';
  style.textContent = `
    .bpx-player-ctrl-setting-box {
        top: auto !important;
        height: auto !important;
    }
    .bpx-player-ctrl-setting-menu,
    .bpx-player-ctrl-setting-menu .bui-panel-wrap,
    .bpx-player-ctrl-setting-menu-left {
        height: auto !important;
        max-height: none !important;
    }
    .bpx-player-ctrl-setting.bpx-player-ctrl-btn .bpx-player-ctrl-setting-box .bpx-player-ctrl-setting-menu .bui-panel-wrap,
    .bpx-player-ctrl-setting.bpx-player-ctrl-btn .bpx-player-ctrl-setting-box .bpx-player-ctrl-setting-menu .bui-panel-item {
        min-height: 0 !important;
    }
    .bpx-player-ctrl-setting.bpx-player-ctrl-btn:not(.bpx-state-right) .bpx-player-ctrl-setting-box .bpx-player-ctrl-setting-menu .bui-panel-item:nth-child(2),
    .bpx-player-ctrl-setting.bpx-player-ctrl-btn.bpx-state-right .bpx-player-ctrl-setting-box .bpx-player-ctrl-setting-menu .bui-panel-item:nth-child(1) {
        height: 0 !important;
        min-height: 0 !important;
        overflow: hidden !important;
    }
    .bpx-player-ctrl-setting-menu-left {
        position: relative !important;
    }
    #${SETTING_ITEM_ID} {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        width: 100%;
        height: 32px;
        padding: 0;
        margin: 0;
        cursor: pointer;
        color: #ffffff;
        font-size: 12px;
        line-height: 32px;
        white-space: nowrap;
        user-select: none;
    }
    #${SETTING_ITEM_ID}:hover { color: var(--bpx-fn-color); }
    #${SETTING_ITEM_ID} .bs-set-label { flex-shrink: 0; }
    #${SETTING_ITEM_ID} .bs-arrow {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 32px;
        flex-shrink: 0;
    }
    #${SETTING_ITEM_ID} .bs-arrow svg {
        display: block;
        width: 16px;
        height: 32px;
        fill: currentColor;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function ensureControlBadge(): void {
  // 清理旧版本残留在控制栏的徽章（若存在）
  document.getElementById('bilisage-ctrl-badge')?.remove();

  const menu = document.querySelector('.bpx-player-ctrl-setting-menu-left');
  if (!menu) return;
  injectBadgeStyles();

  let item = document.getElementById(SETTING_ITEM_ID);
  const moreBtn = menu.querySelector('.bpx-player-ctrl-setting-more');
  if (!item) {
    item = document.createElement('div');
    item.id = SETTING_ITEM_ID;
    item.innerHTML =
      '<span class="bs-set-label">线路</span><span class="bs-arrow" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="m9.188 7.999-3.359 3.359a.75.75 0 1 0 1.061 1.061l3.889-3.889a.75.75 0 0 0 0-1.061L6.89 3.58a.75.75 0 1 0-1.061 1.061l3.359 3.358z"></path></svg></span>';
    item.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!openNativeCdnPanel()) openPanel({ mode: 'popover' });
    });
    if (moreBtn) menu.insertBefore(item, moreBtn);
    else menu.appendChild(item);
  } else if (item.parentElement !== menu) {
    if (moreBtn) menu.insertBefore(item, moreBtn);
    else menu.appendChild(item);
  }

  const health = computeHealthStatus();
  const fbNames = getActiveFallbackList().map((i) => i.short).join(' / ');
  item.title = `${health.headline}${fbNames ? ` · ${fbNames}` : ''}`;
}

function scheduleBadgeRefresh(): void {
  if (badgeRefreshTimer !== null) return;
  badgeRefreshTimer = window.setTimeout(() => {
    badgeRefreshTimer = null;
    ensureControlBadge();
  }, 120);
}

function saveResumeProgress(): void {
  try {
    const v = document.querySelector<HTMLMediaElement>('video, bwp-video');
    if (v && Number.isFinite(v.currentTime) && v.currentTime > 2) {
      sessionStorage.setItem(
        RESUME_STORE_KEY,
        JSON.stringify({ path: location.pathname, time: Math.floor(v.currentTime), playing: !v.paused, ts: Date.now() }),
      );
    }
  } catch {
    /* storage unavailable */
  }
}

function restoreResumeProgressIfAny(): void {
  try {
    const raw = sessionStorage.getItem(RESUME_STORE_KEY);
    if (!raw) return;
    sessionStorage.removeItem(RESUME_STORE_KEY);
    const data = JSON.parse(raw) as { path?: string; time?: number; playing?: boolean; ts?: number } | null;
    if (!data || data.path !== location.pathname || Date.now() - (data.ts || 0) > 20000 || !((data.time || 0) > 2)) return;

    let applied = false;
    const trySeek = () => {
      if (applied) return;
      const v = document.querySelector<HTMLMediaElement>('video, bwp-video');
      if (v && v.readyState >= 1) {
        applied = true;
        try {
          v.currentTime = data.time!;
          if (data.playing && v.paused) v.play().catch(() => {});
        } catch {
          /* media not seekable yet */
        }
      }
    };
    document.addEventListener('loadedmetadata', trySeek, true);
    document.addEventListener('canplay', trySeek, true);
    setTimeout(trySeek, 800);
    setTimeout(trySeek, 1800);
  } catch {
    /* corrupted resume entry */
  }
}

function restoreNativeContent(): void {
  if (!nativeState) return;
  const { right, content, host } = nativeState;
  nativeState = null;
  // 只有我们的宿主仍在右侧容器里时才还原，避免覆盖 B 站重新渲染后的内容
  if (right.isConnected && (!host || host.isConnected)) {
    while (right.firstChild) right.removeChild(right.firstChild);
    right.appendChild(content);
  }
}

function closePanel(): void {
  isTesting = false;
  if (abortCurrentTest) {
    abortCurrentTest();
    abortCurrentTest = null;
  }
  if (outsideClickHandler) {
    document.removeEventListener('mousedown', outsideClickHandler, true);
    outsideClickHandler = null;
  }
  restoreNativeContent();
  if (panelHost) {
    panelHost.remove();
    panelHost = null;
  }
}

function positionPopoverHost(hostEl: HTMLElement): void {
  const gear = document.querySelector('.bpx-player-ctrl-setting');
  const popW = Math.min(PANEL_WIDTH, window.innerWidth - 24);
  const popMaxH = Math.min(440, window.innerHeight - 90);
  if (gear) {
    const rect = gear.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      let left = rect.right - popW;
      left = Math.max(8, Math.min(window.innerWidth - popW - 8, left));
      const bottom = Math.max(12, window.innerHeight - rect.top + 8);
      hostEl.style.cssText = `position:fixed;left:${Math.round(left)}px;bottom:${Math.round(bottom)}px;width:${popW}px;max-height:${popMaxH}px;z-index:2147483647;`;
      return;
    }
  }
  const left = Math.max(12, Math.round((window.innerWidth - popW) / 2));
  const top = Math.max(24, Math.round((window.innerHeight - popMaxH) / 2));
  hostEl.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${popW}px;max-height:${popMaxH}px;z-index:2147483647;`;
}

interface PanelOptions {
  mode?: 'modal' | 'popover' | 'native';
  autoStartTest?: boolean;
}

function openPanel(opts: PanelOptions = {}, nativeMount?: HTMLElement): void {
  const mode: 'modal' | 'popover' | 'native' =
    opts.mode === 'popover' ? 'popover' : opts.mode === 'native' ? 'native' : 'modal';
  const autoStartTest = Boolean(opts.autoStartTest);
  if (panelHost) {
    const sameMode = panelMode === mode;
    closePanel();
    if (sameMode) return;
  }

  syncActualPlayerHosts();
  panelMode = mode;

  panelHost = document.createElement('div');
  panelHost.id = mode === 'native' ? 'mbtv-cdn-native-host' : 'bilisage-panel-host';
  if (mode === 'native') {
    if (!nativeMount) {
      panelHost = null;
      return;
    }
    panelHost.style.display = 'block';
    nativeMount.appendChild(panelHost);
  } else if (mode === 'popover') {
    positionPopoverHost(panelHost);
  } else {
    panelHost.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
  }
  const shadow = panelHost.attachShadow({ mode: 'open' });

  let selectedKey = getCurrentCdn();
  let userTouchedSelection = false;
  let showOverseas = CDN_MAP[getCurrentCdn()]?.group === 'overseas';
  let testStatus = '';

  shadow.innerHTML = `
    <style>${panelCss}</style>
    <div class="backdrop" id="backdrop" data-mode="${mode}">
        <div class="panel" role="dialog" aria-label="线路">
            <button class="close" id="btn-close" title="关闭">×</button>
            <div class="scroll">
                <div class="status">
                    <div class="status-title">线路</div>
                    <div class="status-desc" id="verdict-line"></div>
                    <div class="status-sub" id="fallback-line"></div>
                </div>
                <div id="diag-slot"></div>
                <div id="cdn-list"></div>
            </div>
            <div class="footer">
                <div class="foot-actions">
                    <button class="btn-subtle" id="btn-save-only" title="仅保存设置，下个视频生效">仅保存</button>
                    <button class="btn-apply" id="btn-apply">应用并刷新</button>
                </div>
            </div>
        </div>
    </div>
  `;

  const backdropEl = shadow.getElementById('backdrop')!;
  const verdictEl = shadow.getElementById('verdict-line')!;
  const fallbackEl = shadow.getElementById('fallback-line')!;
  const diagSlot = shadow.getElementById('diag-slot')!;
  const listEl = shadow.getElementById('cdn-list')!;
  const btnSaveOnly = shadow.getElementById('btn-save-only') as HTMLButtonElement;
  const btnApply = shadow.getElementById('btn-apply') as HTMLButtonElement;

  function renderHeaderAndDiag(): void {
    const health: HealthStatus = computeHealthStatus();
    verdictEl.textContent = health.headline;

    const fbList = getActiveFallbackList().map((i) => i.short);
    fallbackEl.textContent =
      getCurrentCdn() === 'baseUrl'
        ? '点击下方任意节点或测速即可重新启用加速'
        : `备用：${fbList.join(' → ')} → B 站原链`;

    // 构建条件诊断卡（平时零噪音，仅在真有异常或首次未测速时出现）
    let diagHtml = '';
    if (runtimeState.safeBypass) {
      diagHtml = `
        <div class="diag alert">
            <div class="diag-title">检测到错误</div>
            <div class="diag-desc">拦截器连续捕获异常，为避免视频黑屏，本页已暂停换源。</div>
            <div class="diag-actions">
                <button class="diag-btn primary" id="d-pause">长期暂停接管</button>
                <button class="diag-btn" id="d-copy">复制诊断</button>
            </div>
        </div>
      `;
    } else if (health.code === 'cold_miss') {
      diagHtml = `
        <div class="diag warn">
            <div class="diag-title">浏览器冷启动导致本页首屏未及接管</div>
            <div class="diag-desc">Chrome MV3 首次唤醒油猴稍晚于视频首屏读取，刷新本页即可立即切换到指定节点。</div>
            <div class="diag-actions">
                <button class="diag-btn primary" id="d-reload">刷新</button>
            </div>
        </div>
      `;
    } else if (health.code === 'fallback_pcdn') {
      diagHtml = `
        <div class="diag warn">
            <div class="diag-title">当前视频已自动回退 B 站原链防黑屏</div>
            <div class="diag-desc">所选节点暂缺该视频缓存，建议重新挑选节点，或改用「自动避开 PCDN」。</div>
            <div class="diag-actions">
                <button class="diag-btn" id="d-copy">复制诊断</button>
            </div>
        </div>
      `;
    } else if (health.code === 'interceptor_error') {
      diagHtml = `
        <div class="diag alert">
            <div class="diag-title">已暂停换源</div>
            <div class="diag-desc">拦截器捕获到异常（${runtimeState.lastErrorMsg}），为避免黑屏已暂停换源。</div>
            <div class="diag-actions">
                <button class="diag-btn primary" id="d-pause">长期暂停接管</button>
                <button class="diag-btn" id="d-copy">复制脱敏诊断</button>
            </div>
        </div>
      `;
    } else if (runtimeState.speedTestFailReason === 'proxy_timeout') {
      diagHtml = `
        <div class="diag warn">
            <div class="diag-title">多个国内节点连接超时</div>
            <div class="diag-desc">你可能身处海外或者正在使用代理，建议展开下方「海外节点」测速，或在代理规则中将 <code>*.bilivideo.com</code> 设为直连。</div>
        </div>
      `;
    } else if (runtimeState.speedTestFailReason === 'blocked_403') {
      diagHtml = `
        <div class="diag warn">
            <div class="diag-title">多个节点返回拒绝 (403)</div>
            <div class="diag-desc">可能是代理出口异常、系统时间偏差，或广告拦截规则误杀了 <code>bilivideo.com</code>。</div>
            <div class="diag-actions">
                <button class="diag-btn" id="d-copy">复制脱敏诊断</button>
            </div>
        </div>
      `;
    }

    diagSlot.innerHTML = diagHtml;
    const dPause = shadow.getElementById('d-pause');
    if (dPause) dPause.addEventListener('click', () => { selectedKey = 'baseUrl'; saveSettings(true); });
    const dReload = shadow.getElementById('d-reload');
    if (dReload) dReload.addEventListener('click', () => location.reload());
    const dCopy = shadow.getElementById('d-copy');
    if (dCopy) {
      dCopy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(buildDiagnosticReport());
          dCopy.textContent = '已复制 ✓';
          setTimeout(() => { dCopy.textContent = '复制诊断信息'; }, 1600);
        } catch {
          /* clipboard permission denied */
        }
      });
    }
  }

  function findBestSpeedInfo(groupFilter?: 'domestic' | 'overseas'): { bestKey: string | null; bestSpeed: number } {
    let bestKey: string | null = null;
    let bestSpeed = 0;
    for (const item of CDN_LIST) {
      if (groupFilter && item.group !== groupFilter) continue;
      const s = lastSpeedMap[item.key];
      if (s && s.ok && typeof s.speed === 'number' && s.speed > bestSpeed) {
        bestSpeed = s.speed;
        bestKey = item.key;
      }
    }
    return { bestKey, bestSpeed };
  }

  function updateFooterButtons(): void {
    const unchanged = selectedKey === getCurrentCdn() && !runtimeState.safeBypass;
    btnApply.disabled = unchanged;
    btnApply.textContent = unchanged ? '当前已生效' : '应用并刷新';
    btnSaveOnly.style.display = unchanged ? 'none' : 'inline-block';
  }

  function updateTestUi(): void {
    const btn = shadow.getElementById('btn-speedtest') as HTMLButtonElement | null;
    if (btn) {
      btn.textContent = isTesting ? '停止测速' : lastTestTs ? '重新测速' : '测速';
      btn.title = lastTestTs ? `上次于 ${formatRelativeTime(lastTestTs)} 测速` : '对国内节点并行测速';
    }
    const meta = shadow.getElementById('test-meta');
    if (meta) meta.textContent = isTesting || testStatus ? testStatus : '';
  }

  function renderList(): void {
    const { bestKey } = findBestSpeedInfo('domestic');

    const policyItems = CDN_LIST.filter((i) => i.group === 'policy');
    // 测速非进行中时，按实测速度从快到慢自动排序，最快的节点直接置顶
    const sortBySpeed = (arr: CdnInfo[]): CdnInfo[] => {
      if (isTesting) return arr;
      return arr.slice().sort((a, b) => {
        const sa = lastSpeedMap[a.key]?.ok ? lastSpeedMap[a.key].speed! : -1;
        const sb = lastSpeedMap[b.key]?.ok ? lastSpeedMap[b.key].speed! : -1;
        return sb - sa;
      });
    };
    const domesticItems = sortBySpeed(CDN_LIST.filter((i) => i.group === 'domestic'));
    const overseasItems = sortBySpeed(CDN_LIST.filter((i) => i.group === 'overseas'));

    const renderOpt = (item: CdnInfo, compact: boolean): string => {
      const info = lastSpeedMap[item.key];
      const isBest = bestKey === item.key;
      let meta = '—';
      if (item.group === 'policy') meta = item.key === 'backupUrl' ? '推荐' : '原生';
      else if (info?.testing) meta = '测速中…';
      else if (info && !info.ok) meta = info.text;
      else if (info?.ok) meta = `${info.speed!.toFixed(1)} MB/s${isBest ? ' · 最快' : ''}`;

      const name =
        item.group === 'policy'
          ? item.key === 'backupUrl'
            ? '自动避开 PCDN'
            : '暂停接管'
          : item.label.replace('云 · ', ' ').replace(' · ', ' ');
      const cls = [
        'opt',
        compact ? 'compact' : '',
        selectedKey === item.key ? 'selected' : '',
        info && !info.ok && !info.testing ? 'error' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `<button type="button" class="${cls}" data-key="${item.key}" title="${item.desc}">
        <span class="opt-name">${name}</span>
        <span class="opt-meta">${meta}</span>
      </button>`;
    };

    listEl.innerHTML = `
        <div class="sec">
            <div class="sec-title"><span>基础策略</span></div>
            <div class="group">${policyItems.map((i) => renderOpt(i, true)).join('')}</div>
        </div>
        <div class="sec">
            <div class="sec-title">
                <span>国内节点</span>
                <div class="sec-actions">
                    <span class="sec-note" id="test-meta"></span>
                    <button class="link-btn" id="btn-speedtest">测速</button>
                </div>
            </div>
            <div class="group">${domesticItems.map((i) => renderOpt(i, false)).join('')}</div>
        </div>
        <div class="sec">
            <div class="sec-title">
                <span>海外节点</span>
                <div class="sec-actions">
                    ${showOverseas ? '<button class="link-btn" id="btn-test-overseas">测速</button>' : ''}
                    <button class="link-btn" id="btn-toggle-overseas">${showOverseas ? '收起' : '展开'}</button>
                </div>
            </div>
            ${showOverseas ? `<div class="group">${overseasItems.map((i) => renderOpt(i, false)).join('')}</div>` : ''}
        </div>
    `;

    listEl.querySelectorAll<HTMLElement>('.opt').forEach((opt) => {
      opt.addEventListener('click', () => {
        const key = opt.dataset.key;
        if (!key) return;
        selectedKey = key;
        userTouchedSelection = true;
        renderList();
        updateFooterButtons();
      });
    });

    shadow.getElementById('btn-speedtest')?.addEventListener('click', () => void runSpeedTest('domestic'));
    shadow.getElementById('btn-test-overseas')?.addEventListener('click', () => void runSpeedTest('overseas'));
    shadow.getElementById('btn-toggle-overseas')?.addEventListener('click', () => {
      showOverseas = !showOverseas;
      renderList();
    });

    updateTestUi();
    updateFooterButtons();
  }

  async function runSpeedTest(scope: 'domestic' | 'overseas' = 'domestic'): Promise<void> {
    if (isTesting) {
      isTesting = false;
      abortCurrentTest?.();
      testStatus = '已中止测速';
      updateTestUi();
      return;
    }

    isTesting = true;
    runtimeState.speedTestFailReason = '';
    testStatus = '正在准备样本流...';
    updateTestUi();

    let sampleUrls = runtimeState.latestSampleUrls;
    if (!sampleUrls || sampleUrls.length === 0) {
      try {
        sampleUrls = await fetchFallbackSampleUrls();
      } catch (err) {
        isTesting = false;
        testStatus = err instanceof Error ? err.message : '样本获取失败';
        updateTestUi();
        return;
      }
    }

    const targets =
      scope === 'overseas'
        ? CDN_LIST.filter((i) => i.group === 'overseas')
        : CDN_LIST.filter((i) => i.key === 'backupUrl' || i.group === 'domestic');

    let consecutive403 = 0;
    let consecutiveTimeout = 0;

    for (let idx = 0; idx < targets.length; idx++) {
      if (!isTesting) break;
      const item = targets[idx];
      testStatus = `测速中 ${idx + 1}/${targets.length} · ${item.short}`;
      lastSpeedMap[item.key] = { testing: true, text: '测速中...' };
      renderList();

      const testUrl = getCdnUrl(sampleUrls, item.key);
      if (!testUrl) {
        lastSpeedMap[item.key] = { ok: false, text: '无可用链' };
        renderList();
        continue;
      }

      const res = await measureSingleUrl(testUrl, (fn) => {
        abortCurrentTest = fn;
      });
      abortCurrentTest = null;

      if (!isTesting && res.aborted) break;
      lastSpeedMap[item.key] = res;
      gmSet(STORE_KEYS.lastSpeeds, lastSpeedMap);

      if (scope === 'domestic' && item.group === 'domestic') {
        if (res.ok) {
          consecutive403 = 0;
          consecutiveTimeout = 0;
        } else if (res.errType === '403') {
          consecutive403 += 1;
        } else if (res.errType === 'timeout' || res.errType === 'network') {
          consecutiveTimeout += 1;
        }
      }
      renderList();
    }

    const doneAll = isTesting;
    isTesting = false;

    if (doneAll && scope === 'domestic') {
      const ts = Date.now();
      setLastTestTs(ts);
      gmSet(STORE_KEYS.lastTestTs, ts);
      const fallbacks = computeDynamicFallbacks(lastSpeedMap);
      setDynamicFallbacks(fallbacks);
      gmSet(STORE_KEYS.topFallbacks, fallbacks);

      if (consecutiveTimeout >= 3) runtimeState.speedTestFailReason = 'proxy_timeout';
      else if (consecutive403 >= 3) runtimeState.speedTestFailReason = 'blocked_403';

      const { bestKey } = findBestSpeedInfo('domestic');
      if (bestKey && !userTouchedSelection) selectedKey = bestKey;
      testStatus = '';
    } else {
      testStatus = doneAll ? '海外测速完成' : '已中止测速';
    }

    renderHeaderAndDiag();
    renderList();
  }

  function saveSettings(reload: boolean): void {
    setCurrentCdn(selectedKey);
    runtimeState.safeBypass = false;
    runtimeState.interceptorErrors = 0;
    gmSet(STORE_KEYS.cdn, selectedKey);
    scheduleBadgeRefresh();
    if (reload) {
      saveResumeProgress();
      closePanel();
      location.reload();
    } else {
      renderHeaderAndDiag();
      fallbackEl.textContent = `已保存：${CDN_MAP[selectedKey].label}，下次播放视频时生效`;
      updateFooterButtons();
    }
  }

  shadow.getElementById('btn-close')!.addEventListener('click', closePanel);
  backdropEl.addEventListener('click', (e) => {
    if (mode === 'modal' && e.target === backdropEl) closePanel();
  });
  btnSaveOnly.addEventListener('click', () => saveSettings(false));
  btnApply.addEventListener('click', () => saveSettings(true));

  renderHeaderAndDiag();
  renderList();
  if (mode !== 'native') {
    (document.fullscreenElement || document.body || document.documentElement).appendChild(panelHost);
  }
  if (autoStartTest) void runSpeedTest('domestic');

  if (mode === 'popover') {
    outsideClickHandler = (e: MouseEvent) => {
      if (!panelHost) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const setItem = document.getElementById(SETTING_ITEM_ID);
      if (path.includes(panelHost) || (setItem && path.includes(setItem))) return;
      closePanel();
    };
    setTimeout(() => {
      if (panelHost && panelMode === 'popover' && outsideClickHandler) {
        document.addEventListener('mousedown', outsideClickHandler, true);
      }
    }, 0);
  }
}

function nativeClipTop(start: Element): number {
  let el: Element | null = start.parentElement;
  while (el) {
    const cs = getComputedStyle(el);
    if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') {
      const r = el.getBoundingClientRect();
      if (r.height > 0) return r.top;
    }
    el = el.parentElement;
  }
  return 0;
}

function applyNativePanelMaxHeight(): void {
  if (!nativeState?.host) return;
  const menu = nativeState.right.closest('.bpx-player-ctrl-setting-menu');
  if (!menu) return;
  const menuRect = menu.getBoundingClientRect();
  if (menuRect.bottom <= 0) return;
  const clipTop = nativeClipTop(menu);
  const available = menuRect.bottom - clipTop;
  if (available < 120) return;
  const max = Math.max(160, Math.floor(available - 40));
  nativeState.host.style.setProperty('--mbtv-native-max-height', `${max}px`);
}

function openNativeCdnPanel(): boolean {
  const right = document.querySelector<HTMLElement>('.bpx-player-ctrl-setting-menu-right');
  const more = document.querySelector<HTMLElement>('.bpx-player-ctrl-setting-more');
  if (!right || !more || !right.isConnected) return false;
  const menu = right.closest('.bpx-player-ctrl-setting-menu');
  const menuRect = menu?.getBoundingClientRect();
  if (!menu || !menuRect || menuRect.width === 0 || menuRect.height === 0) return false;
  if (panelMode === 'native' && panelHost) {
    // 菜单被关掉又重开时，重新滑回我们的 CDN 页
    ignoreMoreClick = true;
    more.click();
    ignoreMoreClick = false;
    return true;
  }
  if (panelHost) closePanel();
  restoreNativeContent();

  const content = document.createDocumentFragment();
  while (right.firstChild) content.appendChild(right.firstChild);
  nativeState = { right, content, host: null };
  try {
    openPanel({ mode: 'native' }, right);
  } catch {
    closePanel();
    return false;
  }
  if (!panelHost || !nativeState) {
    closePanel();
    return false;
  }
  nativeState.host = panelHost;
  applyNativePanelMaxHeight();
  // 让原生面板自己滑到右侧页并按我们的内容量高度；这次点击不能触发还原逻辑
  ignoreMoreClick = true;
  more.click();
  ignoreMoreClick = false;
  setTimeout(applyNativePanelMaxHeight, 0);
  setTimeout(applyNativePanelMaxHeight, 300);
  return true;
}

export function bootstrapCdnUi(): void {
  restoreResumeProgressIfAny();
  ensureControlBadge();
  syncActualPlayerHosts();

  GM_registerMenuCommand('切换播放器 CDN', () => {
    openPanel({ mode: 'modal' });
  });

  window.addEventListener('keydown', (e) => {
    // 原生播放器面板不走 Esc，保持和 B 站一致，点外面关闭
    if (e.key === 'Escape' && panelHost && panelMode !== 'native') closePanel();
  });

  // 点原生「更多播放设置」时先还原原生内容，再让 B 站打开它
  document.addEventListener(
    'click',
    (e) => {
      if (!nativeState || ignoreMoreClick) return;
      if (e.target instanceof Element && e.target.closest('.bpx-player-ctrl-setting-more')) closePanel();
    },
    true,
  );

  // 点面板外部或齿轮时还原右侧内容，后续关闭交给 B 站自己的逻辑
  document.addEventListener(
    'mousedown',
    (e) => {
      if (!nativeState || !(e.target instanceof Node)) return;
      const menu = nativeState.right.closest('.bpx-player-ctrl-setting-menu');
      if (menu && menu.contains(e.target)) return;
      closePanel();
    },
    true,
  );

  // 进出全屏或缩放窗口时自动迁移面板挂载点
  document.addEventListener('fullscreenchange', () => {
    scheduleBadgeRefresh();
    if (panelMode === 'native') {
      closePanel();
      return;
    }
    const target = document.fullscreenElement || document.body || document.documentElement;
    if (panelHost && panelHost.parentElement !== target) target.appendChild(panelHost);
    if (panelHost && panelMode === 'popover') {
      setTimeout(() => {
        if (panelHost && panelMode === 'popover') positionPopoverHost(panelHost);
      }, 80);
    }
  });
  window.addEventListener('resize', () => {
    if (panelHost && panelMode === 'popover') positionPopoverHost(panelHost);
    if (nativeState) applyNativePanelMaxHeight();
  });

  // 轻量保活：设置菜单重建或切集时补插入口 + 同步实际播放节点
  const mo = new MutationObserver(() => {
    if (!document.getElementById(SETTING_ITEM_ID) && document.querySelector('.bpx-player-ctrl-setting-menu-left')) {
      scheduleBadgeRefresh();
    }
  });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });

  setInterval(() => {
    ensureControlBadge();
    syncActualPlayerHosts();
    if (nativeState) {
      const menu = nativeState.right.closest('.bpx-player-ctrl-setting-menu');
      const rect = menu?.getBoundingClientRect();
      if (!nativeState.right.isConnected || !menu?.isConnected || !rect || rect.width === 0 || rect.height === 0) {
        closePanel();
      } else {
        applyNativePanelMaxHeight();
      }
    }
  }, 2500);
}

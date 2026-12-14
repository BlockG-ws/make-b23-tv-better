import { GM_addStyle, GM_notification } from '$';
import { uw } from './cdn';

function debugLog(...args: unknown[]): void {
  if (uw.__MBGA_DEBUG__) console.log(...args);
}

// 没用的 URL 参数
const uselessUrlParams: (string | RegExp)[] = [
  'buvid',
  'is_story_h5',
  'launch_id',
  'live_from',
  'mid',
  'session_id',
  'timestamp',
  'up_id',
  'vd_source',
  /^share/,
  /^spm/,
];

function removeTracking(url: string | URL | null | undefined): string | URL | null | undefined {
  if (!url) return url;
  try {
    const urlObj = new URL(url, location.href);
    if (!urlObj.search) return url;
    const searchParams = urlObj.searchParams;
    const keys = Array.from(searchParams.keys());
    for (const key of keys) {
      uselessUrlParams.forEach((item) => {
        if (typeof item === 'string') {
          if (item === key) searchParams.delete(key);
        } else if (item.test(key)) {
          searchParams.delete(key);
        }
      });
    }
    urlObj.search = searchParams.toString();
    return urlObj.toString();
  } catch (e) {
    console.error(e);
    return url;
  }
}

function blockWebRTC(): void {
  // Block WebRTC；播放页不需要它
  try {
    class FakeRTCPeerConnection {
      addEventListener(): void {}
      createDataChannel(): void {}
    }
    class FakeRTCDataChannel {}
    for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection']) {
      Object.defineProperty(uw, name, { value: FakeRTCPeerConnection, enumerable: false, writable: false });
    }
    for (const name of ['RTCDataChannel', 'webkitRTCDataChannel']) {
      Object.defineProperty(uw, name, { value: FakeRTCDataChannel, enumerable: false, writable: false });
    }
  } catch {
    /* 某些环境不允许重定义 */
  }
}

function patchHistory(): void {
  // 去除地址栏多余参数
  uw.history.replaceState(null, '', removeTracking(location.href) ?? location.href);

  const pushState = uw.history.pushState;
  uw.history.pushState = function (this: History, state: unknown, unused: string, url?: string | URL | null): void {
    return pushState.call(this, state, unused, removeTracking(url));
  };

  const replaceState = uw.history.replaceState;
  uw.history.replaceState = function (this: History, state: unknown, unused: string, url?: string | URL | null): void {
    return replaceState.call(this, state, unused, removeTracking(url));
  };
}

function blockTracking(): void {
  // 去掉 B 站的傻逼上报
  const oldFetch = uw.fetch;
  uw.fetch = function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
    const req = args[0];
    const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
    if (/(?:cm|data)\.bilibili\.com/.test(url)) return new Promise<Response>(() => {});
    return oldFetch.apply(this, args);
  };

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
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    ...rest: [async?: boolean, username?: string | null, password?: string | null]
  ): void {
    if (typeof url === 'string' && /(?:cm|data)\.bilibili\.com/.test(url)) {
      this.send = () => {};
    }
    return nativeOpen.call(this, method, url, ...rest);
  };

  uw.navigator.sendBeacon = () => true;

  const reporterInstance = new Proxy(function () {}, {
    get(_target, prop) {
      debugLog(`MReporterInstance.${String(prop)} called`);
      return () => {};
    },
  });
  uw.MReporterInstance = reporterInstance;

  uw.MReporter = new Proxy(function () {}, {
    construct() {
      return reporterInstance;
    },
    get(_target, prop) {
      debugLog(`MReporter.${String(prop)} called`);
      return () => {};
    },
  });

  const sentryHub = class {
    bindClient(): void {}
  };
  const fakeSentry = {
    SDK_NAME: 'sentry.javascript.browser',
    SDK_VERSION: '0.0.0',
    BrowserClient: class {},
    Hub: sentryHub,
    Integrations: { Vue: class {}, GlobalHandlers: class {}, InboundFilters: class {} },
    init(): void {},
    configureScope(): void {},
    getCurrentHub: () => new sentryHub(),
    setContext(): void {},
    setExtra(): void {},
    setExtras(): void {},
    setTag(): void {},
    setTags(): void {},
    setUser(): void {},
    wrap(): void {},
  };
  const currentSentry = uw.Sentry as { SDK_VERSION?: string } | undefined;
  if (!currentSentry || currentSentry.SDK_VERSION !== fakeSentry.SDK_VERSION) {
    if (currentSentry) delete uw.Sentry;
    Object.defineProperty(uw, 'Sentry', { value: fakeSentry, enumerable: false, writable: false });
  }

  const reporterPbInstance = new Proxy(function () {}, {
    get(_target, prop) {
      debugLog(`ReporterPbInstance.${String(prop)} called`);
      return () => {};
    },
  });
  uw.ReporterPbInstance = reporterPbInstance;
  uw.ReporterPb = new Proxy(function () {}, {
    construct() {
      return reporterPbInstance;
    },
  });

  Object.defineProperty(uw, '__biliUserFp__', {
    get() {
      return { init(): void {}, queryUserLog: () => [] };
    },
    set() {},
  });
  Object.defineProperty(uw, '__USER_FP_CONFIG__', { get: () => undefined, set() {} });
  Object.defineProperty(uw, '__MIRROR_CONFIG__', { get: () => undefined, set() {} });
}

export function installEarlyFeatures(): void {
  // 去掉全站黑白效果
  GM_addStyle('html, body { -webkit-filter: none !important; filter: none !important; }');

  // 屏蔽屏蔽提示
  GM_addStyle('.adblock-tips, .feed-card:has(.bili-video-card>div:empty) { display: none !important; }');

  blockWebRTC();
  patchHistory();
  blockTracking();
}

function installLivePageTweaks(): void {
  uw.disableMcdn = true;
  uw.disableSmtcdns = true;
  uw.forceHighestQuality = localStorage.getItem('forceHighestQuality') === 'true';

  let recentErrors = 0;
  const oldFetch = uw.fetch;
  uw.fetch = function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
    try {
      const input = args[0];
      const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const canRewrite = typeof input === 'string' || input instanceof URL;
      const mcdnRegexp = /[xy0-9]+\.mcdn\.bilivideo\.cn:\d+/;
      const smtcdnsRegexp = /[\w.]+\.smtcdns\.net\/([\w-]+\.bilivideo\.com\/)/;
      const qualityRegexp = /(live-bvc\/\d+\/live_\d+_\d+)_\w+/;
      if (mcdnRegexp.test(target) && uw.disableMcdn) {
        return Promise.reject();
      }
      let rewritten = target;
      if (smtcdnsRegexp.test(rewritten) && uw.disableSmtcdns) {
        rewritten = rewritten.replace(smtcdnsRegexp, '$1');
      }
      if (qualityRegexp.test(rewritten) && uw.forceHighestQuality) {
        rewritten = rewritten.replace(qualityRegexp, '$1').replace(/(\d+)_(mini|pro)hevc/g, '$1');
      }
      if (rewritten !== target && canRewrite) args[0] = rewritten;
      const promise = oldFetch.apply(this, args);
      promise.then((response) => {
        if (!target.match(/\.(m3u8|m4s)/) || ![403, 404].includes(response.status)) return;
        recentErrors += 1;
        if (recentErrors >= 5 && uw.forceHighestQuality) {
          recentErrors = 0;
          uw.forceHighestQuality = false;
          GM_notification({ title: '最高清晰度可能不可用', text: '已为您自动切换至播放器上选择的清晰度.', timeout: 3000, silent: true });
        }
      });
      return promise;
    } catch {
      /* fall through to the original request */
    }
    return oldFetch.apply(this, args);
  };

  // 直播播放器层级修正
  GM_addStyle(
    'div[data-cy=EvaRenderer_LayerWrapper]:has(.player) { z-index: 999999; } .fixedPageBackground_root { z-index: 999999 !important; }',
  );

  // 干掉些直播间没用的东西
  GM_addStyle('#welcome-area-bottom-vm, .web-player-icon-roomStatus { display: none !important; }');
}

export function installDomFeatures(): void {
  // 移除鸿蒙字体，系统自带它不香吗？
  document.querySelectorAll('link[href*="/jinkela/long/font/"]').forEach((x) => x.remove());
  GM_addStyle('html, body { font-family: initial !important; }');

  // 首页优化
  if (location.host === 'www.bilibili.com') {
    GM_addStyle(
      '.feed2 .feed-card:has(a[href*="cm.bilibili.com"]), .feed2 .feed-card:has(.bili-video-card:empty) { display: none } .feed2 .container > * { margin-top: 0 !important }',
    );
  }

  // 动态页面优化
  if (location.host === 't.bilibili.com') {
    GM_addStyle(
      'html[wide] #app { display: flex; } html[wide] .bili-dyn-home--member { box-sizing: border-box;padding: 0 10px;width: 100%;flex: 1; } html[wide] .bili-dyn-content { width: initial; } html[wide] main { margin: 0 8px;flex: 1;overflow: hidden;width: initial; } #wide-mode-switch { margin-left: 0;margin-right: 20px; } .bili-dyn-list__item:has(.bili-dyn-card-goods), .bili-dyn-list__item:has(.bili-rich-text-module.goods) { display: none !important }',
    );
    if (!localStorage.getItem('WIDE_OPT_OUT')) {
      document.documentElement.setAttribute('wide', 'wide');
    }
    window.addEventListener('load', () => {
      const tabContainer = document.querySelector('.bili-dyn-list-tabs__list');
      if (!tabContainer) return;
      const placeHolder = document.createElement('div');
      placeHolder.style.flex = '1';
      const switchButton = document.createElement('a');
      switchButton.id = 'wide-mode-switch';
      switchButton.className = 'bili-dyn-list-tabs__item';
      switchButton.textContent = '宽屏模式';
      switchButton.addEventListener('click', (e) => {
        e.preventDefault();
        if (localStorage.getItem('WIDE_OPT_OUT')) {
          localStorage.removeItem('WIDE_OPT_OUT');
          document.documentElement.setAttribute('wide', 'wide');
        } else {
          localStorage.setItem('WIDE_OPT_OUT', '1');
          document.documentElement.removeAttribute('wide');
        }
      });
      tabContainer.appendChild(placeHolder);
      tabContainer.appendChild(switchButton);
    });
  }

  // 去广告
  GM_addStyle('.ad-report, a[href*="cm.bilibili.com"] { display: none !important; }');

  const state = uw.__INITIAL_STATE__ as
    | { adData?: Record<string, unknown>; elecFullInfo?: { list: unknown[] } }
    | undefined;

  if (state?.adData) {
    for (const key in state.adData) {
      const group = state.adData[key];
      if (!Array.isArray(group)) continue;
      for (const entry of group) {
        if (!entry || typeof entry !== 'object') continue;
        const item = entry as { name?: string; pic?: string; url?: string };
        item.name = 'B 站未来有可能会倒闭，但绝不会变质';
        item.pic = 'https://static.hdslb.com/images/transparent.gif';
        item.url = 'https://space.bilibili.com/208259';
      }
    }
  }

  // 去充电列表（叔叔的跳过按钮越做越小了）
  if (state?.elecFullInfo) {
    state.elecFullInfo.list = [];
  }

  // 修复文章区复制
  if (location.href.startsWith('https://www.bilibili.com/read/cv')) {
    const original = uw.original as { reprint?: string } | undefined;
    if (original) original.reprint = '1';
    const holder = document.querySelector('.article-holder');
    holder?.classList.remove('unable-reprint');
    holder?.addEventListener('copy', (e) => e.stopImmediatePropagation(), true);
  }

  if (location.href.startsWith('https://live.bilibili.com/')) {
    installLivePageTweaks();
  }

  // 视频裁切
  if (location.href.startsWith('https://www.bilibili.com/video/')) {
    installVideoCrop();
  }
}

function installVideoCrop(): void {
  GM_addStyle(
    'body[video-fit] #bilibili-player video { object-fit: cover; } .bpx-player-ctrl-setting-fit-mode { display: flex;width: 100%;height: 32px;line-height: 32px; } .bpx-player-ctrl-setting-box .bui-panel-wrap, .bpx-player-ctrl-setting-box .bui-panel-item { min-height: 172px !important; }',
  );

  function toggleMode(enabled: boolean): void {
    if (enabled) {
      document.body.setAttribute('video-fit', '');
    } else {
      document.body.removeAttribute('video-fit');
    }
  }

  function injectButton(): boolean {
    const parent = document.querySelector('.bpx-player-ctrl-setting-menu-left');
    if (!parent) return false;
    const more = document.querySelector('.bpx-player-ctrl-setting-more');
    const item = document.createElement('div');
    item.className = 'bpx-player-ctrl-setting-fit-mode bui bui-switch';
    item.innerHTML =
      '<input class="bui-switch-input" type="checkbox"><label class="bui-switch-label"><span class="bui-switch-name">裁切模式</span><span class="bui-switch-body"><span class="bui-switch-dot"><span></span></span></span></label>';
    parent.insertBefore(item, more);
    item.querySelector('input')?.addEventListener('change', (e) => {
      toggleMode((e.target as HTMLInputElement).checked);
    });
    const panelItem = document.querySelector<HTMLElement>('.bpx-player-ctrl-setting-box .bui-panel-item');
    if (panelItem) panelItem.style.height = '';
    return true;
  }

  const timer = setInterval(() => {
    if (injectButton()) clearInterval(timer);
  }, 200);
}

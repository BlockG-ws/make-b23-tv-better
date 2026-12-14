import { installCdnHooks } from './cdn';
import { installEarlyFeatures, installDomFeatures } from './features';
import { bootstrapCdnUi } from './cdn-panel';

// document-start：先接管网络与 __playinfo__，再装 MBGA 的早期补丁
installCdnHooks();
installEarlyFeatures();

function onBodyReady(): void {
  installDomFeatures();
  bootstrapCdnUi();
}

// 对齐原脚本的 document-body 时机：body 一出现就执行需要 DOM/__INITIAL_STATE__ 的部分
if (document.body) {
  onBodyReady();
} else {
  const root = document.documentElement;
  if (root) {
    const observer = new MutationObserver(() => {
      if (!document.body) return;
      observer.disconnect();
      onBodyReady();
    });
    observer.observe(root, { childList: true });
  } else {
    document.addEventListener('DOMContentLoaded', onBodyReady, { once: true });
  }
}

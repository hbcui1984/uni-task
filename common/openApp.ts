/*
	创建在h5端全局悬浮引导用户下载app的功能，
	如不需要本功能直接移除配置文件uni-starter.config.ts下的h5/openApp即可
*/

import config from '../uni-starter.config';

// 仅H5端添加"打开APP"
export default function(): void {
	// #ifdef H5
	const { openUrl, logo, appname } = config.h5.openApp ?? {};
	if (!openUrl) return;

	const openLogo = logo ?
		`<img src="${logo}" style="width: 2rem;height: 2rem;border-radius: 3px;">` : '';
	const openApp = document.createElement("div");
	openApp.id = 'openApp';
	openApp.style.cssText =
		'position: fixed;background:#FFFFFF;box-shadow: #eeeeee 1px 1px 9px; ;top: 0;left: 0;right: 0;z-index: 999;width: 100%;height: 45px;display: flex;flex-direction: row;justify-content: space-between;align-items: center;box-sizing: border-box;padding: 0 0.5rem;'
	openApp.innerHTML = `
		<div style="display: flex;flex-direction: row;justify-content: flex-start;align-items: center;">
			${openLogo}
			<div style="padding-left: 0.3rem;font-size: 12px;">${appname || ''}</div>
		</div>
		<div class="openBtn" style="padding: 5px;font-size:12px;border-radius: 2px;border: 1px solid #007AFF;color: #007AFF;">下载app</div>
	`;
	document.body.insertBefore(openApp, document.body.firstChild);
	document.body.style.cssText = 'height:calc(100% - 45px); margin-top:45px;';
	openApp.addEventListener('click', e => {
		const target = e.target || e.srcElement;
		if (target instanceof Element && target.classList.contains('openBtn')) {
			window.location.href = openUrl;
		}
	})
	// #endif
}

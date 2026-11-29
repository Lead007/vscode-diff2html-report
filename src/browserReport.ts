import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as http from 'http';
import * as path from 'path';
import * as vscode from 'vscode';

interface BrowserReport {
	pageFileName: string;
	contextName: string;
	context: unknown;
	expiryTimer: NodeJS.Timeout;
}

const REPORT_LIFETIME_MS = 1 * 60 * 60 * 1000;
const ASSET_CONTENT_TYPES: Record<string, string> = {
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
	'.ttf': 'font/ttf',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.webp': 'image/webp',
};

/**
 * @brief 通过本机回环 HTTP 服务向外部浏览器提供编译后的 Vue 报告。
 * @details 报告数据仅保存在内存中，每个访问令牌一小时后失效。
 */
export class BrowserReportServer implements vscode.Disposable {
	private readonly webviewRoot: string;
	private readonly reports = new Map<string, BrowserReport>();
	private server?: http.Server;
	private startPromise?: Promise<number>;
	private disposed = false;

	/**
	 * @brief 初始化浏览器报告服务所需的静态资源目录。
	 * @param extensionUri 当前扩展的 URI。
	 */
	constructor(extensionUri: vscode.Uri) {
		this.webviewRoot = path.join(extensionUri.fsPath, 'webview', 'vue-dist');
	}

	/**
	 * @brief 注册一份临时报告，并在默认浏览器中打开。
	 * @param pageFileName Vue 构建输出的 HTML 入口文件名。
	 * @param title 浏览器标签页显示的标题。
	 * @param context 注入 Vue 页面的报告数据。
	 * @param contextName Vue 页面读取数据时使用的 window 属性名。
	 * @throws 服务启动失败或 VS Code 无法打开浏览器时抛出异常。
	 */
	async openReport(
		pageFileName: string,
		title: string,
		context: unknown,
		contextName: string,
	): Promise<void> {
		if (this.disposed) {
			throw new Error('The browser report server has been disposed.');
		}

		const port = await this.getPort();
		const token = randomBytes(32).toString('hex');
		const expiryTimer = setTimeout(() => this.reports.delete(token), REPORT_LIFETIME_MS);
		expiryTimer.unref();
		this.reports.set(token, { pageFileName, contextName, context, expiryTimer });

		// 随机令牌作为短期访问凭证，避免在 URL 中暴露报告内容。
		const reportUrl = vscode.Uri.parse(
			`http://127.0.0.1:${port}/report/${token}/${encodeURIComponent(pageFileName)}?title=${encodeURIComponent(title)}`,
		);
		try {
			const opened = await vscode.env.openExternal(reportUrl);
			if (!opened) {
				throw new Error('VS Code could not open the report in a browser.');
			}
		} catch (error) {
			this.removeReport(token);
			throw error;
		}
	}

	/**
	 * @brief 关闭 HTTP 服务并释放所有尚未过期的报告数据。
	 */
	dispose(): void {
		this.disposed = true;
		for (const report of this.reports.values()) {
			clearTimeout(report.expiryTimer);
		}
		this.reports.clear();
		this.server?.close();
	}

	/**
	 * @brief 获取共享 HTTP 服务端口；并发启动时复用同一个启动任务。
	 * @return 操作系统分配的本机端口号。
	 */
	private async getPort(): Promise<number> {
		if (!this.startPromise) {
			this.startPromise = this.startServer();
		}

		try {
			return await this.startPromise;
		} catch (error) {
			this.startPromise = undefined;
			throw error;
		}
	}

	/**
	 * @brief 在随机端口启动仅监听回环地址的 HTTP 服务。
	 * @return 服务实际监听的端口号。
	 */
	private async startServer(): Promise<number> {
		const server = http.createServer((request, response) => {
			void this.handleRequest(request, response).catch(error => {
				console.error('Failed to serve a browser report.', error);
				if (!response.headersSent) {
					this.sendText(response, 500, 'Unable to load this report.');
				} else {
					response.destroy();
				}
			});
		});

		await new Promise<void>((resolve, reject) => {
			server.once('error', reject);
			// 只允许本机访问，不把报告服务暴露到局域网。
			server.listen(0, '127.0.0.1', () => {
				server.removeListener('error', reject);
				resolve();
			});
		});

		const address = server.address();
		if (!address || typeof address === 'string') {
			server.close();
			throw new Error('The browser report server did not receive a valid local address.');
		}

		this.server = server;
		return address.port;
	}

	/**
	 * @brief 根据 URL 路由报告页面和 Vue 构建资源。
	 * @param request 收到的 HTTP 请求。
	 * @param response 用于返回页面或资源的 HTTP 响应。
	 */
	private async handleRequest(request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
		if (request.method !== 'GET') {
			response.setHeader('Allow', 'GET');
			this.sendText(response, 405, 'Method not allowed.');
			return;
		}

		const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
		const segments = requestUrl.pathname.split('/').filter(Boolean);
		if (segments.length < 3 || segments[0] !== 'report') {
			this.sendText(response, 404, 'Not found.');
			return;
		}

		const token = segments[1];
		const report = this.reports.get(token);
		if (!report) {
			this.sendText(response, 410, 'This temporary report has expired. Generate it again in VS Code.');
			return;
		}

		if (segments.length === 3 && segments[2] === report.pageFileName) {
			await this.serveReportPage(requestUrl, response, report);
			return;
		}

		if (segments.length === 4 && segments[2] === 'assets' && /^[A-Za-z0-9._-]+$/.test(segments[3])) {
			await this.serveAsset(response, segments[3]);
			return;
		}

		this.sendText(response, 404, 'Not found.');
	}

	/**
	 * @brief 注入报告数据并返回带有内容安全策略的 HTML 页面。
	 * @param requestUrl 请求 URL，用于读取页面标题。
	 * @param response 用于返回 HTML 的 HTTP 响应。
	 * @param report 与访问令牌对应的报告数据。
	 */
	private async serveReportPage(
		requestUrl: URL,
		response: http.ServerResponse,
		report: BrowserReport,
	): Promise<void> {
		const pagePath = path.join(this.webviewRoot, report.pageFileName);
		const pageBytes = await fs.readFile(pagePath);
		const nonce = randomBytes(16).toString('base64');
		const title = escapeHtml(requestUrl.searchParams.get('title') ?? '');
		// 转义脚本结束符及特殊行分隔符，避免内嵌 JSON 破坏 script 标签。
		const context = JSON.stringify(report.context)
			.replace(/</g, '\\u003c')
			.replace(/\u2028/g, '\\u2028')
			.replace(/\u2029/g, '\\u2029');
		let html = pageBytes.toString('utf8');

		if (!html.includes('</head>')) {
			throw new Error(`The browser report page '${report.pageFileName}' has no closing head tag.`);
		}

		// CSP nonce 只授权本次注入的数据脚本，其余脚本和样式来自本机静态资源。
		html = html.replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`);
		html = html.replace(
			'</head>',
			`<script nonce="${nonce}">window.${report.contextName} = ${context};</script></head>`,
		);

		response.writeHead(200, {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'no-store',
			'Content-Security-Policy': `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`,
			'Referrer-Policy': 'no-referrer',
			'X-Content-Type-Options': 'nosniff',
			'X-Frame-Options': 'DENY',
		});
		response.end(html);
	}

	/**
	 * @brief 从 Vue 构建目录中读取并返回单个静态资源。
	 * @param response 用于返回资源的 HTTP 响应。
	 * @param fileName 浏览器请求的资源文件名。
	 */
	private async serveAsset(response: http.ServerResponse, fileName: string): Promise<void> {
		const assetsRoot = path.resolve(this.webviewRoot, 'assets');
		const assetPath = path.resolve(assetsRoot, fileName);
		if (!assetPath.startsWith(`${assetsRoot}${path.sep}`)) {
			this.sendText(response, 404, 'Not found.');
			return;
		}

		let contents: Buffer;
		try {
			contents = await fs.readFile(assetPath);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
				this.sendText(response, 404, 'Not found.');
				return;
			}
			throw error;
		}

		response.writeHead(200, {
			'Content-Type': ASSET_CONTENT_TYPES[path.extname(fileName)] ?? 'application/octet-stream',
			'Cache-Control': 'public, max-age=3600',
			'X-Content-Type-Options': 'nosniff',
		});
		response.end(contents);
	}

	/**
	 * @brief 返回不缓存的纯文本错误响应。
	 * @param response 用于返回错误的 HTTP 响应。
	 * @param statusCode HTTP 状态码。
	 * @param message 响应正文。
	 */
	private sendText(response: http.ServerResponse, statusCode: number, message: string): void {
		response.writeHead(statusCode, {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'no-store',
			'X-Content-Type-Options': 'nosniff',
		});
		response.end(message);
	}

	/**
	 * @brief 删除指定报告并取消其过期计时器。
	 * @param token 需要删除的报告访问令牌。
	 */
	private removeReport(token: string): void {
		const report = this.reports.get(token);
		if (report) {
			clearTimeout(report.expiryTimer);
			this.reports.delete(token);
		}
	}
}

/**
 * @brief 转义 HTML 文本中的特殊字符。
 * @param value 待插入页面标题的文本。
 * @return 可安全插入 HTML 的文本。
 */
function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, character => ({
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;',
	})[character] ?? character);
}

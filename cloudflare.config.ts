import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "yaju-pic",
		compatibilityDate: "2026-10-06",
		entrypoint: "./worker/index.ts",
		workersDev: false,
		previewUrls: false,
		observability: {
			enabled: true,
			headSamplingRate: 1,
			logs: {
				enabled: true,
				headSamplingRate: 1,
				invocationLogs: true,
			},
			traces: {
				enabled: true,
				headSamplingRate: 0.01,
			},
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/api/*",
				"/upload",
			],
		},
		domains: [
			"yaju-pic-tool.guestliang.icu",
		],
		env: {
			CF_ACCESS_AUD: bindings.text("f6cf03c3c2a60b22eea79e3be13f82fc7cf8fb00948e6433c8ce323c575073fa"),
			CF_ACCESS_TEAM_DOMAIN: bindings.text("https://guestliang.cloudflareaccess.com"),
			R2_PUBLIC_BASE_URL: bindings.text("https://yaju-pic.guestliang.icu"),
			SITE_TIME_ZONE: bindings.text("Asia/Shanghai"),
			yaju_pic_db: bindings.d1({
				name: "yaju-pic",
				id: "fecbaee0-e473-49ee-9a9c-bbab41604768",
			}),
			yaju_pic_r2: bindings.r2({
				name: "yaju",
			}),
			ASSETS: bindings.assets(),
		},
	},
});

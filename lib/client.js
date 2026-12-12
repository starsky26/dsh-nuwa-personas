/**
 * 女娲人物库 · 浏览器端面板（设置 → 女娲人物库）。
 *
 * 这是手写的 DSH 客户端 bundle：不用 JSX、不打包，只 require("react")，
 * 结构与 dsh-persona-dafeiyu 的 lib/client.js 一致（同样的 __ModuleLoader__ 包装）。
 * 所有数据都走主进程注册的同源接口 `<basePath>/...`：浏览器端不碰文件系统。
 */
window.__ModuleLoader__.load({
	id: "dsh-nuwa-personas",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const React = require("react");
		const h = React.createElement;

		/** 与主进程 lib/index.js 的 basePath 默认值保持一致。 */
		const BASE = "/dsh-nuwa-personas";
		/** 设置页小节 id：卸载/重装时用它定位导航项。 */
		const SECTION_ID = "nuwa-personas";

		const styles = {
			section: { display: "flex", flexDirection: "column", gap: "14px", padding: "4px 2px 40px", maxWidth: "960px" },
			heading: { margin: 0, fontSize: "18px", fontWeight: 600 },
			intro: { margin: 0, fontSize: "13px", lineHeight: 1.7, opacity: 0.8 },
			tabs: { display: "flex", gap: "6px", flexWrap: "wrap" },
			tab: { padding: "6px 12px", borderRadius: "999px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.35))", background: "transparent", cursor: "pointer", fontSize: "13px", color: "inherit" },
			tabActive: { padding: "6px 12px", borderRadius: "999px", border: "1px solid var(--dsh-accent, #4f7cff)", background: "var(--dsh-accent-soft, rgba(79,124,255,0.14))", cursor: "pointer", fontSize: "13px", color: "inherit", fontWeight: 600 },
			row: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" },
			col: { display: "flex", flexDirection: "column", gap: "6px" },
			panel: { border: "1px solid var(--dsh-border, rgba(127,127,127,0.25))", borderRadius: "10px", padding: "12px" },
			input: { flex: "1 1 220px", minWidth: "160px", padding: "7px 9px", borderRadius: "8px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", fontSize: "13px" },
			smallInput: { width: "110px", padding: "7px 9px", borderRadius: "8px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", fontSize: "13px" },
			textarea: { width: "100%", minHeight: "86px", padding: "8px 9px", borderRadius: "8px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", fontSize: "13px", fontFamily: "inherit", lineHeight: 1.6, boxSizing: "border-box" },
			button: { padding: "6px 11px", borderRadius: "8px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", cursor: "pointer", fontSize: "12.5px" },
			primaryButton: { padding: "6px 12px", borderRadius: "8px", border: "1px solid var(--dsh-accent, #4f7cff)", background: "var(--dsh-accent, #4f7cff)", color: "#fff", cursor: "pointer", fontSize: "12.5px" },
			dangerButton: { padding: "6px 11px", borderRadius: "8px", border: "1px solid #d05555", background: "transparent", color: "#d05555", cursor: "pointer", fontSize: "12.5px" },
			list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "6px", maxHeight: "340px", overflowY: "auto" },
			item: { display: "flex", gap: "8px", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: "8px", border: "1px solid transparent", cursor: "pointer" },
			itemActive: { display: "flex", gap: "8px", alignItems: "center", justifyContent: "space-between", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--dsh-accent, #4f7cff)", background: "var(--dsh-accent-soft, rgba(79,124,255,0.12))", cursor: "pointer" },
			itemMain: { display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap", flex: "1 1 auto" },
			name: { fontWeight: 600, fontSize: "13.5px" },
			badge: { fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid var(--dsh-border, rgba(127,127,127,0.4))", opacity: 0.9 },
			badgeOk: { fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid #3f9b62", color: "#3f9b62" },
			badgeWarn: { fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid #c58a20", color: "#c58a20" },
			badgeBad: { fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid #c44", color: "#c44" },
			badgeActive: { fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid var(--dsh-accent, #4f7cff)", color: "var(--dsh-accent, #4f7cff)", fontWeight: 600 },
			hint: { margin: 0, fontSize: "12px", lineHeight: 1.65, opacity: 0.72 },
			error: { margin: 0, fontSize: "12.5px", lineHeight: 1.6, color: "#d05555" },
			ok: { margin: 0, fontSize: "12.5px", lineHeight: 1.6, color: "#3f9b62" },
			kv: { display: "grid", gridTemplateColumns: "110px 1fr", gap: "4px 10px", fontSize: "12.5px" },
			key: { opacity: 0.6 },
			pre: { margin: 0, padding: "8px", borderRadius: "8px", background: "var(--dsh-surface, rgba(127,127,127,0.08))", fontSize: "12px", lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: "220px", overflow: "auto" },
			bar: { height: "6px", borderRadius: "999px", background: "rgba(127,127,127,0.2)", overflow: "hidden" },
			barFill: { height: "100%", borderRadius: "999px", background: "var(--dsh-accent, #4f7cff)" },
			chips: { display: "flex", gap: "4px", flexWrap: "wrap" },
			chip: { fontSize: "11px", padding: "1px 6px", borderRadius: "6px", background: "rgba(127,127,127,0.12)" },
			table: { width: "100%", borderCollapse: "collapse", fontSize: "12.5px" },
			th: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid var(--dsh-border, rgba(127,127,127,0.3))", fontWeight: 600, opacity: 0.8 },
			td: { padding: "6px 8px", borderBottom: "1px solid var(--dsh-border, rgba(127,127,127,0.14))", verticalAlign: "top", lineHeight: 1.6 },
		};

		/** POST/GET 统一封装：接口返回 { ok, value } 或 { ok, error }。 */
		async function call(path, body, options = {}) {
			const init = body === undefined
				? { headers: { accept: "application/json" } }
				: { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) };
			if (options && options.signal) init.signal = options.signal;
			const response = await fetch(`${BASE}${path}`, init);
			let payload;
			try {
				payload = await response.json();
			} catch {
				throw new Error(`接口返回的不是 JSON（HTTP ${response.status}）：请确认插件已启用、webServer 可用`);
			}
			if (payload && payload.ok === true) return payload.value;
			throw new Error((payload && payload.error) || `接口失败（HTTP ${response.status}）`);
		}

		function listOf(value) {
			return Array.isArray(value) ? value : [];
		}

		function kindLabel(kind) {
			return kind === "bundled" ? "自带" : "生成";
		}

		function statusBadgeStyle(status) {
			if (status === "ok") return styles.badgeOk;
			if (status === "archived") return styles.badge;
			if (status === "updated") return styles.badgeWarn;
			return styles.badgeBad;
		}

		function confidencePercent(value) {
			const number = Number(value);
			if (!Number.isFinite(number)) return 0;
			return Math.round(Math.max(0, Math.min(1, number)) * 100);
		}

		function linesToArray(text) {
			return String(text ?? "")
				.split(/[\n,，、;；]/)
				.map((item) => item.trim())
				.filter(Boolean);
		}

		function arrayToLines(items) {
			return listOf(items).join("\n");
		}

		/** 搜索框防抖：用户还在打字时不发请求，停 250ms 再查。 */
		function useDebounced(value, delay) {
			const [debounced, setDebounced] = React.useState(value);
			React.useEffect(() => {
				const timer = setTimeout(() => setDebounced(value), delay);
				return () => clearTimeout(timer);
			}, [value, delay]);
			return debounced;
		}

		/** 触发浏览器下载：导出全部人物、单个导出都走这里。 */
		function downloadJson(filename, data) {
			const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
			const blob = new Blob([text], { type: "application/json;charset=utf-8" });
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = filename;
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}

		function stamp() {
			return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
		}

		// ---------------------------------------------------------------- 人物列表

		function PersonaRow({ persona, active, onSelect }) {
			const statusStyle = statusBadgeStyle(persona.status);
			const select = () => onSelect(persona.id);
			return h(
				"li",
				{
					style: active ? styles.itemActive : styles.item,
					onClick: select,
					role: "option",
					"aria-selected": active === true,
					tabIndex: 0,
					onKeyDown: (event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							select();
						}
					},
				},
				h(
					"div",
					{ style: styles.itemMain },
					h("span", { style: styles.name }, persona.name || persona.id),
					h("span", { style: styles.badge }, kindLabel(persona.kind)),
					h("span", { style: statusStyle }, persona.statusLabel || persona.status),
					persona.available ? null : h("span", { style: styles.badgeBad }, "不可用"),
					h("span", { style: styles.chip }, `优先级 ${persona.priority ?? 0}`),
					h("span", { style: styles.chip }, persona.id),
				),
				h(
					"div",
					{ style: styles.chips },
					listOf(persona.tags).slice(0, 3).map((tag, index) => h("span", { key: String(index), style: styles.chip }, tag)),
				),
			);
		}

		// ---------------------------------------------------------------- 人物详情

		function DetailActions({ persona, busy, onSetActive, onArchive, onDelete, onExport, onEdit }) {
			return h(
				"div",
				{ style: styles.row },
				h("button", { style: styles.primaryButton, disabled: busy || !persona.available, onClick: onSetActive }, "设为当前人物"),
				persona.canEdit ? h("button", { style: styles.button, disabled: busy, onClick: onEdit }, "编辑画像") : h("span", { style: styles.hint }, "自带/只读：画像不可编辑"),
				h("button", { style: styles.button, disabled: busy, onClick: onExport }, "导出"),
				persona.archived
					? h("button", { style: styles.button, disabled: busy, onClick: onArchive }, "恢复")
					: h("button", { style: styles.button, disabled: busy || !persona.canDelete, onClick: onArchive }, "归档"),
				h("button", { style: styles.dangerButton, disabled: busy || !persona.canDelete, onClick: onDelete }, "删除"),
			);
		}

		function ProfileView({ detail }) {
			const persona = detail.persona || {};
			const guidance = detail.guidance || {};
			return h(
				"div",
				{ style: styles.col },
				h("h3", { style: styles.heading }, persona.name || persona.id),
				h(
					"p",
					{ style: styles.hint },
					`${kindLabel(persona.kind)} · ${persona.statusLabel || persona.status} · 画像来源 ${persona.profileSource === "registry" ? "手写（注册表）" : "自动提炼"} · revision r${persona.revision ?? 0}`,
				),
				persona.warnings && persona.warnings.length > 0
					? h("p", { style: styles.error }, `注意：${listOf(persona.warnings).join("；")}`)
					: null,
				persona.summary ? h("p", { style: styles.intro }, persona.summary) : null,
				h(
					"div",
					{ style: styles.kv },
					h("span", { style: styles.key }, "特点"),
					h("span", null, listOf(persona.traits).join("、") || "—"),
					h("span", { style: styles.key }, "适用场景"),
					h("span", null, listOf(persona.scenarios).join("、") || "—"),
					h("span", { style: styles.key }, "优势"),
					h("span", null, listOf(persona.strengths).join("、") || "—"),
					h("span", { style: styles.key }, "局限"),
					h("span", null, listOf(persona.limits).join("、") || "—"),
					h("span", { style: styles.key }, "标签"),
					h("span", null, listOf(persona.tags).join("、") || "—"),
					h("span", { style: styles.key }, "别名"),
					h("span", null, listOf(persona.aliases).join("、") || "—"),
					h("span", { style: styles.key }, "优先级"),
					h("span", null, String(persona.priority ?? 0)),
					h("span", { style: styles.key }, "SKILL.md"),
					h("span", { style: { wordBreak: "break-all" } }, persona.sourcePath || "—"),
					h("span", { style: styles.key }, "归属"),
					h("span", null, `${persona.kind === "bundled" ? "huashu-nuwa 自带" : "生成（本插件管理）"}${persona.hasFidelity ? " · 有 FIDELITY.md" : ""}`),
				),
				listOf(guidance.whenToUse).length > 0 || listOf(guidance.whenNotToUse).length > 0
					? h(
							"div",
							{ style: styles.panel },
							h("p", { style: styles.hint }, "什么时候该用这个人："),
							listOf(guidance.whenToUse).map((line, index) => h("p", { key: `a${index}`, style: styles.hint }, `· ${line}`)),
							listOf(guidance.whenNotToUse).map((line, index) => h("p", { key: `b${index}`, style: styles.hint }, `× ${line}`)),
						)
					: null,
				detail.aliasesNote ? h("p", { style: styles.hint }, detail.aliasesNote) : null,
			);
		}

		function ProfileForm({ persona, busy, onSave, onCancel, onError }) {
			const isNew = !persona.id;
			const [form, setForm] = React.useState(() => ({
				id: persona.id || "",
				displayName: persona.name || persona.id,
				summary: persona.summary || "",
				traits: arrayToLines(persona.traits),
				scenarios: arrayToLines(persona.scenarios),
				strengths: arrayToLines(persona.strengths),
				limits: arrayToLines(persona.limits),
				tags: arrayToLines(persona.tags),
				aliases: arrayToLines(persona.aliases),
				priority: String(persona.priority ?? 50),
				notes: persona.notes || "",
			}));
			const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
			const submit = () => {
				const priority = Number(form.priority);
				if (!Number.isFinite(priority) || priority < 0 || priority > 100) {
					onError("优先级要填 0–100 的整数");
					return;
				}
				const id = persona.id || form.id.trim() || form.displayName.trim();
				if (id.length === 0) {
					onError("新建人物至少要有 id 或显示名");
					return;
				}
				onSave({
					id,
					displayName: form.displayName.trim() || id,
					summary: form.summary.trim(),
					traits: linesToArray(form.traits),
					scenarios: linesToArray(form.scenarios),
					strengths: linesToArray(form.strengths),
					limits: linesToArray(form.limits),
					tags: linesToArray(form.tags),
					aliases: linesToArray(form.aliases),
					priority,
					notes: form.notes.trim(),
				});
			};
			const field = (label, key, options) =>
				h(
					"label",
					{ style: styles.col, key },
					h("span", { style: styles.hint }, label),
					options && options.rows
						? h("textarea", { style: styles.textarea, value: form[key], onChange: update(key), rows: options.rows })
						: h("input", {
								style: options && options.narrow ? styles.smallInput : styles.input,
								value: form[key],
								onChange: update(key),
								placeholder: options && options.placeholder,
							}),
				);
			return h(
				"div",
				{ style: styles.panel },
				h("h4", { style: styles.heading }, isNew ? "新建人物画像" : `编辑画像：${persona.name || persona.id}`),
				h(
					"p",
					{ style: styles.hint },
					isNew
						? "新建只写插件注册表，并在插件数据目录生成一份 imported-skills/SKILL.md，让这个人物能出现在列表里并被选中；它不会出现在 huashu-nuwa 的技能目录里。"
						: "只写进插件注册表（不动 SKILL.md，也不改人物本身）。列表/推荐/指导都读这份画像；多行字段用换行分隔或用中文顿号「、」、逗号分隔都可以。",
				),
				isNew
					? field("人物 id（小写字母/数字/连字符，保存后不可改）", "id", { placeholder: "例如 my-advisor" })
					: null,
				field("显示名", "displayName"),
				field("一句话简介（summary）", "summary", { rows: 2 }),
				field("特点 traits（每行一条）", "traits", { rows: 3 }),
				field("适用场景 scenarios（每行一条）", "scenarios", { rows: 3 }),
				field("优势 strengths", "strengths", { rows: 2 }),
				field("局限/边界 limits（会被推荐用来提醒风险）", "limits", { rows: 2 }),
				field("标签 tags（推荐打分的强信号）", "tags", { rows: 2 }),
				field("别名 aliases", "aliases", { rows: 1 }),
				field("优先级 0–100（推荐兜底与并列时用）", "priority", { narrow: true }),
				field("备注 notes", "notes", { rows: 2 }),
				h(
					"div",
					{ style: styles.row },
					h("button", { style: styles.primaryButton, disabled: busy, onClick: submit }, "保存画像"),
					h("button", { style: styles.button, disabled: busy, onClick: onCancel }, "取消"),
				),
			);
		}

		// ---------------------------------------------------------------- 推荐结果

		function RecommendCard({ result, busy, onApply, onSwitch }) {
			if (!result) return null;
			const best = result.best;
			if (!best) return h("p", { style: styles.hint }, result.note || "没有推荐结果");
			const percent = confidencePercent(best.confidence);
			return h(
				"div",
				{ style: styles.col },
				h(
					"div",
					{ style: styles.panel },
					h(
						"div",
						{ style: styles.row },
						h("span", { style: styles.name }, best.name),
						h("span", { style: styles.badge }, kindLabel(best.kind)),
						h("span", { style: best.confidence >= 0.66 ? styles.badgeOk : best.confidence >= 0.4 ? styles.badgeWarn : styles.badgeBad }, `置信度 ${best.confidenceLabel} · ${percent}%`),
						h("span", { style: styles.chip }, result.mode === "auto" ? "自动匹配" : result.mode === "forced" ? "手动指定" : "兜底"),
					),
					h("div", { style: styles.bar }, h("div", { style: { ...styles.barFill, width: `${percent}%` } })),
					best.summary ? h("p", { style: styles.intro }, best.summary) : null,
					h("p", { style: styles.hint }, "推荐理由："),
					listOf(best.reasons).map((reason, index) => h("p", { key: `r${index}`, style: styles.hint }, `· ${reason}`)),
					listOf(best.risks).length > 0
						? h("p", { style: styles.hint }, "风险提示：")
						: null,
					listOf(best.risks).map((risk, index) => h("p", { key: `k${index}`, style: styles.error }, `× ${risk.risk || risk.limit}`)),
					result.note ? h("p", { style: styles.hint }, result.note) : null,
					listOf(result.crossDomain).length > 0
						? h(
								"p",
								{ style: styles.hint },
								`跨领域：${listOf(result.crossDomain).map((group) => `${group.label}（${listOf(group.personas).join("/")}）`).join("；")}——用一个定主线，另一个只在关键处补刀。`,
							)
						: null,
					h(
						"div",
						{ style: styles.row },
						h("button", { style: styles.primaryButton, disabled: busy, onClick: onApply }, "采纳：设为当前人物"),
						best.id ? h("span", { style: styles.hint }, `人物 id：${best.id}`) : null,
					),
				),
				listOf(result.alternatives).length > 0 ? h("p", { style: styles.hint }, "备选人物：") : null,
				listOf(result.alternatives).map((item, index) =>
					h(
						"div",
						{ key: `alt${index}`, style: styles.panel },
						h(
							"div",
							{ style: styles.row },
							h("span", { style: styles.name }, item.name),
							h("span", { style: styles.chip }, `得分 ${item.score}`),
							h("span", { style: styles.chip }, `差 ${item.gap}`),
							h("button", { style: styles.button, disabled: busy, onClick: () => onSwitch(item.id) }, "切换到这个人物"),
						),
						h("p", { style: styles.hint }, item.why),
					),
				),
			);
		}

		// ---------------------------------------------------------------- 主面板

		/**
		 * 设置页与侧栏各挂一份 MyPersonasSection：列表/选中/提示由这条模块级总线同步。
		 * 两处 state 不再各走各的，避免「设置里改完，侧栏还显示旧数据」。
		 */
		const librarySync = {
			listeners: new Set(),
			subscribe(listener) {
				librarySync.listeners.add(listener);
				return () => librarySync.listeners.delete(listener);
			},
			emit(event) {
				for (const listener of [...librarySync.listeners]) {
					try {
						listener(event);
					} catch {
						/* 单个订阅者出错不影响其余 */
					}
				}
			},
		};

		function MyPersonasSection() {
			const [tab, setTab] = React.useState("library");
			const [state, setState] = React.useState(null);
			const [loading, setLoading] = React.useState(false);
			const [busy, setBusy] = React.useState(false);
			const [error, setError] = React.useState(null);
			const [message, setMessage] = React.useState(null);
			const [query, setQuery] = React.useState("");
			const [kind, setKind] = React.useState("all");
			const [status, setStatus] = React.useState("all");
			const [selected, setSelected] = React.useState(null);
			const [editing, setEditing] = React.useState(false);
			const [question, setQuestion] = React.useState("");
			const [context, setContext] = React.useState("");
			const [topN, setTopN] = React.useState("3");
			const [recommendation, setRecommendation] = React.useState(null);
			const [guide, setGuide] = React.useState(null);
			const [statusInfo, setStatusInfo] = React.useState(null);
			const [importText, setImportText] = React.useState("");
			const [creating, setCreating] = React.useState(false);
			const debouncedQuery = useDebounced(query, 250);
			// 每个挂载实例一个身份：自己发出的同步事件不回声，否则会自己刷新自己。
			const instanceRef = React.useRef(null);
			if (instanceRef.current === null) instanceRef.current = {};

			const refresh = React.useCallback(async (options = {}) => {
				const signal = options && typeof options === "object" ? options.signal : undefined;
				setLoading(true);
				try {
					// 「全部」不下发：老版本宿主会把 kind=all 当具体值严格比对，
					// 结果 19 个人物全被过滤、列表空白。少传一个参数，两端都稳。
					const params = [`limit=500`];
					if (kind && kind !== "all") params.push(`kind=${encodeURIComponent(kind)}`);
					if (status && status !== "all") params.push(`status=${encodeURIComponent(status)}`);
					if (debouncedQuery) params.push(`q=${encodeURIComponent(debouncedQuery)}`);
					const value = await call(`/list?${params.join("&")}`, undefined, { signal });
					setState(value);
					setError(null);
				} catch (failure) {
					if (failure && failure.name === "AbortError") return;
					setError(failure.message);
				} finally {
					// 被新一次搜索取消的请求不要再把 loading 关掉，否则会闪一下。
					if (!(signal && signal.aborted)) setLoading(false);
				}
			}, [kind, status, debouncedQuery]);

			React.useEffect(() => {
				const controller = typeof AbortController === "function" ? new AbortController() : null;
				refresh(controller ? { signal: controller.signal } : {});
				return () => {
					if (controller) controller.abort();
				};
			}, [refresh]);

			React.useEffect(() => {
				if (tab !== "guide" || guide) return;
				call("/guide").then((value) => setGuide(value.guide || null)).catch((failure) => setError(failure.message));
			}, [tab, guide]);

			React.useEffect(() => {
				if (tab !== "status" || statusInfo) return;
				call("/status").then(setStatusInfo).catch((failure) => setError(failure.message));
			}, [tab, statusInfo]);

			const openDetail = React.useCallback(async (id) => {
				setBusy(true);
				setEditing(false);
				setCreating(false);
				try {
					const value = await call(`/detail?id=${encodeURIComponent(id)}`);
					setSelected(value);
					setError(null);
				} catch (failure) {
					setError(failure.message);
				} finally {
					setBusy(false);
				}
			}, []);

			const afterMutation = React.useCallback(
				async (note, options = {}) => {
					setMessage(note ?? null);
					setGuide(null);
					setStatusInfo(null);
					await refresh();
					// 广播给另一个面板（设置页 ↔ 侧栏）：刷新列表、跟随选中、同步提示。
					librarySync.emit({
						source: instanceRef.current,
						selectedId: options && "selectedId" in options ? options.selectedId : undefined,
						message: note ?? null,
					});
				},
				[refresh],
			);

			React.useEffect(
				() =>
					librarySync.subscribe((event) => {
						if (!event || event.source === instanceRef.current) return;
						refresh();
						if (event.selectedId === null) setSelected(null);
						else if (typeof event.selectedId === "string") openDetail(event.selectedId);
						if (typeof event.message === "string") setMessage(event.message);
					}),
				[refresh, openDetail],
			);

			const setActive = React.useCallback(
				async (id, reason) => {
					setBusy(true);
					try {
						expectOk(await call("/active", { id, reason }), "换人失败");
						await afterMutation(`已把「${id}」设为当前人物（下一次请求生效）`, { selectedId: id });
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[afterMutation],
			);

			const saveProfile = React.useCallback(
				async (payload) => {
					setBusy(true);
					try {
						const saved = expectOk(await call("/save", { ...payload, allowCreate: creating === true }), "保存画像失败");
						setEditing(false);
						setCreating(false);
						// /save 返回的 persona 是 detail 的第二层包装，直接 setSelected 会让详情空白；
						// 用返回的 id 重新拉一次 detail（顺便拿到最新 guidance）。
						await openDetail(saved.id);
						await afterMutation(saved.note || "画像已保存", { selectedId: saved.id });
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[afterMutation, creating, openDetail],
			);

			const archive = React.useCallback(
				async (persona) => {
					setBusy(true);
					try {
						expectOk(await call("/archive", { id: persona.id, archived: !persona.archived }), "归档失败");
						await openDetail(persona.id);
						await afterMutation(persona.archived ? "已恢复" : "已归档（归档后不参与推荐）", { selectedId: persona.id });
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[afterMutation, openDetail],
			);

			const remove = React.useCallback(
				async (persona) => {
					if (!window.confirm(`删除「${persona.name}」的画像？SKILL.md 不会被删，只删插件注册表里的这条记录（可在 backups/ 找回）。`)) return;
					setBusy(true);
					try {
						// 服务端只认 purge，不认 confirm；按「删除」按钮的文案确实彻底删掉这条画像记录。
						expectOk(await call("/delete", { id: persona.id, purge: true }), "删除失败");
						setSelected(null);
						await afterMutation("已删除画像记录", { selectedId: null });
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[afterMutation],
			);

			const startCreate = React.useCallback(() => {
				setCreating(true);
				setEditing(true);
				// 空白画像：id 留空，ProfileForm 会多出一个 id 输入框。
				setSelected({
					persona: {
						id: "",
						name: "",
						summary: "",
						traits: [],
						scenarios: [],
						strengths: [],
						limits: [],
						tags: [],
						aliases: [],
						priority: 50,
						notes: "",
						kind: "generated",
						status: "ok",
						available: true,
						canEdit: true,
					},
					guidance: {},
				});
				setError(null);
				setMessage(null);
			}, []);

			const cancelEdit = React.useCallback(() => {
				setEditing(false);
				if (creating) {
					setCreating(false);
					setSelected(null);
				}
			}, [creating]);

			const exportPersona = React.useCallback(
				async (persona) => {
					setBusy(true);
					try {
						const value = expectOk(await call("/export?ids=" + encodeURIComponent(persona.id)), "导出失败");
						downloadJson(`nuwa-persona-${persona.id}-${stamp()}.json`, value.payload);
						setMessage(`已导出「${persona.name}」（1 条）`);
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[],
			);

			const exportAll = React.useCallback(async () => {
				setBusy(true);
				try {
					const value = expectOk(await call("/export"), "导出失败");
					downloadJson(`nuwa-personas-${stamp()}.json`, value.payload);
					setMessage(`已导出 ${value.count} 条生成人物`);
				} catch (failure) {
					setError(failure.message);
				} finally {
					setBusy(false);
				}
			}, []);

			const runImport = React.useCallback(async () => {
				if (importText.trim().length === 0) {
					setError("先把导出的 JSON 粘进来，或选一个 .json 文件");
					return;
				}
				setBusy(true);
				try {
					const value = expectOk(await call("/import", { payload: importText }), "导入失败");
					setImportText("");
					await afterMutation(value.note || `已导入 ${listOf(value.imported).length} 条`);
				} catch (failure) {
					setError(failure.message);
				} finally {
					setBusy(false);
				}
			}, [afterMutation, importText]);

			const runRecommend = React.useCallback(
				async (apply) => {
					if (question.trim().length === 0) {
						setError("先写一个要回答的问题");
						return;
					}
					setBusy(true);
					try {
						const value = expectOk(await call("/recommend", { question, context, topN: Number(topN) || 3, apply: apply === true }), "推荐失败");
						setRecommendation(value);
						setError(null);
						if (apply === true) await afterMutation("已采纳推荐并设为当前人物");
					} catch (failure) {
						setError(failure.message);
					} finally {
						setBusy(false);
					}
				},
				[afterMutation, context, question, topN],
			);

			const doRefresh = React.useCallback(async () => {
				setBusy(true);
				try {
					const value = await call("/refresh", {});
					await refresh();
					setStatusInfo(null);
					setMessage(`已重新扫描：可用 ${value.counts?.available ?? 0} / 共 ${value.counts?.total ?? 0}`);
				} catch (failure) {
					setError(failure.message);
				} finally {
					setBusy(false);
				}
			}, [refresh]);

			const personas = listOf(state && state.personas);
			const counts = (state && state.counts) || {};
			const nuwa = state && state.nuwa;

			const header = h(
				"div",
				{ style: styles.col },
				h("h2", { style: styles.heading }, "女娲人物库"),
				h(
					"p",
					{ style: styles.intro },
					"统一管理 huashu-nuwa 自带与生成的人物：看画像、按问题推荐「该用谁回答」、查不同场景该选谁。自带人物只读，生成人物可编辑；推荐结果与切换都写进可追溯的记录。",
				),
				h(
					"div",
					{ style: styles.row },
					h("span", { style: styles.chip }, `共 ${counts.total ?? 0}`),
					h("span", { style: styles.chip }, `可用 ${counts.available ?? 0}`),
					h("span", { style: styles.chip }, `自带 ${counts.bundled ?? 0}`),
					h("span", { style: styles.chip }, `生成 ${counts.generated ?? 0}`),
					counts.corrupt ? h("span", { style: styles.badgeWarn }, `损坏 ${counts.corrupt}`) : null,
					counts.missing ? h("span", { style: styles.badgeWarn }, `缺失 ${counts.missing}`) : null,
					state && state.activeId ? h("span", { style: styles.badgeActive }, `当前：${state.activeId}`) : h("span", { style: styles.badge }, "当前：未指定"),
				),
				nuwa
					? h(
							"p",
							{ style: styles.hint },
							`huashu-nuwa：${nuwa.installed ? (nuwa.version ? `已安装 v${nuwa.version}` : "已安装") : "未检测到"}${nuwa.path ? ` · ${nuwa.path}` : ""}${nuwa.examplesCount !== undefined ? ` · examples ${nuwa.examplesCount} 个` : ""}`,
						)
					: null,
				error ? h("p", { style: styles.error }, error) : null,
				message ? h("p", { style: styles.ok }, message) : null,
			);

			const tabs = h(
				"div",
				{ style: styles.tabs, role: "tablist", "aria-label": "人物库分区" },
				[
					["library", "人物库"],
					["recommend", "推荐人物"],
					["guide", "选人指南"],
					["status", "状态 / 数据"],
				].map(([key, label]) =>
					h(
						"button",
						{
							key,
							style: tab === key ? styles.tabActive : styles.tab,
							role: "tab",
							"aria-selected": tab === key,
							onClick: () => {
								setTab(key);
								setError(null);
								setMessage(null);
							},
						},
						label,
					),
				),
			);

			let body = null;

			if (tab === "library") {
				body = h(
					"div",
					{ style: styles.col },
					h(
						"div",
						{ style: styles.row },
						h("input", {
							style: styles.input,
							type: "search",
							"aria-label": "搜索人物",
							value: query,
							placeholder: "搜索名称 / 标签 / 场景 / 特点…",
							onChange: (event) => setQuery(event.target.value),
						}),
						h(
							"select",
							{ style: styles.smallInput, value: kind, onChange: (event) => setKind(event.target.value) },
							h("option", { value: "all" }, "全部来源"),
							h("option", { value: "bundled" }, "自带"),
							h("option", { value: "generated" }, "生成"),
						),
						h(
							"select",
							{ style: styles.smallInput, value: status, onChange: (event) => setStatus(event.target.value) },
							h("option", { value: "all" }, "全部状态"),
							h("option", { value: "ok" }, "可用"),
							h("option", { value: "problem" }, "缺失/损坏"),
							h("option", { value: "archived" }, "已归档"),
						),
						h("button", { style: styles.button, disabled: loading, onClick: refresh }, loading ? "读取中…" : "刷新列表"),
						h("button", { style: styles.button, onClick: startCreate }, "新建人物"),
						h("button", { style: styles.button, onClick: exportAll }, "导出全部"),
						h("label", { style: styles.button }, "导入 JSON", h("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onChange: async (event) => {
							const file = event.target.files && event.target.files[0];
							if (!file) return;
							try {
								setImportText(await file.text());
								setMessage(`已读入 ${file.name}，点下面的「导入」确认`);
							} catch (failure) {
								setError(`读不了这个文件：${failure.message}`);
							}
						} })),
					),
					importText
						? h(
								"div",
								{ style: styles.panel },
								h("p", { style: styles.hint }, "待导入的 JSON（自带人物不会被覆盖；同 id 的生成人物会作为新 revision 合并）："),
								h("textarea", { style: styles.textarea, value: importText, onChange: (event) => setImportText(event.target.value), rows: 6 }),
								h(
									"div",
									{ style: styles.row },
									h("button", { style: styles.primaryButton, disabled: busy, onClick: runImport }, "导入"),
									h("button", { style: styles.button, onClick: () => setImportText("") }, "清空"),
								),
							)
						: null,
					state && listOf(state.conflicts).length > 0
						? h("p", { style: styles.badgeWarn }, `有 ${listOf(state.conflicts).length} 个人物自带与生成同 id：自带优先展示，生成那份不生效（详情里能看到说明）`)
						: null,
					h(
						"ul",
						{ style: styles.list, role: "listbox", "aria-label": "人物列表" },
						personas.length === 0
							? h("li", { style: styles.hint }, loading ? "读取中…" : "没有匹配的人物：换个搜索词，或先让女娲造一个人物（huashu-nuwa）")
							: personas.map((persona) => h(PersonaRow, { key: persona.id, persona, active: selected && selected.persona && selected.persona.id === persona.id, onSelect: openDetail })),
					),
					state && state.truncated ? h("p", { style: styles.hint }, `列表只显示前 ${personas.length} 个（共 ${state.total} 个）：用搜索收窄`) : null,
					selected && selected.persona
						? editing
							? h(ProfileForm, { persona: selected.persona, busy, onSave: saveProfile, onCancel: cancelEdit, onError: setError })
							: h(
									"div",
									{ style: styles.panel },
									h(ProfileView, { detail: selected }),
									h(
										"div",
										{ style: styles.row },
										h(DetailActions, {
											persona: selected.persona,
											busy,
											onSetActive: () => setActive(selected.persona.id, "面板里手动切换"),
											onArchive: () => archive(selected.persona),
											onDelete: () => remove(selected.persona),
											onExport: () => exportPersona(selected.persona),
											onEdit: () => setEditing(true),
										}),
									),
								)
						: null,
				);
			} else if (tab === "recommend") {
				body = h(
					"div",
					{ style: styles.col },
					h(
						"div",
						{ style: styles.panel },
						h("p", { style: styles.hint }, "要回答的问题（越具体越准：带上领域、对象、约束）："),
						h("textarea", { style: styles.textarea, value: question, rows: 3, placeholder: "例：这笔投资该不该长期持有？我担心声誉风险。", onChange: (event) => setQuestion(event.target.value) }),
						h("p", { style: styles.hint }, "补充上下文（可选：工作区、已有结论、用户偏好）："),
						h("textarea", { style: styles.textarea, value: context, rows: 2, onChange: (event) => setContext(event.target.value) }),
						h(
							"div",
							{ style: styles.row },
							h(
								"select",
								{ style: styles.smallInput, value: topN, onChange: (event) => setTopN(event.target.value) },
								["1", "2", "3", "4", "5"].map((value) => h("option", { key: value, value }, `备选 ${value} 个`)),
							),
							h("button", { style: styles.primaryButton, disabled: busy, onClick: () => runRecommend(false) }, busy ? "计算中…" : "推荐人物"),
							h("button", { style: styles.button, disabled: busy, onClick: () => runRecommend(true) }, "推荐并直接采纳"),
						),
					),
					h(RecommendCard, {
						result: recommendation,
						busy,
						onApply: () => recommendation && recommendation.best && setActive(recommendation.best.id, "采纳推荐"),
						onSwitch: (id) => setActive(id, "从备选里手动切换"),
					}),
				);
			} else if (tab === "guide") {
				const data = guide;
				body = h(
					"div",
					{ style: styles.col },
					h("p", { style: styles.hint }, "按场景给出「该用谁、为什么、怎么做」。表里的推荐是实时算出来的：人物画像一改，这里跟着变。"),
					data
						? h(
								"div",
								{ style: styles.panel },
								h("p", { style: styles.hint }, "选人规则："),
								listOf(data.rules).map((rule, index) =>
									h("p", { key: `rule${index}`, style: styles.hint }, `${index + 1}. ${typeof rule === "string" ? rule : rule.rule ?? rule.text ?? ""}`),
								),
								h("p", { style: styles.hint }, `覆盖：${data.summary.covered}/${data.summary.scenarios} 个场景${data.summary.uncovered > 0 ? `，未覆盖：${listOf(data.summary.uncoveredTitles).join("、")}` : ""}`),
							)
						: h("p", { style: styles.hint }, "读取中…"),
					data
						? h(
								"table",
								{ style: styles.table },
								h("thead", null, h("tr", null, ["场景", "该用谁", "为什么 / 怎么做", "备选"].map((label) => h("th", { key: label, style: styles.th }, label)))),
								h(
									"tbody",
									listOf(data.scenarios).map((scenario) =>
										h(
											"tr",
											{ key: scenario.id },
											h("td", { style: styles.td }, h("div", { style: styles.name }, scenario.title), h("div", { style: styles.hint }, scenario.need)),
											h(
												"td",
												{ style: styles.td },
												scenario.primary
													? h(
															"div",
															null,
															h("div", { style: styles.name }, scenario.primary.name),
															h("div", { style: styles.hint }, `${kindLabel(scenario.primary.kind)} · ${scenario.primary.confidenceLabel}`),
														)
													: h("span", { style: styles.badgeWarn }, "未覆盖"),
											),
											h(
												"td",
												{ style: styles.td },
												scenario.primary
													? [
															h("div", { key: "why", style: styles.hint }, listOf(scenario.primary.why).join("；")),
															listOf(scenario.tips).map((tip, index) => h("div", { key: `tip${index}`, style: styles.hint }, `→ ${tip}`)),
														]
													: h("span", { style: styles.hint }, "当前人物库里没有对口的人：直接用普通助手，或让女娲造一个"),
											),
											h(
												"td",
												{ style: styles.td },
												listOf(scenario.alternates).length === 0
													? h("span", { style: styles.hint }, "—")
													: listOf(scenario.alternates).map((item) => h("div", { key: item.id, style: styles.hint }, item.gap !== undefined && item.gap !== null ? `${item.name}（差 ${item.gap}）` : `${item.name}${item.why ? `（${item.why}）` : ""}`)),
											),
										),
									),
								),
							)
						: null,
				);
			} else {
				const info = statusInfo;
				body = h(
					"div",
					{ style: styles.col },
					h(
						"div",
						{ style: styles.row },
						h("button", { style: styles.primaryButton, disabled: busy, onClick: doRefresh }, "重新扫描人物目录"),
						h("span", { style: styles.hint }, "改了 SKILL.md 或装了新人物后点这里（一般是自动的）"),
					),
					info
						? h(
								"div",
								{ style: styles.panel },
								h(
									"div",
									{ style: styles.kv },
									h("span", { style: styles.key }, "插件"),
									h("span", null, `${info.plugin} v${info.version}`),
									h("span", { style: styles.key }, "注册表"),
									h("span", { style: { wordBreak: "break-all" } }, info.registryFile),
									h("span", { style: styles.key }, "数据目录"),
									h("span", { style: { wordBreak: "break-all" } }, info.dataDir),
									h("span", { style: styles.key }, "导出目录"),
									h("span", { style: { wordBreak: "break-all" } }, info.exportsDir),
									h("span", { style: styles.key }, "扫描目录"),
									h("span", null, listOf(info.roots).map((root) => `${root.path}（${root.kind}）`).join("\n")),
									info.nuwa
										? [
												h("span", { key: "k", style: styles.key }, "huashu-nuwa"),
												h(
													"span",
													{ key: "v", style: { wordBreak: "break-all" } },
													`${info.nuwa.installed ? "已安装" : "未检测到"}${info.nuwa.path ? ` · ${info.nuwa.path}` : ""}`,
												),
											]
										: null,
									h("span", { style: styles.key }, "缓存"),
									h("span", null, info.cacheAgeMs === null ? "（尚未扫描）" : `${Math.round(Number(info.cacheAgeMs) / 1000)} 秒前`),
								),
							)
						: h("p", { style: styles.hint }, "读取中…"),
					h(
						"p",
						{ style: styles.hint },
						"可追溯性：每次保存/删除/归档/切换都会在注册表里留下 revision、时间与操作原因（切换记录在 active.reason），导出包带 generator 与 exportedAt 字段。SKILL.md 本身从不被这个插件改写。",
					),
				);
			}

			return h("section", { style: styles.section }, header, tabs, loading && !state ? h("p", { style: styles.hint }, "读取中…") : null, body);
		}

		/**
		 * 插槽组件一旦抛异常，整条插槽会白屏（控制台报 `slot entry crashed in '<slot>'`）。
		 * 所有席位都包这一层：拿不到宿主 / 宿主 props 变了，最差就是这块不渲染，不影响别的功能。
		 */
		class SlotBoundary extends React.Component {
			constructor(props) {
				super(props);
				this.state = { failed: false };
			}

			static getDerivedStateFromError() {
				return { failed: true };
			}

			componentDidCatch(error) {
				if (typeof console !== "undefined" && console.warn) console.warn("[dsh-nuwa-personas] 插槽组件异常，已降级为不渲染：", error);
			}

			render() {
				return this.state.failed ? null : this.props.children;
			}
		}

		function guard(Component) {
			function Guarded(props) {
				return h(SlotBoundary, null, h(Component, props));
			}
			Guarded.displayName = `Guarded(${Component.name || "Slot"})`;
			return Guarded;
		}

		// ---------------------------------------------------------------- 换人：小条 / 浮层

		const dockStyles = {
			dock: { display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", flexWrap: "wrap" },
			dot: { width: "6px", height: "6px", borderRadius: "999px", background: "var(--dsw-alias-state-business-primary, #4b7bec)", flex: "0 0 auto" },
			dotOff: { width: "6px", height: "6px", borderRadius: "999px", background: "var(--dsw-alias-border-l2, rgba(127,127,127,0.5))", flex: "0 0 auto" },
			nameButton: { font: "inherit", fontSize: "12px", fontWeight: 600, padding: "2px 4px", borderRadius: "6px", border: "1px solid transparent", background: "transparent", color: "var(--dsw-alias-label-primary, inherit)", cursor: "pointer" },
			nameText: { fontSize: "12px", fontWeight: 600, color: "var(--dsw-alias-label-primary, inherit)" },
			muted: { fontSize: "12px", opacity: 0.72 },
			scopeGroup: { display: "flex", alignItems: "center", gap: "2px", marginLeft: "2px" },
			scopeChip: { font: "inherit", fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", cursor: "pointer", opacity: 0.75 },
			scopeChipActive: { font: "inherit", fontSize: "11px", padding: "1px 6px", borderRadius: "999px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "transparent", color: "var(--dsw-alias-state-business-primary, #4b7bec)", cursor: "pointer", fontWeight: 600, opacity: 1 },
			failure: { fontSize: "11px", color: "#d05555", maxWidth: "260px" },
			backdrop: { position: "fixed", inset: "0", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px", background: "rgba(0, 0, 0, 0.35)" },
			panel: { width: "min(440px, 100%)", maxHeight: "min(70vh, 560px)", overflowY: "auto", padding: "14px", borderRadius: "14px", background: "var(--dsw-alias-bg-layer, var(--dsh-surface, #fff))", color: "var(--dsw-alias-label-primary, var(--dsh-text, #111))", boxShadow: "0 12px 40px rgba(0, 0, 0, 0.28)", display: "flex", flexDirection: "column", gap: "8px", boxSizing: "border-box" },
			panelHead: { display: "flex", alignItems: "center", gap: "8px", justifyContent: "space-between" },
			heading: { margin: 0, fontSize: "13px", fontWeight: 600 },
			search: { width: "100%", padding: "7px 9px", borderRadius: "8px", border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.35))", background: "transparent", color: "inherit", fontSize: "13px", boxSizing: "border-box" },
			groupLabel: { fontSize: "11px", opacity: 0.6, margin: "2px 0 0" },
			list: { display: "flex", flexDirection: "column", gap: "4px" },
			item: { font: "inherit", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", textAlign: "left", padding: "7px 10px", borderRadius: "8px", border: "1px solid transparent", background: "transparent", color: "inherit", cursor: "pointer" },
			itemActive: { font: "inherit", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "2px", textAlign: "left", padding: "7px 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "transparent", color: "inherit", cursor: "pointer" },
			itemTitle: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" },
			itemName: { fontSize: "13px", fontWeight: 600 },
			badge: { fontSize: "10.5px", padding: "0 5px", borderRadius: "999px", border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.4))", opacity: 0.85 },
			itemSummary: { fontSize: "11.5px", opacity: 0.7, lineHeight: 1.5 },
			offItem: { font: "inherit", textAlign: "left", padding: "7px 10px", borderRadius: "8px", border: "1px dashed var(--dsw-alias-border-l2, rgba(127,127,127,0.45))", background: "transparent", color: "inherit", cursor: "pointer", fontSize: "12.5px" },
			footer: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", fontSize: "11px", opacity: 0.72 },
			error: { margin: 0, fontSize: "11.5px", color: "#d05555" },
			recBox: { display: "flex", flexDirection: "column", gap: "3px", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "color-mix(in srgb, var(--dsw-alias-state-business-primary, #4b7bec) 7%, transparent)" },
			recTitle: { margin: 0, fontSize: "12.5px", fontWeight: 600 },
			recWhy: { margin: 0, fontSize: "11px", opacity: 0.78, lineHeight: 1.5 },
			recNote: { margin: 0, fontSize: "11.5px", opacity: 0.8, lineHeight: 1.5 },
			recUse: { font: "inherit", fontSize: "11.5px", padding: "2px 9px", borderRadius: "999px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "transparent", color: "var(--dsw-alias-state-business-primary, #4b7bec)", cursor: "pointer", fontWeight: 600 },
			adviceCard: { font: "inherit", display: "inline-flex", alignItems: "center", gap: "6px", padding: "2px 8px", borderRadius: "8px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "color-mix(in srgb, var(--dsw-alias-state-business-primary, #4b7bec) 8%, transparent)", color: "inherit", cursor: "pointer", fontSize: "11.5px" },
			adviceTag: { fontSize: "10.5px", opacity: 0.75 },
			adviceName: { fontSize: "11.5px", fontWeight: 600, color: "var(--dsw-alias-state-business-primary, #4b7bec)" },
		};

		/**
		 * 小条与浮层之间的极简 store：小条只负责「打开并交底」，浮层负责渲染与提交。
		 * 两边不互相 import 状态，插槽重渲染时也不会互相踩。
		 */
		const pickerStore = {
			state: { open: false, sessionId: "", cwd: undefined, scope: "session", value: null, draft: "", onUpdated: null },
			listeners: new Set(),
			get() {
				return pickerStore.state;
			},
			set(patch) {
				pickerStore.state = { ...pickerStore.state, ...patch };
				for (const listener of [...pickerStore.listeners]) {
					try {
						listener();
					} catch {
						/* 单个订阅者出错不影响其余 */
					}
				}
			},
			subscribe(listener) {
				pickerStore.listeners.add(listener);
				return () => pickerStore.listeners.delete(listener);
			},
		};

		/** GET /status（带 sessionId / cwd，宿主会算好「这一句到底用谁」）。 */
		function fetchStatus(sessionId, cwd) {
			const params = [];
			if (typeof sessionId === "string" && sessionId.length > 0) params.push(`sessionId=${encodeURIComponent(sessionId)}`);
			if (typeof cwd === "string" && cwd.length > 0) params.push(`cwd=${encodeURIComponent(cwd)}`);
			return call(`/status${params.length > 0 ? `?${params.join("&")}` : ""}`);
		}

		/**
		 * 宿主的业务错误是「HTTP 200 + value.ok === false」（路由层只把抛错变成 500）。
		 * 这里必须自己判，否则「选人失败」会被当成成功：界面刷新一下、什么都没变，用户只会觉得点不动。
		 */
		function expectOk(value, fallback) {
			if (value && value.ok === false) throw new Error(value.error || fallback || "操作失败");
			return value;
		}

		/** POST /mutate：改某一档的选择（scope = session | workspace | global）。 */
		function mutateScope(payload) {
			return call("/mutate", payload).then((value) => expectOk(value, "换人失败"));
		}

		/** 从插槽 props 里取工作目录：DSH 自己的 ConversationContent 也是这么取的。 */
		function useCwdOf(props, sessionId) {
			const useSessions = props && props.useSessions;
			if (typeof useSessions !== "function") return undefined;
			const selected = useSessions((snapshot) => {
				const entry = sessionId.length > 0 && snapshot && snapshot.byId ? snapshot.byId[sessionId] : undefined;
				return entry && typeof entry.cwd === "string" && entry.cwd.length > 0 ? entry.cwd : undefined;
			});
			return typeof selected === "string" && selected.length > 0 ? selected : undefined;
		}

		const SCOPE_LABELS = { session: "会话", workspace: "工作区", global: "全局" };

		/** 宿主如果给了输入框草稿，就拿它当「帮我挑一个」的问题；没给就留空，别硬猜。 */
		function draftOf(props) {
			const raw = props && (props.draft ?? props.inputText);
			if (typeof raw === "string") return raw;
			if (raw && typeof raw.text === "string") return raw.text;
			return "";
		}

		function matchesQuery(persona, query) {
			const needle = String(query || "").trim().toLowerCase();
			if (needle.length === 0) return true;
			const haystack = [persona.name, persona.id, ...listOf(persona.tags), ...listOf(persona.scenarios)].join(" ").toLowerCase();
			return haystack.includes(needle);
		}

		/** 把 /recommend 的返回压成浮层要的一句结论：有匹配给人物，没匹配给固定文案。 */
		function recFrom(result) {
			const best = result && result.best;
			const matched = Boolean(result && result.matched !== false && best);
			return {
				status: "ready",
				matched,
				best: matched ? best : null,
				alternatives: listOf(result && result.alternatives).slice(0, 2),
				note: (result && result.noneReason) || "暂时人物库中没有符合的人物推荐",
			};
		}

		/** 居中浮层：搜索 + ↑↓/Enter/Esc + 自带/生成分组 + 「不启用人设」终止符。 */
		function PersonaPickerOverlay() {
			const [state, setState] = React.useState(pickerStore.get());
			const [query, setQuery] = React.useState("");
			const [cursor, setCursor] = React.useState(0);
			const [busy, setBusy] = React.useState(false);
			const [failure, setFailure] = React.useState(null);
			const [askOpen, setAskOpen] = React.useState(false);
			const [askText, setAskText] = React.useState("");
			const [rec, setRec] = React.useState({ status: "idle", matched: true, best: null, alternatives: [], note: "" });

			/**
			 * 每次打开浮层：先按当前草稿自动推荐一次。
			 * 有匹配 → 推荐置顶；没匹配 → 第一行写死「暂时人物库中没有符合的人物推荐」，
			 * 让用户立刻知道「不是坏了，是库里确实没有」。
			 */
			React.useEffect(() => pickerStore.subscribe(() => {
				const next = pickerStore.get();
				setState(next);
				if (!next.open) return;
				const draft = typeof next.draft === "string" ? next.draft.trim() : "";
				setQuery("");
				setCursor(0);
				setFailure(null);
				setAskOpen(false);
				setAskText(draft);
				setRec({ status: draft.length >= 4 ? "loading" : "idle", matched: true, best: null, alternatives: [], note: "" });
				if (draft.length >= 4) {
					call("/recommend", { question: draft, context: "", topN: 3 })
						.then((result) => setRec(recFrom(result)))
						.catch(() => setRec({ status: "ready", matched: false, best: null, alternatives: [], note: "推荐接口暂时不可用，先手动选一个" }));
				}
			}), []);

			const value = state.value;
			const personas = listOf(value && value.personas);
			const filtered = personas.filter((persona) => matchesQuery(persona, query));
			const bundled = filtered.filter((persona) => persona.kind === "bundled");
			const generated = filtered.filter((persona) => persona.kind !== "bundled");
			const offLabel = state.scope === "workspace" ? "此工作区不启用人设" : state.scope === "global" ? "不启用人设（全局）" : "此会话不启用人设";

			React.useEffect(() => {
				setCursor((current) => Math.min(current, filtered.length));
			}, [filtered.length]);

			if (state.open !== true || !value) return null;

			const commit = (id, reason) => {
				setBusy(true);
				setFailure(null);
				mutateScope({ scope: state.scope, id, sessionId: state.sessionId, cwd: state.cwd, reason })
					.then((result) => {
						setBusy(false);
						pickerStore.set({ open: false });
						if (typeof state.onUpdated === "function") state.onUpdated(result);
						// 浮层选人也广播给设置页/侧栏：别让两个入口显示不同的人。
						librarySync.emit({
							source: null,
							selectedId: id,
							message: id === null ? "已关闭人设" : `已换人（${SCOPE_LABELS[state.scope] || state.scope}）`,
						});
					})
					.catch((error) => {
						setBusy(false);
						setFailure(error && error.message ? error.message : String(error));
					});
			};

			const runRecommend = () => {
				const question = askText.trim();
				if (question.length === 0) {
					setFailure("先写一句这次要回答的问题");
					return;
				}
				setBusy(true);
				call("/recommend", { question, context: "", topN: 3 })
					.then((result) => {
						setBusy(false);
						setFailure(null);
						setRec(recFrom(result));
					})
					.catch((error) => {
						setBusy(false);
						setFailure(error && error.message ? error.message : String(error));
					});
			};

			// rows 与下面的 body 必须同构：0 号永远是「不启用人设」，1 号起是过滤后的人物。
			const rows = [{ kind: "off" }];
			bundled.forEach((persona) => rows.push({ kind: "persona", persona }));
			generated.forEach((persona) => rows.push({ kind: "persona", persona }));
			const safeCursor = Math.max(0, Math.min(cursor, rows.length - 1));

			const onKeyDown = (event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					pickerStore.set({ open: false });
					return;
				}
				if (event.key === "ArrowDown") {
					event.preventDefault();
					setCursor((current) => Math.min(current + 1, rows.length - 1));
					return;
				}
				if (event.key === "ArrowUp") {
					event.preventDefault();
					setCursor((current) => Math.max(current - 1, 0));
					return;
				}
				if (event.key === "Enter") {
					event.preventDefault();
					const row = rows[safeCursor];
					if (!row) return;
					if (row.kind === "off") commit(null, "浮层里选择「不启用人设」");
					else commit(row.persona.id, "浮层里手动换人");
				}
			};

			const renderPersona = (persona, index) => {
				const active = cursor === index;
				const isCurrent = value.effective && value.effective.id === persona.id;
				return h(
					"button",
					{
						key: persona.id,
						style: active ? dockStyles.itemActive : dockStyles.item,
						onMouseEnter: () => setCursor(index),
						disabled: busy,
						onClick: () => commit(persona.id, "浮层里手动换人"),
					},
					h(
						"span",
						{ style: dockStyles.itemTitle },
						h("span", { style: dockStyles.itemName }, persona.name || persona.id),
						h("span", { style: dockStyles.badge }, persona.kind === "bundled" ? "自带" : "生成"),
						isCurrent ? h("span", { style: dockStyles.badge }, "当前") : null,
						listOf(persona.tags).slice(0, 2).map((tag, tagIndex) => h("span", { key: `t${tagIndex}`, style: dockStyles.badge }, tag)),
					),
					persona.summary ? h("span", { style: dockStyles.itemSummary }, persona.summary) : null,
				);
			};

			const body = [];
			body.push(
				h(
					"button",
					{
						key: "off",
						style: { ...dockerOffStyle(safeCursor === 0), opacity: busy ? 0.6 : 1 },
						onMouseEnter: () => setCursor(0),
						onClick: () => commit(null, "浮层里选择「不启用人设」"),
					},
					`○ ${offLabel}`,
				),
			);
			let index = 1;
			if (bundled.length > 0) {
				body.push(h("p", { key: "gb", style: dockStyles.groupLabel }, `自带（${bundled.length}）`));
				bundled.forEach((persona) => {
					body.push(renderPersona(persona, index));
					index += 1;
				});
			}
			if (generated.length > 0) {
				body.push(h("p", { key: "gg", style: dockStyles.groupLabel }, `生成（${generated.length}）`));
				generated.forEach((persona) => {
					body.push(renderPersona(persona, index));
					index += 1;
				});
			}
			if (filtered.length === 0) {
				body.push(h("p", { key: "empty", style: dockStyles.muted }, "没有匹配的人物：换个关键词，或在设置页里让女娲造一个新人物"));
			}

			/*
			 * 推荐区（列表第一行）：
			 * - 有草稿就自动推荐；命中 → 「✨ 推荐：X」+ 理由 + 一键启用 + 至多两个备选；
			 * - 没命中 → 第一行明确写「暂时人物库中没有符合的人物推荐」，不做兜底硬凑；
			 * - 没草稿 → 提示先写一句话。
			 */
			const recBlock = (() => {
				if (rec.status === "loading") return h("p", { key: "rec", style: dockStyles.recNote }, "✨ 正在按你输入的内容挑人物…");
				if (rec.status === "ready" && rec.matched && rec.best) {
					const best = rec.best;
					const why = listOf(best.reasons).slice(0, 2);
					return h(
						"div",
						{ key: "rec", style: dockStyles.recBox },
						h("p", { style: dockStyles.recTitle }, `✨ 推荐：${best.name || best.id}${best.confidenceLabel ? `（${best.confidenceLabel}）` : ""}`),
						why.map((reason, reasonIndex) => h("p", { key: `w${reasonIndex}`, style: dockStyles.recWhy }, reason)),
						h(
							"div",
							{ style: dockStyles.footer },
							h("button", { style: dockStyles.recUse, disabled: busy, onClick: () => commit(best.id, "浮层里使用推荐人物") }, `用 ${best.name || best.id} 回答`),
							rec.alternatives.length > 0
								? h("span", { style: dockStyles.muted }, `备选：${rec.alternatives.map((alt) => alt.name || alt.id).join(" / ")}（直接在下面列表里点）`)
								: null,
						),
					);
				}
				if (rec.status === "ready" || rec.status === "error") {
					return h("p", { key: "rec", style: dockStyles.recNote }, rec.status === "error" ? rec.note : "暂时人物库中没有符合的人物推荐");
				}
				return h("p", { key: "rec", style: dockStyles.recNote }, "先在上面写一句这次要回答的问题，打开浮层时会自动推荐人选");
			})();

			return h(
				"div",
				{
					style: dockStyles.backdrop,
					onClick: (event) => {
						if (event.target === event.currentTarget) pickerStore.set({ open: false });
					},
				},
				h(
					"div",
					{ style: dockStyles.panel, role: "dialog", "aria-modal": "true", "aria-label": "选择这一轮用哪个人物" },
					h(
						"div",
						{ style: dockStyles.panelHead },
						h("h3", { style: dockStyles.heading }, "这一轮用谁回答？"),
						h("span", { style: dockStyles.muted }, `生效范围：${SCOPE_LABELS[state.scope] || "会话"}`),
					),
					h("input", {
						style: dockStyles.search,
						autoFocus: true,
						value: query,
						"aria-label": "搜索人物",
						placeholder: "搜索：彭 / 硬件 / buffett…（↑↓ 选，Enter 确认，Esc 关闭）",
						onChange: (event) => {
							setQuery(event.target.value);
							setCursor(0);
						},
						onKeyDown,
					}),
					recBlock,
					askOpen
						? h(
								"div",
								{ style: { display: "flex", flexDirection: "column", gap: "6px" } },
								h("textarea", {
									style: { ...dockStyles.search, minHeight: "54px", resize: "vertical" },
									value: askText,
									placeholder: "描述这次要回答的问题，让库里的人物帮你挑一个（可选）",
									onChange: (event) => setAskText(event.target.value),
								}),
								h(
									"div",
									{ style: dockStyles.footer },
									h("button", { style: dockStyles.scopeChip, disabled: busy, onClick: runRecommend }, busy ? "推荐中…" : "按这段话推荐"),
									h("span", null, "推荐会出现在列表第一行；没有合适的人选会直接告诉你，不会硬凑"),
								),
							)
						: null,
					h("div", { style: dockStyles.list }, body),
					failure ? h("p", { style: dockStyles.error }, failure) : null,
					h(
						"div",
						{ style: dockStyles.footer },
						h("span", null, "Enter 确认 · Esc 关闭 · 选择立刻生效，下一句话就是这个人"),
						h("button", { style: dockStyles.scopeChip, onClick: () => setAskOpen((open) => !open) }, askOpen ? "收起推荐" : "不知道用谁？"),
					),
				),
			);
		}

		function dockerOffStyle(active) {
			return active
				? { ...dockStyles.offItem, borderStyle: "solid", borderColor: "var(--dsw-alias-state-business-primary, #4b7bec)", color: "var(--dsw-alias-state-business-primary, #4b7bec)" }
				: dockStyles.offItem;
		}

		/** 输入框上方的小条：显示「这一句对谁讲」，点名字开浮层，右侧三档范围。 */
		function PersonaDock(props) {
			const sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";
			const cwd = useCwdOf(props, sessionId);
			// 插槽契约：composer.dock 是 session scope，宿主给 useInput（SnapshotSelectorHook<InputState>）。
			// 有它就能实时读输入框草稿，做「打完字自动推荐」；没有就退回 props 里的静态草稿。
			const useInput = props && props.useInput;
			const liveDraft = typeof useInput === "function"
				? useInput((snapshot) => (snapshot && typeof snapshot.draft === "string" ? snapshot.draft : ""))
				: draftOf(props);
			const draft = typeof liveDraft === "string" ? liveDraft : "";
			const [state, setState] = React.useState({ status: "loading", value: null });
			const [failure, setFailure] = React.useState(null);
			const [target, setTarget] = React.useState("session");
			const [advice, setAdvice] = React.useState(null);
			const [selecting, setSelecting] = React.useState(false);

			const load = React.useCallback(() => {
				fetchStatus(sessionId, cwd)
					.then((next) => {
						setState({ status: "ready", value: next });
						if (next && (next.mode === "workspace" || next.mode === "global" || next.mode === "session")) setTarget(next.mode);
						setFailure(null);
					})
					.catch((error) => {
						setState({ status: "error", value: null });
						setFailure(error && error.message ? error.message : String(error));
					});
			}, [cwd, sessionId]);

			React.useEffect(() => {
				load();
			}, [load]);

			/*
			 * 自动推荐：默认对话开始没有人设 → 用户往输入框里打字 → 停顿 500ms 后拿草稿问一次 /recommend，
			 * 命中就在小条右侧亮一枚「✨ 推荐：X」；没命中就什么都不显示（真推荐在浮层第一行摊开）。
			 * 已经有人设、或草稿太短（<4 字）时不打扰。
			 */
			React.useEffect(() => {
				const effective = state.value && state.value.effective;
				if (effective || state.status !== "ready") {
					setAdvice(null);
					return undefined;
				}
				const question = draft.trim();
				if (question.length < 4) {
					setAdvice(null);
					return undefined;
				}
				const timer = setTimeout(() => {
					call("/recommend", { question, context: "", topN: 1 })
						.then((result) => {
							const rec = recFrom(result);
							setAdvice(rec.matched && rec.best ? rec.best : null);
						})
						.catch(() => setAdvice(null));
				}, 600);
				return () => clearTimeout(timer);
			}, [draft, state]);

			const value = state.value;
			if (state.status === "loading" && !value) return h("div", { style: dockStyles.dock }, h("span", { style: dockStyles.muted }, "人物：读取中…"));
			if (state.status === "error") return h("div", { style: dockStyles.dock }, h("span", { style: dockStyles.failure }, `人物库接口不可用：${failure || "未知原因"}`));
			if (!value) return null;

			const effective = value.effective;
			const off = value.sessionOff === true || (value.off === true && value.mode === target);
			const label = off ? "不启用人设" : effective ? effective.name || effective.id : "未选人物";

			const openPicker = () => {
				pickerStore.set({
					open: true,
					sessionId,
					cwd,
					scope: target,
					value,
					draft,
					onUpdated: () => load(),
				});
			};

			/**
			 * 推荐直接选用（用户要的「单击推荐人物 = 自动选择」）：
			 * 固定写会话档，选完这一句就换人；刷新/重启后仍保持，直到手动换人。
			 */
			const useAdvice = () => {
				if (!advice || selecting) return;
				if (sessionId.length === 0) {
					openPicker();
					return;
				}
				setSelecting(true);
				setFailure(null);
				mutateScope({ scope: "session", id: advice.id, sessionId, cwd, reason: "聊天框推荐直接选用" })
					.then(() => {
						setAdvice(null);
						setTarget("session");
						librarySync.emit({ source: null, message: `已选用「${advice.name || advice.id}」` });
						load();
					})
					.catch((error) => setFailure(error && error.message ? error.message : String(error)))
					.finally(() => setSelecting(false));
			};

			const setScope = (scope) => {
				setTarget(scope);
				pickerStore.set({ scope });
				// 点范围 = 把「现在这个人」挪到这一档：清掉更窄的档，否则窄档会一直盖住它，
				// 用户只看到高亮没变、以为按钮坏了。（清档 ≠ 写终止符：清档会回落，终止符不会。）
				if (!effective) return;
				if (value.mode === scope) return;
				setFailure(null);
				const narrower = scope === "global" ? ["session", "workspace"] : scope === "workspace" ? ["session"] : [];
				const cleared = narrower.reduce(
					(chain, tier) =>
						chain.then(() =>
							// 清不掉的档（比如工作区档缺 cwd）不算失败：主角还是把当前人物写到目标档。
							mutateScope({ scope: tier, clear: true, sessionId, cwd }).catch(() => undefined),
						),
					Promise.resolve(),
				);
				cleared
					.then(() =>
						mutateScope({ scope, id: effective.id, sessionId, cwd, reason: `小条上把范围切到${SCOPE_LABELS[scope] || scope}` }),
					)
					.then(() => load())
					.catch((error) => setFailure(error && error.message ? error.message : String(error)));
			};

			return h(
				"div",
				{ style: dockStyles.dock },
				h("span", { style: off ? dockStyles.dotOff : dockStyles.dot }),
				h("button", { style: dockStyles.nameButton, onClick: openPicker, title: "点开换人", "aria-haspopup": "dialog" }, `${label} ▾`),
				// 输入框已经打了字、当前没人设 → 自动推荐；整枚卡片可点，单击即选用（不用再进浮层）。
				advice
					? h(
							"button",
							{
								style: dockStyles.adviceCard,
								onClick: useAdvice,
								disabled: selecting,
								title: `点击直接用「${advice.name || advice.id}」回答（本会话生效）`,
							},
							h("span", { style: dockStyles.adviceTag }, "✨ 建议"),
							h("span", { style: dockStyles.adviceName }, advice.name || advice.id),
							h("span", { style: dockStyles.muted }, selecting ? "选用中…" : "点此选用"),
						)
					: null,
				h(
					"div",
					{ style: dockStyles.scopeGroup },
					["global", "workspace", "session"].map((scope) => {
						// 没有生效人物时，点档位只是「决定下一次选人落到哪」：目标档也要亮，否则看起来点了没反应。
						const highlighted = value.mode === scope || (!effective && target === scope);
						return h(
							"button",
							{
								key: scope,
								style: highlighted ? dockStyles.scopeChipActive : dockStyles.scopeChip,
								onClick: () => setScope(scope),
								title: `选择生效到「${SCOPE_LABELS[scope]}」`,
							},
							SCOPE_LABELS[scope],
						);
					}),
				),
				listOf(value.skipped).length > 0
					? h("span", { style: dockStyles.muted }, `${SCOPE_LABELS[value.skipped[0].scope] || ""}档的人物当前不可用，已临时回落`)
					: null,
				failure ? h("span", { style: dockStyles.failure }, failure) : null,
			);
		}

		/**
		 * 聊天输入框上方的推荐浮层（conversation.input.overlay）：
		 * 用户打字 → 600ms 后按草稿推荐 → 推荐卡片浮在输入框上方；
		 * 单击卡片 = 直接写会话档（本会话生效，直到手动换人）。
		 * 已经有人设时整块返回 null，不打扰用户正在用的角色。
		 */
		function PersonaRecommendOverlay(props) {
			const sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";
			const useInput = props && props.useInput;
			const liveDraft = typeof useInput === "function"
				? useInput((snapshot) => (snapshot && typeof snapshot.draft === "string" ? snapshot.draft : ""))
				: "";
			const draft = typeof liveDraft === "string" ? liveDraft.trim() : "";
			const [value, setValue] = React.useState(null);
			const [advice, setAdvice] = React.useState(null);
			const [failure, setFailure] = React.useState(null);
			const [selecting, setSelecting] = React.useState(false);
			const [nonce, setNonce] = React.useState(0);

			React.useEffect(() => {
				setValue(null);
				setAdvice(null);
				if (sessionId.length === 0) return undefined;
				let alive = true;
				fetchStatus(sessionId)
					.then((next) => {
						if (alive) setValue(next);
					})
					.catch(() => {
						if (alive) setValue(null);
					});
				return () => {
					alive = false;
				};
			}, [sessionId, nonce]);

			React.useEffect(() => {
				if (!value || value.effective || typeof useInput !== "function") {
					setAdvice(null);
					return undefined;
				}
				if (draft.length < 4) {
					setAdvice(null);
					return undefined;
				}
				let alive = true;
				const timer = setTimeout(() => {
					call("/recommend", { question: draft, context: "", topN: 1 })
						.then((result) => {
							if (!alive) return;
							const rec = recFrom(result);
							setAdvice(rec.matched && rec.best ? rec.best : null);
						})
						.catch(() => {
							if (alive) setAdvice(null);
						});
				}, 600);
				return () => {
					alive = false;
					clearTimeout(timer);
				};
			}, [value, draft, useInput]);

			const choose = () => {
				if (!advice || selecting || sessionId.length === 0) return;
				setSelecting(true);
				setFailure(null);
				mutateScope({ scope: "session", id: advice.id, sessionId, reason: "聊天框推荐直接选用" })
					.then(() => {
						setAdvice(null);
						setNonce((current) => current + 1);
						librarySync.emit({ source: null, message: `已选用「${advice.name || advice.id}」` });
					})
					.catch((error) => setFailure(error && error.message ? error.message : String(error)))
					.finally(() => setSelecting(false));
			};

			if (!value || value.effective || !advice) return null;
			return h("div", {
					style: overlayStyles.panel,
					role: "dialog",
					"aria-label": "人物推荐",
					// 卡片在 composer.card 内部：别让点击冒泡到宿主的「工作目录」/聚焦处理。
					onMouseDown: (event) => event.stopPropagation(),
					onPointerDown: (event) => event.stopPropagation(),
					onClick: (event) => event.stopPropagation(),
				},
				h(
					"div",
					{ style: overlayStyles.head },
					h("span", { style: overlayStyles.title }, "✨ 这位人物可能合适"),
					h("span", { style: overlayStyles.muted }, "仅本会话 · 点卡片直接选用"),
				),
				h(
					"button",
					{
						type: "button",
						style: overlayStyles.card,
						onClick: choose,
						disabled: selecting,
						"aria-label": `选用 ${advice.name || advice.id} 回答`,
					},
					h(
						"span",
						{ style: overlayStyles.row },
						h("span", { style: overlayStyles.name }, advice.name || advice.id),
						advice.confidenceLabel ? h("span", { style: overlayStyles.badge }, `置信度 ${advice.confidenceLabel}`) : null,
						h("span", { style: overlayStyles.action }, selecting ? "选用中…" : "点击用 TA 回答"),
					),
					advice.summary ? h("span", { style: overlayStyles.summary }, advice.summary) : null,
					listOf(advice.reasons).slice(0, 2).map((reason, index) => h("span", { key: `r${index}`, style: overlayStyles.reason }, `· ${reason}`)),
				),
				failure ? h("p", { style: overlayStyles.error }, failure) : null,
			);
		}

		const overlayStyles = {
			panel: {
				position: "absolute",
				left: 0,
				right: 0,
				bottom: "100%",
				marginBottom: "8px",
				zIndex: 30,
				display: "flex",
				flexDirection: "column",
				gap: "6px",
				padding: "10px",
				borderRadius: "12px",
				border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.35))",
				background: "var(--dsw-alias-bg-layer, var(--dsh-surface, #fff))",
				color: "var(--dsw-alias-label-primary, inherit)",
				boxShadow: "0 10px 30px rgba(0, 0, 0, 0.18)",
				boxSizing: "border-box",
			},
			head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" },
			title: { fontSize: "11.5px", fontWeight: 600 },
			muted: { fontSize: "10.5px", opacity: 0.7 },
			card: { font: "inherit", display: "flex", flexDirection: "column", alignItems: "stretch", gap: "2px", textAlign: "left", padding: "7px 9px", borderRadius: "9px", border: "1px solid var(--dsw-alias-state-business-primary, #4b7bec)", background: "color-mix(in srgb, var(--dsw-alias-state-business-primary, #4b7bec) 7%, transparent)", color: "inherit", cursor: "pointer" },
			row: { display: "flex", alignItems: "center", gap: "7px", flexWrap: "wrap" },
			name: { fontSize: "13px", fontWeight: 600 },
			badge: { fontSize: "10.5px", padding: "0 5px", borderRadius: "999px", border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.4))", opacity: 0.8 },
			action: { marginLeft: "auto", fontSize: "11px", color: "var(--dsw-alias-state-business-primary, #4b7bec)", fontWeight: 600 },
			summary: { fontSize: "11px", opacity: 0.78, lineHeight: 1.5 },
			reason: { fontSize: "10.5px", opacity: 0.68, lineHeight: 1.45 },
			error: { margin: 0, fontSize: "11px", color: "#d05555" },
		};

		/** 新会话起始页：跟「工作目录」并排的一颗 chip，选完顺手切到会话档。 */
		function PersonaHeroChip(props) {
			const sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";
			const cwd = useCwdOf(props, sessionId);
			const [value, setValue] = React.useState(null);
			const load = React.useCallback(() => {
				fetchStatus(sessionId, cwd).then(setValue).catch(() => setValue(null));
			}, [cwd, sessionId]);
			React.useEffect(() => {
				load();
			}, [load]);
			if (!value) return null;
			const effective = value.effective;
			const label = effective ? effective.name || effective.id : "选个人物";
			return h(
				"button",
				{
					style: { ...dockStyles.scopeChip, fontSize: "12px", padding: "3px 9px", opacity: 1 },
					onClick: () =>
						pickerStore.set({
							open: true,
							sessionId,
							cwd,
							// 起始页选人一律落到会话档，否则会被全局/工作区档直接盖掉，表现为「点了没反应」。
							scope: "session",
							value,
							onUpdated: () => load(),
						}),
					title: "选这一轮用哪个人物",
					"aria-haspopup": "dialog",
				},
				`人物：${label} ▾`,
			);
		}

		/** 侧栏图标：一个人形剪影，与「人物库」语义一致。 */
		function SidebarIcon(props) {
			const size = (props && props.size) || 18;
			return h(
				"svg",
				{ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" },
				h("circle", { cx: 12, cy: 8.2, r: 3.2 }),
				h("path", { d: "M5.6 19.2c.8-3.2 3.3-5 6.4-5s5.6 1.8 6.4 5" }),
			);
		}

		/** 侧栏主面板：直接复用设置页那一块，外面补一层滚动留白。 */
		function LibraryPanel() {
			return h("div", { style: { height: "100%", overflowY: "auto", padding: "18px 22px", boxSizing: "border-box" } }, h(MyPersonasSection));
		}

		/** 需要的客户端服务：slot 注册表。 */
		const inject = ["slots"];

		/** 每个席位都单独 try/catch：一个宿主版本没有这个插槽，不能让其余席位一起消失。 */
		function registerSlot(ctx, slot, entry, Component) {
			try {
				ctx.slots.inject(slot, () => ctx.slots.register(entry, Component));
			} catch (error) {
				if (typeof console !== "undefined" && console.warn) console.warn(`[dsh-nuwa-personas] 插槽 ${slot} 注册失败（跳过）：`, error);
			}
		}

		function apply(ctx) {
			// 侧栏「人物库」：点图标在主区域打开人物库面板（与 guizang 等插件同一套插槽）。
			registerSlot(
				ctx,
				"sidebar.panellist",
				{ name: "sidebar.panellist", id: SECTION_ID, order: 7, label: () => "人物库" },
				SidebarIcon,
			);
			registerSlot(
				ctx,
				"main",
				{ name: "main", key: SECTION_ID },
				guard(LibraryPanel),
			);
			registerSlot(
				ctx,
				"settings.section",
				{ name: "settings.section", id: SECTION_ID, order: 26, label: () => "女娲人物库" },
				guard(MyPersonasSection),
			);
			registerSlot(
				ctx,
				"conversation.composer.dock",
				{ name: "conversation.composer.dock", id: `${SECTION_ID}-dock`, order: 12 },
				guard(PersonaDock),
			);
			// 聊天输入框上方的推荐卡片：打字即推荐，单击卡片直接选用。
			registerSlot(
				ctx,
				"conversation.input.overlay",
				{ name: "conversation.input.overlay", id: `${SECTION_ID}-recommend`, order: 12 },
				guard(PersonaRecommendOverlay),
			);
			registerSlot(
				ctx,
				"shell.overlay",
				{ name: "shell.overlay", id: `${SECTION_ID}-picker`, order: 12 },
				guard(PersonaPickerOverlay),
			);
			registerSlot(
				ctx,
				"conversation.hero.options",
				{ name: "conversation.hero.options", id: `${SECTION_ID}-hero`, order: 12 },
				guard(PersonaHeroChip),
			);
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.NS = "nuwaPersonas";
		exports.SECTION_ID = SECTION_ID;
		exports.MyPersonasSection = MyPersonasSection;
		exports.PersonaDock = PersonaDock;
		exports.PersonaRecommendOverlay = PersonaRecommendOverlay;
		exports.PersonaPickerOverlay = PersonaPickerOverlay;
		exports.PersonaHeroChip = PersonaHeroChip;
		// 只为测试留的口子：浏览器端其它模块不需要它，但浮层渲染要靠外部先塞一份 state。
		exports.pickerStore = pickerStore;
		return module.exports;
	},
});
/**
 * dsh-provider-toggle — browser half.
 *
 * Two jobs:
 *   1. Render a green/red enable switch on every provider row of
 *      Settings -> Models, through the `settings.models.provider-card`
 *      keyed slot (the owner dispatches it with `entryKey = settingsNs`).
 *   2. Keep disabled providers out of the model picker by filtering the
 *      per-session model directory (`ctx.modelDirectories`) — the only
 *      filterable seam, since the Host catalog build has no filter hook.
 *
 * Disabled state lives in `localStorage` under one key, so it needs no
 * Host endpoint and survives restarts. Every installed patch delegates to
 * the original implementation and tolerates an unexpected shape.
 *
 * Why the filter hangs off the per-session directories and not the shared
 * catalog: the catalog snapshot carries no session context, so filtering
 * there can only guess a `current` from the app default — which would drop
 * the model a session is actively using. The per-session funnel does know
 * its own `current`, so the filter is applied after it runs.
 */
window.__ModuleLoader__.load({
	id: "dsh-provider-toggle",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");

		/* ---------------------------------------------------------------- *
		 * Package-owned stylesheet (self-prefixed classes: the host's own  *
		 * CSS-module hashes change between DSH releases and must never be  *
		 * used as selectors)                                               *
		 * ---------------------------------------------------------------- */

		const CSS_ID = "dsh-provider-toggle";
		if (typeof document !== "undefined" && document.querySelector(`style[data-plugin-css="${CSS_ID}"]`) === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = CSS_ID;
			tag.dataset.pluginCss = CSS_ID;
			tag.textContent = `
      /* The switch is an absolutely positioned island: the slot renders it
         below the row head, and placement moves it up next to the row
         actions so it reads as part of that button cluster. */
      li:has([data-dsh-provider-toggle]) { position: relative; }
      .dpt-anchor {
        position: absolute;
        z-index: 2;
        display: inline-flex;
        align-items: center;
        padding: 4px;
        border: 0;
        border-radius: 999px;
        background: transparent;
        cursor: pointer;
        transition: background .16s ease;
      }
      .dpt-anchor:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, .14)); }
      .dpt-anchor:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--dsw-alias-state-business-primary, #3b82f6); }
      .dpt-track {
        position: relative;
        display: block;
        width: 34px;
        height: 20px;
        border-radius: 999px;
        background: rgba(128, 128, 128, .45);
        background: color-mix(in srgb, var(--dpt-off, #8b8d98) 55%, transparent);
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .08);
        transition: background .18s ease;
      }
      .dpt-trackOn {
        background: var(--dpt-on, #30a46c);
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .08), 0 0 0 3px rgba(48, 163, 108, .12);
      }
      .dpt-knob {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, .28);
        transition: transform .18s cubic-bezier(.34, 1.3, .64, 1);
      }
      .dpt-trackOn .dpt-knob { transform: translateX(14px); }
      li:has([data-dsh-provider-toggle]) [class*="rowName"] { transition: opacity .16s ease; }
      li:has([data-dsh-provider-toggle][data-dsh-provider-enabled="false"]) [class*="rowName"] { opacity: .55; }
        `;
			document.head.appendChild(tag);
		}

		/* ---------------------------------------------------------------- *
		 * Disabled-provider state                                          *
		 * ---------------------------------------------------------------- */

		const STORAGE_KEY = "dsh-provider-toggle:disabled-providers";

		function readDisabled() {
			try {
				const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
				if (typeof raw !== "string" || raw === "") return [];
				const parsed = JSON.parse(raw);
				if (!Array.isArray(parsed)) return [];
				return parsed.filter((value) => typeof value === "string" && value !== "");
			} catch (_unreadable) {
				return [];
			}
		}

		function writeDisabled(list) {
			try {
				globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(list));
			} catch (_unwritable) {}
		}

		/* Every provider gets a switch, including the signed-in account row:
		 * the settings card is rendered from the provider directory, not from
		 * the model catalog, so hiding its group never removes the card that
		 * carries the switch. */
		const disabledProviders = new Set(readDisabled());
		const listeners = new Set();
		/** The live `ctx.modelDirectories` service, once apply() has run. */
		let directoriesService;

		function subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}

		function isProviderEnabled(provider) {
			return typeof provider !== "string" || provider === "" ? true : !disabledProviders.has(provider);
		}

		/* ---------------------------------------------------------------- *
		 * Group filtering. Same semantics as the reference compat layer:   *
		 * drop the whole provider group, but never hide the model a        *
		 * session is currently using.                                      *
		 * ---------------------------------------------------------------- */

		function filterGroups(groups, current) {
			if (!Array.isArray(groups) || disabledProviders.size === 0) return groups;
			const kept = [];
			let changed = false;
			for (const group of groups) {
				if (group === null || typeof group !== "object" || !disabledProviders.has(group.id)) {
					kept.push(group);
					continue;
				}
				const models = Array.isArray(group.models) ? group.models : [];
				const retained = models.filter(
					(model) =>
						current !== null &&
						current !== undefined &&
						current.provider === group.id &&
						current.model === model.id
				);
				changed = true;
				if (retained.length > 0) kept.push({ ...group, models: retained });
			}
			return changed ? kept : groups;
		}

		/** Filter a settled directory store in place. `store.update` is immer
		 *  based, so a mutated draft is what actually commits. */
		function patchStore(store) {
			if (store === null || store === undefined || typeof store.update !== "function") return;
			try {
				store.update((draft) => {
					const groups = filterGroups(draft.groups, draft.current);
					if (groups !== draft.groups) draft.groups = groups;
				});
			} catch (_patchFailure) {}
		}

		/* ---------------------------------------------------------------- *
		 * Directory wrapping (installed once; each wrapper delegates)       *
		 * ---------------------------------------------------------------- */

		const FILTER_MARK = Symbol.for("dsh-provider-toggle/model-directory-filter");
		const DIRECTORY_MARK = Symbol.for("dsh-provider-toggle/model-directory-instance");
		const restores = [];

		/** Live per-session directories. The service exposes them as
		 *  `live.directories`, a `WeakMapWithValues` whose `values` is a Set
		 *  property — but a plain Set/Map works too (there `.values` is a
		 *  method), so accept both rather than silently iterating nothing. */
		function liveDirectories(directories) {
			const container = directories?.live?.directories;
			if (container === undefined || container === null) return [];
			const source = typeof container.values === "function" ? container : container.values;
			if (source === undefined || source === null) return [];
			try {
				/* A plain Map spreads to [key, value] pairs, so unwrap it. */
				if (typeof source.entries === "function" && typeof source.values === "function") {
					return [...source.values()];
				}
				return [...source];
			} catch (_uniterable) {
				return [];
			}
		}

		function wrapDirectory(directory) {
			if (directory === null || typeof directory !== "object") return directory;
			if (directory[DIRECTORY_MARK] === true) return directory;
			directory[DIRECTORY_MARK] = true;

			/* The funnel every state change goes through: selection, load,
			 * catalog subscription, reconnect. Filtering right after it runs
			 * is what keeps the picker honest, including for a session whose
			 * current model belongs to a provider that was just disabled. */
			if (typeof directory.syncInputs === "function") {
				const originalSyncInputs = directory.syncInputs;
				directory.syncInputs = function (...args) {
					const result = originalSyncInputs.apply(this, args);
					patchStore(this?.store);
					return result;
				};
				restores.push(() => {
					directory.syncInputs = originalSyncInputs;
				});
			}

			/* Belt and braces: filter the value `load()` hands back, so a
			 * consumer that reads the return value directly is covered even
			 * if the funnel is renamed in a future release. */
			if (typeof directory.load === "function") {
				const originalLoad = directory.load;
				directory.load = function (...args) {
					const store = this?.store;
					const settle = (value) => {
						if (value === null || typeof value !== "object" || !Array.isArray(value.groups)) return value;
						const groups = filterGroups(value.groups, value.current);
						if (groups === value.groups) return value;
						patchStore(store);
						return { ...value, groups };
					};
					const result = originalLoad.apply(this, args);
					return result !== null && typeof result === "object" && typeof result.then === "function" ? result.then(settle) : settle(result);
				};
				restores.push(() => {
					directory.load = originalLoad;
				});
			}

			/* A directory that already settled before we wrapped it. */
			patchStore(directory.store);
			return directory;
		}

		function installDirectoryFilter(directories) {
			if (directories === null || typeof directories !== "object") return;
			if (directories[FILTER_MARK] === true) return;

			if (typeof directories.directoryFor === "function") {
				const originalDirectoryFor = directories.directoryFor;
				directories.directoryFor = function (...args) {
					return wrapDirectory(originalDirectoryFor.apply(this, args));
				};
				restores.push(() => {
					directories.directoryFor = originalDirectoryFor;
				});
			}

			/* Directories created before apply() ran. */
			for (const directory of liveDirectories(directories)) wrapDirectory(directory);

			directories[FILTER_MARK] = true;
		}

		function disposeDirectoryFilter(directories) {
			if (directories === null || typeof directories !== "object") return;
			if (directories[FILTER_MARK] !== true) return;
			for (const restore of restores.splice(0)) {
				try {
					restore();
				} catch (_restoreFailure) {}
			}
			try {
				delete directories[FILTER_MARK];
			} catch (_deleteFailure) {}
		}

		/** Re-derive every live directory after a flip. The funnel reads the
		 *  shared catalog snapshot, which we deliberately never filter, so
		 *  re-running it is exactly what restores a re-enabled provider. */
		function refreshDirectories() {
			const directories = directoriesService;
			if (directories === null || directories === undefined) return;
			for (const directory of liveDirectories(directories)) {
				if (directory === null || typeof directory !== "object") continue;
				if (typeof directory.syncInputs === "function") {
					try {
						directory.syncInputs();
						continue;
					} catch (_syncFailure) {}
				}
				patchStore(directory.store);
			}
		}

		/* ---------------------------------------------------------------- *
		 * The switch                                                       *
		 * ---------------------------------------------------------------- */

		/* The DSH shell ships several UI languages, so a language probe can
		 * pick up the shell locale instead of the reader's preference. The
		 * labels are fixed to Chinese so the strip always reads the same. */
		const COPY = {
			rowLabel: "模型选择器",
			on: "已显示",
			off: "已隐藏",
			titleOn: "已显示在「选择模型」列表中，点击隐藏",
			titleOff: "已从「选择模型」列表中隐藏，点击恢复",
		};

		/** Distance between the switch and the left edge of the row actions. */
		const ANCHOR_GAP = 8;
		/** Inset from the card edge when the row has no action cluster to anchor to. */
		const ANCHOR_INSET = 14;

		/* The card that owns this switch. Walking up to the nearest ancestor
		 * that also contains a row name keeps working for the signed-in account
		 * row, whose container is not the same element type as a provider row
		 * and which carries no 编辑 / 删除 cluster to measure against. The walk
		 * stops at the first ancestor holding another provider's switch, so it
		 * can never escape the card and measure the whole provider list. */
		function resolveCard(node) {
			let el = node.parentElement;
			let fallback = null;
			while (el !== null && el !== document.body) {
				if (el.querySelectorAll("[data-dsh-provider-toggle]").length > 1) break;
				fallback = el;
				if (el.querySelector('[class*="rowName"]') !== null) return el;
				el = el.parentElement;
			}
			return fallback;
		}

		function placeAnchor(node) {
			if (node === null || node === undefined) return;
			const card = resolveCard(node);
			if (card === null) return;
			/* The island is positioned against its card, so the card has to be a
			 * containing block even when the shell renders it as a plain div. */
			if (getComputedStyle(card).position === "static") card.style.position = "relative";
			const cardRect = card.getBoundingClientRect();
			if (cardRect.width === 0) return;
			const actions = card.querySelector('[class*="rowActions"]');
			let top;
			let right;
			if (actions !== null && actions.getBoundingClientRect().width > 0) {
				const actionsRect = actions.getBoundingClientRect();
				top = actionsRect.top - cardRect.top + (actionsRect.height - node.offsetHeight) / 2;
				right = cardRect.right - actionsRect.left + ANCHOR_GAP;
			} else {
				top = (cardRect.height - node.offsetHeight) / 2;
				right = ANCHOR_INSET;
			}
			node.style.top = top + "px";
			node.style.right = right + "px";
		}

		function ProviderToggle(props) {
			const entry = props?.provider;
			const providerId = entry?.provider;
			const enabled = React.useSyncExternalStore(
				subscribe,
				() => isProviderEnabled(providerId),
				() => true
			);
			const anchorRef = React.useRef(null);
			React.useLayoutEffect(() => {
				const node = anchorRef.current;
				if (node === null) return undefined;
				placeAnchor(node);
				const card = resolveCard(node);
				if (card === null) return undefined;
				const observer =
					typeof ResizeObserver === "function" ? new ResizeObserver(() => placeAnchor(node)) : null;
				if (observer !== null) observer.observe(card);
				const onResize = () => placeAnchor(node);
				window.addEventListener("resize", onResize);
				return () => {
					window.removeEventListener("resize", onResize);
					if (observer !== null) observer.disconnect();
				};
			}, [providerId, enabled]);
			if (typeof providerId !== "string" || providerId === "") return null;
			const name = entry?.displayName ?? providerId;
			const title = (enabled ? COPY.titleOn : COPY.titleOff) + "（" + name + "）";
			return React.createElement(
				"button",
				{
					type: "button",
					ref: anchorRef,
					className: "dpt-anchor",
					role: "switch",
					"aria-checked": enabled,
					"aria-label": COPY.rowLabel + "：" + name,
					"data-dsh-provider-toggle": providerId,
					"data-dsh-provider-enabled": enabled ? "true" : "false",
					title: title,
					onClick: () => {
						if (typeof providerId !== "string" || providerId === "") return;
						if (enabled) disabledProviders.add(providerId);
						else disabledProviders.delete(providerId);
						writeDisabled([...disabledProviders]);
						for (const listener of [...listeners]) {
							try {
								listener();
							} catch (_listenerFailure) {}
						}
						refreshDirectories();
					}
				},
				React.createElement(
					"span",
					{ className: enabled ? "dpt-track dpt-trackOn" : "dpt-track" },
					React.createElement("span", { className: "dpt-knob" })
				)
			);
		}

		/* ---------------------------------------------------------------- *
		 * apply()                                                          *
		 * ---------------------------------------------------------------- */

		function apply(ctx) {
			const slots = ctx.get("slots");
			const directories = ctx.get("modelDirectories") ?? ctx.get("models");
			if (directories !== undefined && directories !== null) {
				directoriesService = directories;
				installDirectoryFilter(directories);
				if (disabledProviders.size > 0) refreshDirectories();
			}

			if (slots === undefined) return;

			/* The slot is `keyed` and the Models page dispatches it with
			 * `entryKey = settingsNs`, so one entry per settings namespace is
			 * required. The namespaces are also discovered from the Host so a
			 * renamed entry id cannot silently stop the switch rendering. */
			slots.inject("settings.models.provider-card", () => {
				const disposers = [];
				const registered = new Set();
				let disposed = false;

				const registerNamespace = (namespace) => {
					if (typeof namespace !== "string" || registered.has(namespace)) return;
					registered.add(namespace);
					try {
						disposers.push(
							slots.register(
								{ name: "settings.models.provider-card", key: namespace },
								(props) => React.createElement(ProviderToggle, props)
							)
						);
					} catch (_registerFailure) {}
				};

				/* Known namespaces in this composition; the empty key covers a
				 * row joined from a registered route with no settings
				 * namespace. Discovery below widens the set if an entry id
				 * was renamed. */
				registerNamespace("");
				registerNamespace("llm-pi-ai");
				registerNamespace("llm-deepseek-account");
				registerNamespace("llm-deepseek-api-key");

				const llm = ctx.get("remote.llm") ?? ctx.get("remote")?.llm;
				if (llm !== null && llm !== undefined && typeof llm.listConfigurableProviders === "function") {
					Promise.resolve(llm.listConfigurableProviders()).then(
						(response) => {
							if (disposed) return;
							const entries = response?.ok === true ? response.value : undefined;
							if (!Array.isArray(entries)) return;
							for (const entry of entries) registerNamespace(entry?.settingsNs);
						},
						() => {}
					);
				}

				return () => {
					disposed = true;
					for (const dispose of disposers.splice(0)) {
						try {
							dispose();
						} catch (_disposeFailure) {}
					}
				};
			});

			if (typeof ctx.effect === "function") {
				ctx.effect(() => () => {
					directoriesService = undefined;
					if (directories !== undefined && directories !== null) disposeDirectoryFilter(directories);
				}, "dsh-provider-toggle/model-directory-filter");
			}
		}

		exports.inject = ["slots", "modelDirectories", "remote.llm"];
		exports.apply = apply;
		return module.exports;
	}
});

window.__ModuleLoader__.load({
	id: "@singheng1992/dsh-gomoku",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		/** The board center intersection (天元): black's opening move is pinned here. */
		const TENGEN = {
			row: 7,
			col: 7
		};
		/**
		* Whether an intersection is inside the board and currently empty.
		* @param board - row-major cell values (length must be CELL_COUNT).
		* @param row - intersection row.
		* @param col - intersection column.
		* @returns true when the move may be played.
		*/
		function isLegalMove(board, row, col) {
			return row >= 0 && row < 15 && col >= 0 && col < 15 && board[row * 15 + col] === 0;
		}
		/** Whether any empty intersection remains. */
		function hasEmpty(board) {
			return board.includes(0);
		}
		/** The four line directions scanned for a win. */
		const DIRECTIONS = [
			[0, 1],
			[1, 0],
			[1, 1],
			[1, -1]
		];
		/**
		* Whether the stone at (row, col) completes a freestyle win: five or more
		* consecutive stones of the same color along any of the four directions
		* (overlines count — this game has no forbidden moves).
		* @param board - row-major cell values.
		* @param row - the intersection just played.
		* @param col - the intersection just played.
		* @returns true when the placed stone wins the game.
		*/
		function winsAt(board, row, col) {
			const color = board[row * 15 + col];
			if (color === 0) return false;
			for (const [dr, dc] of DIRECTIONS) {
				let count = 1;
				for (const step of [1, -1]) {
					let r = row + dr * step;
					let c = col + dc * step;
					while (r >= 0 && r < 15 && c >= 0 && c < 15 && board[r * 15 + c] === color) {
						count += 1;
						r += dr * step;
						c += dc * step;
					}
				}
				if (count >= 5) return true;
			}
			return false;
		}
		/**
		* Post one AI move request to the node half's route.
		* @param body - the validated move request.
		* @param signal - optional abort (request teardown).
		* @returns the parsed reply.
		* @throws {Error} with the node half's error message on a non-OK status.
		*/
		async function requestAiMove(body, signal) {
			const response = await fetch("/plugins/gomoku/move", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
				signal
			});
			const parsed = await response.json();
			if (!response.ok) throw new Error(typeof parsed.error === "string" ? parsed.error : `gomoku: HTTP ${response.status}`);
			return parsed;
		}
		/** Reject empty keys and characters that cannot be sent in an HTTP header. */
		function isValidJevApiKey(value) {
			return typeof value === "string" && /^[\x21-\x7e]{1,4096}$/.test(value.trim());
		}
		// src/client/store.ts
		/**
		* Gomoku browser-half store: module-level game/settings state plus the AI
		* move lifecycle. Living outside React means the main panel can unmount
		* (left-sidebar panel switches) without resetting the game or interrupting
		* an in-flight AI move — the game and AI thinking continue in the background.
		* The page subscribes via useSyncExternalStore.
		*/
		/** The fixed per-move deadline in milliseconds (3000 seconds; not user-adjustable). */
		const DEFAULT_MOVE_TIMEOUT_MS = 3e6;
		/** The fixed per-move output-token cap (not user-adjustable). */
		const DEFAULT_MAX_MOVE_OUTPUT_TOKENS = 32e3;
		/** A fresh empty board. */
		function emptyBoard() {
			return new Array(225).fill(0);
		}
		/** The fresh game state for a new game. */
		function freshGame() {
			return {
				board: emptyBoard(),
				turn: 1,
				winner: 0,
				draw: false,
				thinking: false,
				paused: false,
				lastMove: null,
				log: [],
				moveCount: 0,
				turnStartedAt: Date.now(),
				blackTimeMs: 0,
				whiteTimeMs: 0
			};
		}
		/** The default settings (models fill in from the catalog fetch). */
		function freshSettings() {
			return {
				mode: "black",
				jevApiKey: "",
				blackModel: {
					provider: void 0,
					model: void 0
				},
				whiteModel: {
					provider: void 0,
					model: void 0
				},
				blackThinking: "off",
				whiteThinking: "off",
				moveTimeoutMs: DEFAULT_MOVE_TIMEOUT_MS,
				maxMoveOutputTokens: DEFAULT_MAX_MOVE_OUTPUT_TOKENS,
				blackPrompt: void 0,
				whitePrompt: void 0,
				groups: [],
				modelsError: void 0
			};
		}
		let snapshot = {
			game: freshGame(),
			settings: freshSettings()
		};
		const listeners = /* @__PURE__ */ new Set();
		/** Timers owned by the active plugin activation (watchdogs and follow-ups). */
		const timers = /* @__PURE__ */ new Set();
		/** False only after plugin disposal; blocks late model/catalog completions. */
		let active = true;
		/** Game generation: bumped on every new game; stale async results are dropped. */
		let generation = 0;
		/** The in-flight move request's abort handle (cancelled on new game / teardown). */
		let abort = null;
		/** Re-arm the store when the client plugin activates. */
		function activateStore() {
			active = true;
		}
		/** Abort in-flight work and clear every timer when the plugin unloads. */
		function disposeStore() {
			if (!active) return;
			active = false;
			generation += 1;
			requestSeq += 1;
			abort?.abort();
			abort = null;
			for (const timer of [...timers]) window.clearTimeout(timer);
			timers.clear();
			snapshot = {
				game: freshGame(),
				settings: freshSettings()
			};
		}
		/** Schedule one tracked callback; the returned id can cancel it early. */
		function later(callback, delay) {
			const timer = window.setTimeout(() => {
				timers.delete(timer);
				callback();
			}, delay);
			timers.add(timer);
			return timer;
		}
		/** Cancel one tracked callback before it fires. */
		function cancelTimer(timer) {
			window.clearTimeout(timer);
			timers.delete(timer);
		}
		/** Subscribe to store changes (useSyncExternalStore's subscribe). */
		function subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		/** The current stable snapshot (useSyncExternalStore's getSnapshot). */
		function getSnapshot() {
			return snapshot;
		}
		/** Whether the side belongs to the human in this mode. */
		function isHumanTurn(mode, turn) {
			return mode === "black" && turn === 1 || mode === "white" && turn === 2;
		}
		/** Whether the side belongs to the AI in this mode. */
		function isAiTurn(mode, turn) {
			return mode === "both" || mode === "black" && turn === 2 || mode === "white" && turn === 1;
		}
		/** The AI wire side spelling for a cell color. */
		function sideOf(turn) {
			return turn === 1 ? "black" : "white";
		}
		/** Whether the game has settled (win or draw). */
		function gameOver(game) {
			return game.winner !== 0 || game.draw;
		}
		/** Publish one game state to all subscribers. */
		function commitGame(game) {
			if (!active) return;
			snapshot = {
				...snapshot,
				game
			};
			for (const listener of [...listeners]) listener();
		}
		/** Publish one settings state to all subscribers. */
		function commitSettings(settings) {
			if (!active) return;
			snapshot = {
				...snapshot,
				settings
			};
			for (const listener of [...listeners]) listener();
		}
		/**
		* The pure place-transition: put the current turn's stone at (row, col) and
		* advance the game. Returns null when the move is illegal or the game is
		* settled; the caller commits the result. (The thinking flag is NOT a guard
		* here — callers own it; an AI reply arrives while thinking is still set.)
		*
		* Freestyle rules with one house rule: black's opening move (moveCount 0,
		* always black) must land on the tengen (board center) intersection.
		*/
		function placed(game, row, col) {
			if (gameOver(game)) return null;
			if (!isLegalMove(game.board, row, col)) return null;
			if (game.moveCount === 0 && game.turn === 1 && (row !== TENGEN.row || col !== TENGEN.col)) return null;
			const board = [...game.board];
			const color = game.turn;
			const elapsedMs = Math.max(0, Date.now() - game.turnStartedAt);
			board[row * 15 + col] = color;
			const base = {
				...game,
				board,
				lastMove: {
					row,
					col
				},
				moveCount: game.moveCount + 1,
				turn: color === 1 ? 2 : 1,
				turnStartedAt: Date.now(),
				blackTimeMs: game.blackTimeMs + (color === 1 ? elapsedMs : 0),
				whiteTimeMs: game.whiteTimeMs + (color === 2 ? elapsedMs : 0)
			};
			if (winsAt(board, row, col)) return {
				...base,
				winner: color
			};
			if (!hasEmpty(board)) return {
				...base,
				draw: true
			};
			return base;
		}
		/** Fetch the model catalog once; failures surface in settings.modelsError. */
		function loadModels() {
			if (snapshot.settings.groups.length > 0) return;
			fetch("/plugins/gomoku/models").then((response) => response.json()).then((body) => {
				const groups = body.groups ?? [];
				const next = {
					...snapshot.settings,
					groups,
					modelsError: void 0
				};
				if (groups.length > 0) {
					const first = groups[0];
					const defaultModel = first.models[0]?.id;
					if (next.blackModel.provider === void 0) next.blackModel = {
						provider: first.provider,
						model: defaultModel
					};
					if (next.whiteModel.provider === void 0) next.whiteModel = {
						provider: first.provider,
						model: defaultModel
					};
				}
				commitSettings(next);
			}).catch((error) => {
				if (snapshot.settings.groups.length > 0) return;
				commitSettings({
					...snapshot.settings,
					modelsError: error instanceof Error ? error.message : String(error)
				});
			});
		}
		/** Start a new game in the given mode (or the current one), opening with AI when required. */
		function newGame(mode) {
			generation += 1;
			abort?.abort();
			const nextMode = mode ?? snapshot.settings.mode;
			commitGame(freshGame());
			if (nextMode === "white" || nextMode === "both") scheduleAi();
		}
		/** Switch the play mode and restart the game in it. */
		function changeMode(mode) {
			if (mode === snapshot.settings.mode) return;
			commitSettings({
				...snapshot.settings,
				mode
			});
			newGame(mode);
		}
		/** Human click on an empty intersection. While paused the human may play
		* either side (turn order still alternates, no move-count limit); otherwise
		* only the human's own side accepts clicks. */
		function placeStone(row, col) {
			const { game, settings } = snapshot;
			if (gameOver(game) || game.thinking) return;
			if (!game.paused && !isHumanTurn(settings.mode, game.turn)) return;
			const next = placed(game, row, col);
			if (next === null) return;
			const elapsedMs = next.turnStartedAt - game.turnStartedAt;
			commitGame({
				...next,
				log: [...next.log, {
					n: next.moveCount,
					side: sideOf(game.turn),
					move: `${row},${col}`,
					reasoning: "",
					elapsedMs
				}]
			});
			if (!gameOver(next) && !next.paused && isAiTurn(settings.mode, next.turn)) scheduleAi();
		}
		/**
		* Toggle manual-takeover (pause) mode. Pausing cuts off any in-flight AI
		* move (the board stays fully playable for both sides, and the interrupted
		* request's catch path only records a log entry — it can never touch the
		* board, because the pause commit already cleared the thinking flag).
		* Releasing the pause hands the turn back to the AI when it is the AI's side.
		*/
		function togglePause() {
			const { game, settings } = snapshot;
			if (gameOver(game)) return;
			if (game.paused) {
				commitGame({
					...game,
					paused: false
				});
				if (isAiTurn(settings.mode, game.turn)) scheduleAi();
			} else {
				abort?.abort();
				commitGame({
					...game,
					paused: true,
					thinking: false
				});
			}
		}
		/** Apply one settings patch (model selection, thinking, overrides, prompt). */
		function patchSettings(patch) {
			commitSettings({
				...snapshot.settings,
				...patch
			});
		}
		/**
		* Retry the current move: re-run the AI move for the side whose last attempt
		* failed (the board is unchanged and it is that side's turn). A no-op while
		* the game is settled, a request is in flight, the game is paused (manual
		* play owns the board), or it is the human's turn (the human can simply
		* click the board).
		*/
		function retryMove() {
			const { game, settings } = snapshot;
			if (gameOver(game) || game.thinking || game.paused) return;
			if (!isAiTurn(settings.mode, game.turn)) return;
			scheduleAi();
		}
		/** Max AI attempts per move before the move fails (rejected moves retry). */
		const MAX_AI_ATTEMPTS = 3;
		/** The side model selection for one turn color. */
		function sideModelOf(settings, turn) {
			return turn === 1 ? settings.blackModel : settings.whiteModel;
		}
		/** The side thinking level for one turn color. */
		function sideThinkingOf(settings, turn) {
			return turn === 1 ? settings.blackThinking : settings.whiteThinking;
		}
		/** The side custom system prompt for one turn color (undefined = node default). */
		function sidePromptOf(settings, turn) {
			return turn === 1 ? settings.blackPrompt : settings.whitePrompt;
		}
		/**
		* How long past the node half's own deadline a request may stay silent
		* before the client declares the thinking interrupted (the node half answers
		* within moveTimeoutMs; only a dropped connection stays silent longer).
		*/
		const WATCHDOG_MARGIN_MS = 5e3;
		/** Per-request sequence: a settled reply only applies to the request it came from. */
		let requestSeq = 0;
		/** Run one AI move attempt for the current turn of the current game generation. */
		function scheduleAi(attempt = 1) {
			const { game, settings } = snapshot;
			if (!active || gameOver(game) || game.thinking) return;
			const gen = generation;
			const turn = game.turn;
			const model = sideModelOf(settings, turn);
			if (model.provider === void 0 || model.model === void 0) {
				commitGame({
					...game,
					thinking: false,
					log: [...game.log, {
						n: game.moveCount + 1,
						side: sideOf(turn),
						move: null,
						reasoning: "",
						error: settings.modelsError ?? "model catalog unavailable"
					}]
				});
				return;
			}
			if (model.provider === "gomoku-jev" && !isValidJevApiKey(settings.jevApiKey)) {
				commitGame({
					...game,
					log: [...game.log, {
						n: game.moveCount + 1,
						side: sideOf(turn),
						move: null,
						reasoning: "",
						error: "请先设置 Jev API Key"
					}]
				});
				return;
			}
			commitGame({
				...game,
				thinking: true
			});
			const controller = new AbortController();
			abort = controller;
			const seq = ++requestSeq;
			const watchdog = later(() => {
				if (gen === generation && seq === requestSeq) controller.abort();
			}, settings.moveTimeoutMs + WATCHDOG_MARGIN_MS);
			const system = sidePromptOf(settings, turn);
			requestAiMove({
				provider: model.provider,
				model: model.model,
				side: sideOf(turn),
				board: [...game.board],
				...model.provider === "gomoku-jev" ? { jevApiKey: settings.jevApiKey } : { thinking: sideThinkingOf(settings, turn) },
				moveTimeoutMs: settings.moveTimeoutMs,
				maxMoveOutputTokens: settings.maxMoveOutputTokens,
				...system !== void 0 ? { system } : {}
			}, controller.signal).then((reply) => {
				cancelTimer(watchdog);
				if (gen !== generation || seq !== requestSeq) return;
				applyAiReply(reply, turn, gen, attempt);
			}).catch((error) => {
				cancelTimer(watchdog);
				if (gen !== generation || seq !== requestSeq) return;
				const current = snapshot.game;
				if (current.turn !== turn) return;
				if (error?.name === "AbortError") {
					commitGame({
						...current,
						thinking: false,
						log: [...current.log, {
							n: current.moveCount + 1,
							side: sideOf(turn),
							move: null,
							reasoning: "",
							interrupted: true
						}]
					});
					return;
				}
				const message = error instanceof Error ? error.message : String(error);
				commitGame({
					...current,
					thinking: false,
					log: [...current.log, {
						n: current.moveCount + 1,
						side: sideOf(turn),
						move: null,
						reasoning: "",
						error: message
					}]
				});
			});
		}
		/** Apply one settled AI reply for the turn it was requested for. */
		function applyAiReply(reply, turn, gen, attempt) {
			const { game, settings } = snapshot;
			if (game.turn !== turn || !game.thinking) return;
			if (reply.move !== void 0) {
				const next = placed(game, reply.move.row, reply.move.col);
				if (next !== null) {
					const withLog = {
						...next,
						thinking: false,
						log: [...next.log, {
							n: next.moveCount,
							side: sideOf(turn),
							move: `${reply.move.row},${reply.move.col}`,
							elapsedMs: Math.max(0, Date.now() - game.turnStartedAt),
							reasoning: reply.reasoning ?? ""
						}]
					};
					commitGame(withLog);
					if (!gameOver(withLog) && isAiTurn(settings.mode, withLog.turn)) later(() => {
						if (gen === generation) scheduleAi();
					}, 350);
					return;
				}
				if (attempt < MAX_AI_ATTEMPTS) {
					commitGame({
						...game,
						thinking: false
					});
					later(() => {
						if (gen === generation) scheduleAi(attempt + 1);
					}, 200);
					return;
				}
			}
			if (reply.draw === true) {
				commitGame({
					...game,
					thinking: false,
					draw: true
				});
				return;
			}
			const error = reply.error ?? "unknown error";
			commitGame({
				...game,
				thinking: false,
				log: [...game.log, {
					n: game.moveCount + 1,
					side: sideOf(turn),
					move: null,
					reasoning: reply.reasoning ?? "",
					error
				}]
			});
		}
		// \0dsh-css:/Users/zouxinyin/code/zouxinyin/dsh-gomoku/src/client/Gomoku.module.css.mjs
		var Gomoku_module_css_default = {
			"promptActions": "wzPwIW_promptActions",
			"gomoku": "wzPwIW_gomoku",
			"hint": "wzPwIW_hint",
			"pageTitle": "wzPwIW_pageTitle",
			"hoshi": "wzPwIW_hoshi",
			"sidePanel": "wzPwIW_sidePanel",
			"moveTime": "wzPwIW_moveTime",
			"select": "wzPwIW_select",
			"gameTimes": "wzPwIW_gameTimes",
			"titleStone": "wzPwIW_titleStone",
			"dotPulse": "wzPwIW_dotPulse",
			"chevronOpen": "wzPwIW_chevronOpen",
			"dotError": "wzPwIW_dotError",
			"stoneWhite": "wzPwIW_stoneWhite",
			"promptTitle": "wzPwIW_promptTitle",
			"reasoningList": "wzPwIW_reasoningList",
			"panelTitle": "wzPwIW_panelTitle",
			"actionPaused": "wzPwIW_actionPaused",
			"reasoningHeader": "wzPwIW_reasoningHeader",
			"bottomBar": "wzPwIW_bottomBar",
			"promptArea": "wzPwIW_promptArea",
			"promptTextarea": "wzPwIW_promptTextarea",
			"flash": "wzPwIW_flash",
			"reasoningCoord": "wzPwIW_reasoningCoord",
			"lastMove": "wzPwIW_lastMove",
			"retry": "wzPwIW_retry",
			"jevKey": "wzPwIW_jevKey",
			"cell": "wzPwIW_cell",
			"titleStoneBlack": "wzPwIW_titleStoneBlack",
			"field": "wzPwIW_field",
			"boardColumn": "wzPwIW_boardColumn",
			"statusRow": "wzPwIW_statusRow",
			"toolbar": "wzPwIW_toolbar",
			"pageHeader": "wzPwIW_pageHeader",
			"titleStoneWhite": "wzPwIW_titleStoneWhite",
			"reasoningItem": "wzPwIW_reasoningItem",
			"chevron": "wzPwIW_chevron",
			"errorText": "wzPwIW_errorText",
			"inner": "wzPwIW_inner",
			"segActive": "wzPwIW_segActive",
			"dotNeutral": "wzPwIW_dotNeutral",
			"reasoningText": "wzPwIW_reasoningText",
			"segmented": "wzPwIW_segmented",
			"actionIcon": "wzPwIW_actionIcon",
			"preview": "wzPwIW_preview",
			"ghost": "wzPwIW_ghost",
			"dotBlack": "wzPwIW_dotBlack",
			"dotAmber": "wzPwIW_dotAmber",
			"dot-pulse": "wzPwIW_dot-pulse",
			"board": "wzPwIW_board",
			"reasoningTitle": "wzPwIW_reasoningTitle",
			"stoneBlack": "wzPwIW_stoneBlack",
			"jevError": "wzPwIW_jevError",
			"stone-pop": "wzPwIW_stone-pop",
			"primary": "wzPwIW_primary",
			"status": "wzPwIW_status",
			"segButton": "wzPwIW_segButton",
			"action": "wzPwIW_action",
			"statusError": "wzPwIW_statusError",
			"stone": "wzPwIW_stone",
			"dotWhite": "wzPwIW_dotWhite",
			"label": "wzPwIW_label",
			"statusDot": "wzPwIW_statusDot",
			"view": "wzPwIW_view"
		};
		// src/client/JevKeyEditor.tsx
		/** Saved keys stay in page memory and never refill the password input. */
		function JevKeyEditor({ configured, onSave, t }) {
			const id = (0, react.useId)();
			const [draft, setDraft] = (0, react.useState)("");
			const [invalid, setInvalid] = (0, react.useState)(false);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: Gomoku_module_css_default.jevKey,
				onSubmit: (event) => {
					event.preventDefault();
					if (!isValidJevApiKey(draft)) {
						setInvalid(true);
						return;
					}
					onSave(draft.trim());
					setDraft("");
					setInvalid(false);
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: Gomoku_module_css_default.field,
						htmlFor: id,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Gomoku_module_css_default.label,
							children: t("jev.key.label")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							id,
							className: Gomoku_module_css_default.select,
							type: "password",
							value: draft,
							placeholder: configured ? t("jev.key.replace") : t("jev.key.placeholder"),
							autoComplete: "off",
							spellCheck: false,
							maxLength: 4096,
							"aria-describedby": `${id}-hint`,
							"aria-invalid": invalid,
							onChange: (event) => {
								setDraft(event.target.value);
								setInvalid(false);
							}
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						id: `${id}-hint`,
						className: Gomoku_module_css_default.hint,
						children: t("jev.key.hint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Gomoku_module_css_default.promptActions,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "submit",
								className: Gomoku_module_css_default.primary,
								disabled: !draft.trim(),
								children: t("jev.key.save")
							}),
							configured && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Gomoku_module_css_default.ghost,
								onClick: () => {
									onSave("");
									setDraft("");
									setInvalid(false);
								},
								children: t("jev.key.clear")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Gomoku_module_css_default.hint,
								role: "status",
								children: configured ? t("jev.key.configured") : t("jev.key.required")
							})
						]
					}),
					invalid && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Gomoku_module_css_default.jevError,
						role: "alert",
						children: t("jev.key.invalid")
					})
				]
			});
		}
		// src/client/GomokuView.tsx
		/**
		* The gomoku main-panel page: three columns — black's AI panel (model,
		* thinking level, always-editable prompt, black reasoning log) on the left,
		* the board with the mode / new-game controls below it in the middle, and
		* white's AI panel on the right. The left-sidebar launcher selects this
		* root-scoped page; leaving it unmounts the component, while the game state
		* lives in the module-level store (see store.ts), never here.
		*/
		const MODES = [
			{
				value: "black",
				key: "mode.black"
			},
			{
				value: "white",
				key: "mode.white"
			},
			{
				value: "both",
				key: "mode.both"
			}
		];
		const THINKINGS = [
			{
				value: "off",
				key: "thinking.off"
			},
			{
				value: "high",
				key: "thinking.high"
			},
			{
				value: "max",
				key: "thinking.max"
			}
		];
		/**
		* The five star points of a 15×15 board (row-major indices): the four corner
		* hoshi plus tengen. Drawn while the intersection is still empty.
		*/
		const HOSHI = /* @__PURE__ */ new Set([
			48,
			56,
			168,
			176,
			TENGEN.row * 15 + TENGEN.col
		]);
		/** The status line copy for the current game. */
		function statusCopy(game, t) {
			if (game.winner === 1) return {
				text: t("status.win.black"),
				error: false
			};
			if (game.winner === 2) return {
				text: t("status.win.white"),
				error: false
			};
			if (game.draw) return {
				text: t("status.draw"),
				error: false
			};
			if (game.paused) return {
				text: t("status.paused"),
				error: false
			};
			if (game.thinking) return {
				text: t("status.thinking"),
				error: false
			};
			const last = game.log[game.log.length - 1];
			if (last?.interrupted === true) return {
				text: t("status.interrupted"),
				error: true
			};
			if (last?.error !== void 0) return {
				text: t("status.error", { message: last.error }),
				error: true
			};
			return {
				text: game.turn === 1 ? t("status.turn.black") : t("status.turn.white"),
				error: false
			};
		}
		/** Visual status shared by the board header in every model mode. */
		function statusDotClass(game, error, settled) {
			if (settled) {
				if (game.winner === 1) return Gomoku_module_css_default.dotBlack;
				return game.winner === 2 ? Gomoku_module_css_default.dotWhite : Gomoku_module_css_default.dotNeutral;
			}
			if (error) return Gomoku_module_css_default.dotError;
			if (game.paused || game.thinking) return `${Gomoku_module_css_default.dotAmber} ${Gomoku_module_css_default.dotPulse}`;
			return game.turn === 1 ? Gomoku_module_css_default.dotBlack : Gomoku_module_css_default.dotWhite;
		}
		/** Keep mode guidance separate from board and model configuration. */
		function BoardHint({ paused, opening, mode, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Gomoku_module_css_default.hint,
				children: [t(paused ? "status.paused.hint" : {
					black: "status.side.hint",
					white: "status.side.hint.white",
					both: "status.side.hint.both"
				}[mode]), opening && ` · ${t("rule.first.tengen")}`]
			});
		}
		/** One intersection: clickable when it is the human's turn. */
		function CellButton({ row, col, cell, last, playable, preview, onClick, t }) {
			const index = row * 15 + col;
			const state = cell === 1 ? t("board.black") : cell === 2 ? t("board.white") : t("board.empty");
			const label = t("board.cell", {
				row: row + 1,
				col: col + 1,
				state
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
				type: "button",
				className: Gomoku_module_css_default.cell,
				disabled: !playable,
				"aria-label": label,
				title: label,
				onClick: () => onClick(row, col),
				children: [
					cell !== 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${Gomoku_module_css_default.stone} ${cell === 1 ? Gomoku_module_css_default.stoneBlack : Gomoku_module_css_default.stoneWhite}${last ? ` ${Gomoku_module_css_default.lastMove}` : ""}` }),
					cell === 0 && playable && preview !== 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${Gomoku_module_css_default.stone} ${preview === 1 ? Gomoku_module_css_default.stoneBlack : Gomoku_module_css_default.stoneWhite} ${Gomoku_module_css_default.preview}` }),
					cell === 0 && HOSHI.has(index) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: Gomoku_module_css_default.hoshi })
				]
			});
		}
		/** One per-side model selector. */
		function ModelSelect({ label, value, groups, onChange }) {
			const selected = value.provider !== void 0 && value.model !== void 0 ? `${value.provider}/${value.model}` : "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				className: Gomoku_module_css_default.field,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: Gomoku_module_css_default.label,
					children: label
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
					className: Gomoku_module_css_default.select,
					value: selected,
					onChange: (event) => {
						const [provider, ...rest] = event.target.value.split("/");
						onChange({
							provider,
							model: rest.join("/")
						});
					},
					disabled: groups.length === 0,
					children: [groups.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
						value: "",
						children: "—"
					}), groups.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
						label: group.displayName,
						children: group.models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
							value: `${group.provider}/${model.id}`,
							children: model.name
						}, model.id))
					}, group.provider))]
				})]
			});
		}
		/**
		* One side's always-visible system-prompt editor. Starts from the stored
		* value (or the node half's default once loaded, when nothing is stored),
		* and saves back through the store — undefined restores the default prompt.
		*/
		function PromptEditor({ label, value, onSave, t }) {
			const [text, setText] = (0, react.useState)(value ?? "");
			const [defaultPrompt, setDefaultPrompt] = (0, react.useState)(void 0);
			const [loading, setLoading] = (0, react.useState)(false);
			const [saved, setSaved] = (0, react.useState)(false);
			const savedTimer = (0, react.useRef)(void 0);
			(0, react.useEffect)(() => {
				let cancelled = false;
				setLoading(true);
				fetch("/plugins/gomoku/prompt").then((response) => response.json()).then((body) => {
					if (cancelled || body.prompt === void 0) return;
					setDefaultPrompt(body.prompt);
					if (value === void 0 && text === "") setText(body.prompt);
				}).catch(() => {}).finally(() => {
					if (!cancelled) setLoading(false);
				});
				return () => {
					cancelled = true;
				};
			}, []);
			(0, react.useEffect)(() => () => {
				window.clearTimeout(savedTimer.current);
			}, []);
			const flashSaved = () => {
				setSaved(true);
				window.clearTimeout(savedTimer.current);
				savedTimer.current = window.setTimeout(() => setSaved(false), 1500);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Gomoku_module_css_default.promptArea,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Gomoku_module_css_default.promptTitle,
						children: label
					}),
					loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: Gomoku_module_css_default.hint,
						children: t("panel.prompt.loading")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
						className: Gomoku_module_css_default.promptTextarea,
						value: text,
						rows: 7,
						spellCheck: false,
						onChange: (event) => setText(event.target.value)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Gomoku_module_css_default.promptActions,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Gomoku_module_css_default.ghost,
								onClick: () => {
									setText(defaultPrompt ?? "");
									onSave(void 0);
								},
								children: t("panel.prompt.restore")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: Gomoku_module_css_default.primary,
								onClick: () => {
									onSave(text.trim().length > 0 ? text : void 0);
									flashSaved();
								},
								children: t("panel.prompt.save")
							}),
							saved && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: Gomoku_module_css_default.flash,
								children: t("panel.prompt.saved")
							})
						]
					})
				]
			});
		}
		/**
		* One side's AI panel: the model selector, the side's thinking level, the
		* side's always-editable system prompt, and that side's reasoning log
		* (entries default collapsed; click to expand).
		*/
		function SidePanel({ title, stone, modelLabel, promptLabel, logTitle, model, thinking, prompt, groups, log, expanded, t, jevKeyConfigured, onJevKeySave, onModelChange, onThinkingChange, onPromptSave, onToggleEntry }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Gomoku_module_css_default.sidePanel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Gomoku_module_css_default.panelTitle,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${Gomoku_module_css_default.titleStone} ${stone === "black" ? Gomoku_module_css_default.titleStoneBlack : Gomoku_module_css_default.titleStoneWhite}` }), title]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelSelect, {
						label: modelLabel,
						value: model,
						groups,
						onChange: onModelChange
					}),
					model.provider === "gomoku-jev" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(JevKeyEditor, {
						configured: jevKeyConfigured,
						onSave: onJevKeySave,
						t
					}),
					model.provider === "gomoku-jev" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: Gomoku_module_css_default.hint,
						children: t("jev.decision.hint")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Gomoku_module_css_default.toolbar,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: Gomoku_module_css_default.label,
							children: t("panel.thinking")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: Gomoku_module_css_default.segmented,
							role: "group",
							"aria-label": t("panel.thinking"),
							children: THINKINGS.map((level) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${Gomoku_module_css_default.segButton}${thinking === level.value ? ` ${Gomoku_module_css_default.segActive}` : ""}`,
								"aria-pressed": thinking === level.value,
								onClick: () => onThinkingChange(level.value),
								children: t(level.key)
							}, level.value))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PromptEditor, {
						label: promptLabel,
						value: prompt,
						onSave: onPromptSave,
						t
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: Gomoku_module_css_default.reasoningList,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Gomoku_module_css_default.reasoningTitle,
								children: logTitle
							}),
							log.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: Gomoku_module_css_default.hint,
								children: t("reasoning.empty")
							}),
							log.map((entry) => {
								const isExpanded = expanded.has(entry.n);
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Gomoku_module_css_default.reasoningItem,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										className: Gomoku_module_css_default.reasoningHeader,
										"aria-expanded": isExpanded,
										"aria-label": isExpanded ? t("reasoning.collapse") : t("reasoning.expand"),
										onClick: () => onToggleEntry(entry.n),
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: `${Gomoku_module_css_default.chevron}${isExpanded ? ` ${Gomoku_module_css_default.chevronOpen}` : ""}`,
												children: "▸"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: Gomoku_module_css_default.reasoningMove,
												children: [t("reasoning.move", { n: entry.n }), entry.move !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: Gomoku_module_css_default.reasoningCoord,
													children: entry.move
												})]
											}),
											entry.move !== null && entry.elapsedMs !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Gomoku_module_css_default.moveTime,
												children: formatDuration(entry.elapsedMs)
											}),
											entry.interrupted === true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Gomoku_module_css_default.errorText,
												children: t("status.interrupted")
											}),
											entry.error !== void 0 && entry.interrupted !== true && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: Gomoku_module_css_default.errorText,
												children: entry.error
											})
										]
									}), isExpanded && entry.reasoning !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
										className: Gomoku_module_css_default.reasoningText,
										children: entry.reasoning
									})]
								}, entry.n);
							})
						]
					})
				]
			});
		}
		/** Render a duration as mm:ss, or h:mm:ss for longer games. */
		function formatDuration(milliseconds) {
			const seconds = Math.floor(milliseconds / 1e3);
			const ss = String(seconds % 60).padStart(2, "0");
			const minutes = Math.floor(seconds / 60);
			if (minutes >= 60) return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${ss}`;
			return `${String(minutes).padStart(2, "0")}:${ss}`;
		}
		/** The gomoku main-panel page body. */
		function GomokuView({ t, onBack }) {
			const { game, settings } = (0, react.useSyncExternalStore)(subscribe, getSnapshot);
			const [expandedEntries, setExpandedEntries] = (0, react.useState)(/* @__PURE__ */ new Set());
			(0, react.useEffect)(() => {
				loadModels();
			}, []);
			const status = statusCopy(game, t);
			const settled = game.winner !== 0 || game.draw;
			const humanTurn = settings.mode === "black" && game.turn === 1 || settings.mode === "white" && game.turn === 2;
			const opening = game.moveCount === 0;
			const retryableError = status.error && !settled && !game.thinking && !game.paused;
			const statusDot = statusDotClass(game, status.error, settled);
			const toggleEntry = (n) => {
				setExpandedEntries((prev) => {
					const next = new Set(prev);
					if (next.has(n)) next.delete(n);
					else next.add(n);
					return next;
				});
			};
			const blackLog = game.log.filter((entry) => entry.side === "black");
			const whiteLog = game.log.filter((entry) => entry.side === "white");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: Gomoku_module_css_default.view,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
					className: Gomoku_module_css_default.pageHeader,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", {
						className: Gomoku_module_css_default.pageTitle,
						children: t("panel.label")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: Gomoku_module_css_default.action,
						onClick: onBack,
						children: t("panel.back")
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: Gomoku_module_css_default.inner,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SidePanel, {
							title: t("panel.black"),
							stone: "black",
							modelLabel: t("panel.model.black"),
							promptLabel: t("panel.prompt.black"),
							logTitle: t("panel.log.black"),
							model: settings.blackModel,
							thinking: settings.blackThinking,
							prompt: settings.blackPrompt,
							groups: settings.groups,
							jevKeyConfigured: settings.jevApiKey.length > 0,
							onJevKeySave: (jevApiKey) => patchSettings({ jevApiKey }),
							log: blackLog,
							expanded: expandedEntries,
							t,
							onModelChange: (blackModel) => patchSettings({ blackModel }),
							onThinkingChange: (blackThinking) => patchSettings({ blackThinking }),
							onPromptSave: (blackPrompt) => patchSettings({ blackPrompt }),
							onToggleEntry: toggleEntry
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: Gomoku_module_css_default.boardColumn,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Gomoku_module_css_default.statusRow,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${Gomoku_module_css_default.statusDot} ${statusDot}`,
											"aria-hidden": "true"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: `${Gomoku_module_css_default.status}${status.error ? ` ${Gomoku_module_css_default.statusError}` : ""}`,
											role: "status",
											"aria-live": "polite",
											children: status.text
										}),
										retryableError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: Gomoku_module_css_default.retry,
											onClick: retryMove,
											children: t("status.retry")
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(BoardHint, {
									paused: game.paused,
									opening,
									mode: settings.mode,
									t
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Gomoku_module_css_default.gameTimes,
									"aria-label": t("time.total"),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
										t("time.black"),
										": ",
										formatDuration(game.blackTimeMs)
									] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
										t("time.white"),
										": ",
										formatDuration(game.whiteTimeMs)
									] })]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: Gomoku_module_css_default.board,
									role: "group",
									"aria-label": t("panel.label"),
									children: game.board.map((cell, index) => {
										const row = Math.floor(index / 15);
										const col = index % 15;
										const last = game.lastMove !== null && game.lastMove.row === row && game.lastMove.col === col;
										const playable = !settled && !game.thinking && (game.paused || humanTurn);
										return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CellButton, {
											row,
											col,
											cell,
											last,
											playable,
											preview: playable ? game.turn : 0,
											onClick: placeStone,
											t
										}, index);
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: Gomoku_module_css_default.bottomBar,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: Gomoku_module_css_default.label,
											children: t("panel.mode")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: Gomoku_module_css_default.segmented,
											role: "group",
											"aria-label": t("panel.mode"),
											children: MODES.map((mode) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${Gomoku_module_css_default.segButton}${settings.mode === mode.value ? ` ${Gomoku_module_css_default.segActive}` : ""}`,
												"aria-pressed": settings.mode === mode.value,
												onClick: () => changeMode(mode.value),
												children: t(mode.key)
											}, mode.value))
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: Gomoku_module_css_default.action,
											onClick: () => newGame(),
											"aria-label": t("panel.newGame"),
											title: t("panel.newGame"),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
												className: Gomoku_module_css_default.actionIcon,
												viewBox: "0 0 16 16",
												"aria-hidden": "true",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
													d: "M13.5 8a5.5 5.5 0 1 1-1.6-3.9",
													fill: "none",
													stroke: "currentColor",
													strokeWidth: "1.5",
													strokeLinecap: "round"
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
													d: "M13.7 1.9v3.2h-3.2",
													fill: "none",
													stroke: "currentColor",
													strokeWidth: "1.5",
													strokeLinecap: "round",
													strokeLinejoin: "round"
												})]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("panel.newGame") })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: `${Gomoku_module_css_default.action}${game.paused ? ` ${Gomoku_module_css_default.actionPaused}` : ""}`,
											disabled: settled,
											onClick: togglePause,
											"aria-label": game.paused ? t("panel.resume") : t("panel.pause"),
											title: game.paused ? t("panel.resume") : t("panel.pause"),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
												className: Gomoku_module_css_default.actionIcon,
												viewBox: "0 0 16 16",
												"aria-hidden": "true",
												children: game.paused ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
													d: "M5.2 3.4l7 4.6-7 4.6z",
													fill: "currentColor"
												}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
													d: "M5.5 3.5v9M10.5 3.5v9",
													stroke: "currentColor",
													strokeWidth: "1.8",
													strokeLinecap: "round"
												})
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: game.paused ? t("panel.resume") : t("panel.pause") })]
										})
									]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SidePanel, {
							title: t("panel.white"),
							stone: "white",
							modelLabel: t("panel.model.white"),
							promptLabel: t("panel.prompt.white"),
							logTitle: t("panel.log.white"),
							model: settings.whiteModel,
							thinking: settings.whiteThinking,
							prompt: settings.whitePrompt,
							groups: settings.groups,
							jevKeyConfigured: settings.jevApiKey.length > 0,
							onJevKeySave: (jevApiKey) => patchSettings({ jevApiKey }),
							log: whiteLog,
							expanded: expandedEntries,
							t,
							onModelChange: (whiteModel) => patchSettings({ whiteModel }),
							onThinkingChange: (whiteThinking) => patchSettings({ whiteThinking }),
							onPromptSave: (whitePrompt) => patchSettings({ whitePrompt }),
							onToggleEntry: toggleEntry
						})
					]
				})]
			});
		}
		// src/client/GomokuPanelIcon.tsx
		/**
		* Render a small board-and-stones glyph at the size the sidebar requests.
		* The sidebar owns the button and its accessible label, so the SVG is
		* decorative and inherits the row's current color in every theme.
		* @param props - the sidebar's icon share.
		* @returns the decorative gomoku glyph.
		*/
		function GomokuPanelIcon({ size }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 18 18",
				fill: "none",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
						d: "M3 3h12v12H3zM7 3v12M11 3v12M3 7h12M3 11h12",
						stroke: "currentColor",
						strokeWidth: "1.2"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "7",
						cy: "7",
						r: "1.7",
						fill: "currentColor"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "11",
						cy: "11",
						r: "1.7",
						fill: "currentColor"
					})
				]
			});
		}
		// src/client/locales.ts
		/** `gomoku` namespace dictionaries for the board panel. */
		/** Dictionary namespace owned by this plugin. */
		const NS = "gomoku";
		/** Simplified Chinese dictionary (the key-set source of truth). */
		const zh = {
			"panel.label": "五子棋",
			"panel.back": "返回会话",
			"board.cell": "第 {row} 行第 {col} 列，{state}",
			"board.empty": "空位",
			"board.black": "黑子",
			"board.white": "白子",
			"jev.key.label": "Jev API Key",
			"jev.key.placeholder": "输入 TypeSafe API Key",
			"jev.key.replace": "输入新 Key 以替换",
			"jev.key.hint": "用于 TypeSafe 官方 Jev，黑白双方共用。仅在当前页面保留，刷新后需重新填写。",
			"jev.key.save": "使用此 Key",
			"jev.key.clear": "清除",
			"jev.key.configured": "已设置",
			"jev.key.required": "需要设置 Key 才能对弈",
			"jev.key.invalid": "请输入有效的 API Key，不可包含空格或换行。",
			"jev.decision.hint": "Jev 从合法落点中直接选择，不提供思考档位或思维链。",
			"panel.mode": "对弈模式",
			"mode.black": "执黑先手",
			"mode.white": "执白后发",
			"mode.both": "双 AI 对弈",
			"panel.black": "黑方 AI",
			"panel.white": "白方 AI",
			"panel.thinking": "思考档位",
			"thinking.off": "Off",
			"thinking.high": "High",
			"thinking.max": "Max",
			"panel.model.black": "黑方模型",
			"panel.model.white": "白方模型",
			"panel.newGame": "新开局",
			"panel.pause": "暂停",
			"panel.resume": "继续",
			"panel.log.black": "黑方思考记录",
			"panel.log.white": "白方思考记录",
			"panel.prompt.black": "黑方提示词",
			"panel.prompt.white": "白方提示词",
			"panel.prompt.save": "保存",
			"panel.prompt.restore": "恢复默认",
			"panel.prompt.loading": "正在加载默认提示词…",
			"panel.prompt.saved": "已保存",
			"reasoning.empty": "暂无思考记录",
			"reasoning.move": "第 {n} 手",
			"reasoning.expand": "展开详情",
			"reasoning.collapse": "收起",
			"time.black": "黑方总耗时",
			"time.white": "白方总耗时",
			"time.total": "双方总耗时",
			"status.retry": "重试",
			"status.interrupted": "AI 思考已中断",
			"status.turn.black": "黑方落子",
			"status.turn.white": "白方落子",
			"status.thinking": "AI 思考中…",
			"status.paused": "已暂停 · 手动对弈中",
			"status.paused.hint": "暂停中：可为黑白双方轮流落子，AI 思考已中断",
			"status.win.black": "黑方胜！",
			"status.win.white": "白方胜！",
			"status.draw": "和棋",
			"status.error": "出错了：{message}",
			"status.side.hint": "你执黑方 · 黑先手",
			"status.side.hint.white": "你执白方 · AI 执黑先手",
			"status.side.hint.both": "双 AI 对弈，旁观中",
			"rule.first.tengen": "黑方第一手必须落在天元 (7,7)"
		};
		/** English dictionary, checked complete against the zh key set. */
		const en = {
			"panel.label": "Gomoku",
			"panel.back": "Back to conversation",
			"board.cell": "Row {row}, column {col}: {state}",
			"board.empty": "empty",
			"board.black": "black stone",
			"board.white": "white stone",
			"jev.key.label": "Jev API Key",
			"jev.key.placeholder": "Enter your TypeSafe API key",
			"jev.key.replace": "Enter a new key to replace it",
			"jev.key.hint": "For official TypeSafe Jev, shared by both sides. Kept only in this page; enter it again after refreshing.",
			"jev.key.save": "Use this key",
			"jev.key.clear": "Clear",
			"jev.key.configured": "Configured",
			"jev.key.required": "Set a key to play",
			"jev.key.invalid": "Enter a valid API key without spaces or line breaks.",
			"jev.decision.hint": "Jev chooses a legal move directly, without thinking levels or a reasoning trace.",
			"panel.mode": "Mode",
			"mode.black": "Play Black",
			"mode.white": "Play White",
			"mode.both": "AI vs AI",
			"panel.black": "Black AI",
			"panel.white": "White AI",
			"panel.thinking": "Thinking",
			"thinking.off": "Off",
			"thinking.high": "High",
			"thinking.max": "Max",
			"panel.model.black": "Black model",
			"panel.model.white": "White model",
			"panel.newGame": "New game",
			"panel.pause": "Pause",
			"panel.resume": "Resume",
			"panel.log.black": "Black's reasoning log",
			"panel.log.white": "White's reasoning log",
			"panel.prompt.black": "Black's prompt",
			"panel.prompt.white": "White's prompt",
			"panel.prompt.save": "Save",
			"panel.prompt.restore": "Restore default",
			"panel.prompt.loading": "Loading default prompt…",
			"panel.prompt.saved": "Saved",
			"reasoning.empty": "No reasoning recorded yet",
			"reasoning.move": "Move {n}",
			"reasoning.expand": "Expand",
			"reasoning.collapse": "Collapse",
			"time.black": "Black's total time",
			"time.white": "White's total time",
			"time.total": "Total time for both sides",
			"status.retry": "Retry",
			"status.interrupted": "AI thinking interrupted",
			"status.turn.black": "Black's turn",
			"status.turn.white": "White's turn",
			"status.thinking": "AI is thinking…",
			"status.paused": "Paused — manual play",
			"status.paused.hint": "Paused: play both black and white; AI thinking is interrupted",
			"status.win.black": "Black wins!",
			"status.win.white": "White wins!",
			"status.draw": "Draw",
			"status.error": "Error: {message}",
			"status.side.hint": "You play black · black moves first",
			"status.side.hint.white": "You play white · AI opens as black",
			"status.side.hint.both": "AI vs AI — spectating",
			"rule.first.tengen": "Black's opening move must be the tengen (7,7)"
		};
		// src/client/index.ts
		/** Shared by the left-sidebar launcher and the central main panel it opens. */
		const PANEL_ID = "gomoku";
		/** Required services: locale, slots, and main-panel navigation. */
		const inject = [
			"locale",
			"slots",
			"layout"
		];
		/**
		* Client plugin body: register the gomoku dictionaries and the
		* left-sidebar panel. Both registrations ride the slot service's effect
		* wrapper, so plugin unload removes the launcher and its page together.
		* @param ctx - client root context.
		*/
		function apply(ctx) {
			activateStore();
			ctx.effect(() => disposeStore, "gomoku: store lifecycle");
			ctx.effect(() => ctx.locale.register(NS, {
				zh,
				en
			}), "gomoku: dictionaries");
			const t = ctx.locale.bind(NS);
			ctx.slots.inject("main", () => ctx.slots.register({
				name: "main",
				key: PANEL_ID,
				locale: NS,
				inject: () => ({ onBack: () => {
					ctx.layout.selectPanel(null);
				} })
			}, GomokuView));
			ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
				name: "sidebar.panellist",
				id: PANEL_ID,
				order: 5,
				label: () => t("panel.label"),
				locale: NS
			}, GomokuPanelIcon));
		}
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	},
	meta: () => ({ stylesheets: { "src/client/Gomoku.module.css": { text: (context) => ".wzPwIW_view{height:100%;padding:calc(16px + var(--dsh-frame-top-clearance,0px)) 16px 16px;box-sizing:border-box;--border:var(--dsw-alias-border-l2,#8080804d);--border-soft:var(--dsw-alias-border-l1,#80808029);--panel-bg:var(--dsw-alias-bg-module-platform,#8080800f);--well-bg:var(--dsw-alias-bg-layer-1,#80808012);--interactive-hover:var(--dsw-alias-interactive-bg-hover,#8080801f);--interactive-active:var(--dsw-alias-interactive-bg-active,#80808033);--label-primary:var(--dsw-alias-label-primary,inherit);--label-secondary:var(--dsw-alias-label-secondary,#808080c7);--label-tertiary:var(--dsw-alias-label-tertiary,#80808094);--error:var(--dsw-alias-state-error-primary,#e05252);--success:var(--dsw-alias-state-success-primary,#4caf50);--wood-base:oklch(74% .1 78);--grid-ink:oklch(32% .04 55/.6);--hoshi-ink:oklch(30% .04 50/.72);--stone-black-rim:oklch(45% .02 65);--stone-black-core:oklch(16% .01 60);--stone-white-rim:oklch(99% .005 90);--stone-white-core:oklch(86% .015 80);--accent:var(--dsw-alias-state-business-primary,oklch(72% .12 72));--accent-soft:color-mix(in oklab, var(--accent) 16%, transparent);--cinnabar:var(--dsw-alias-state-warn-primary,oklch(55% .17 30));--serif:\"Songti SC\", \"STSong\", \"Noto Serif CJK SC\", Georgia, \"Times New Roman\", serif;overflow-y:auto;container:wzPwIW_gomoku/inline-size}.wzPwIW_inner{flex-direction:row;align-items:flex-start;gap:20px;max-width:1240px;margin:0 auto;display:flex}.wzPwIW_pageHeader{max-width:1240px;justify-content:space-between;align-items:center;gap:16px;margin:0 auto 16px;padding-inline-start:var(--dsh-frame-leading-clearance,0px);display:flex}.wzPwIW_pageTitle{margin:0;font-size:18px;font-weight:600}.wzPwIW_boardColumn{flex-direction:column;flex:1;align-items:center;gap:10px;min-width:0;display:flex}.wzPwIW_sidePanel{box-sizing:border-box;border:1px solid var(--border);background:var(--panel-bg);border-radius:12px;flex-direction:column;flex-shrink:0;gap:12px;width:300px;min-width:0;padding:14px;display:flex}.wzPwIW_panelTitle{font-family:var(--serif);align-items:center;gap:8px;font-size:14px;font-weight:600;display:flex}.wzPwIW_titleStone{border-radius:50%;flex:none;width:12px;height:12px}.wzPwIW_titleStoneBlack{background:radial-gradient(circle at 35% 30%, var(--stone-black-rim), var(--stone-black-core) 75%);box-shadow:0 1px 1px oklch(15% .02 50/.5)}.wzPwIW_titleStoneWhite{background:radial-gradient(circle at 35% 30%, var(--stone-white-rim), var(--stone-white-core) 75%);box-shadow:0 1px 1px oklch(30% .03 55/.4)}.wzPwIW_toolbar{flex-wrap:wrap;align-items:center;gap:8px;display:flex}.wzPwIW_label{color:var(--label-tertiary);font-size:12px}.wzPwIW_segmented{border:1px solid var(--border);background:var(--panel-bg);border-radius:999px;align-items:center;gap:2px;padding:2px;display:inline-flex}.wzPwIW_segButton{cursor:pointer;color:var(--label-secondary);background:0 0;border:none;border-radius:999px;padding:3px 12px;font-size:12px;transition:background-color .16s,color .16s}.wzPwIW_segButton:hover:not(:disabled){background:var(--interactive-hover);color:var(--label-primary)}.wzPwIW_segActive{background:var(--accent-soft);color:var(--label-primary);font-weight:600}.wzPwIW_select{border:1px solid var(--border);color:inherit;box-sizing:border-box;background:0 0;border-radius:8px;width:100%;padding:5px 8px;font-size:12px;transition:border-color .16s}.wzPwIW_select:disabled{opacity:.5}.wzPwIW_jevKey{flex-direction:column;gap:8px;min-width:0;display:flex}.wzPwIW_jevKey p{margin:0}.wzPwIW_jevKey input:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}.wzPwIW_jevKey input[aria-invalid=true]{border-color:var(--error)}.wzPwIW_jevKey button:disabled{opacity:.5;cursor:not-allowed}.wzPwIW_jevError{color:var(--error);font-size:12px}.wzPwIW_ghost{border:1px solid var(--border);color:var(--label-secondary);cursor:pointer;background:0 0;border-radius:999px;padding:4px 12px;font-size:12px;transition:background-color .16s,color .16s,border-color .16s}.wzPwIW_ghost:hover:not(:disabled){background:var(--interactive-hover);color:var(--label-primary)}.wzPwIW_primary{border:1px solid var(--accent);background:var(--accent-soft);color:var(--label-primary);cursor:pointer;border-radius:999px;padding:4px 14px;font-size:12px;font-weight:600;transition:background-color .16s,border-color .16s}.wzPwIW_primary:hover:not(:disabled){background:color-mix(in oklab, var(--accent) 26%, transparent)}.wzPwIW_action{border:1px solid var(--border);background:var(--panel-bg);height:30px;color:var(--label-primary);cursor:pointer;border-radius:999px;align-items:center;gap:6px;padding:0 12px;font-size:12px;font-weight:500;transition:background-color .16s,border-color .16s,box-shadow .16s;display:inline-flex}.wzPwIW_action:hover:not(:disabled){background:var(--interactive-hover);border-color:var(--dsw-alias-border-l3,#80808073)}.wzPwIW_action:active:not(:disabled){background:var(--interactive-active)}.wzPwIW_action:disabled{cursor:default;opacity:.45}.wzPwIW_actionPaused{border-color:var(--accent);background:var(--accent-soft)}.wzPwIW_actionPaused:hover:not(:disabled){background:color-mix(in oklab, var(--accent) 26%, transparent)}.wzPwIW_actionIcon{flex:none;width:15px;height:15px}.wzPwIW_statusRow{align-items:center;gap:8px;min-height:20px;display:flex}.wzPwIW_status{font-family:var(--serif);letter-spacing:.02em;font-size:15px;font-weight:600}.wzPwIW_statusError{color:var(--error)}.wzPwIW_gameTimes{color:var(--text-secondary,var(--text-muted));font-variant-numeric:tabular-nums;justify-content:center;gap:16px;font-size:12px;display:flex}.wzPwIW_moveTime{color:var(--text-secondary,var(--text-muted));font-variant-numeric:tabular-nums;margin-left:auto;font-size:11px}.wzPwIW_statusDot{border-radius:50%;flex:none;width:10px;height:10px}.wzPwIW_dotBlack{background:radial-gradient(circle at 35% 30%, var(--stone-black-rim), var(--stone-black-core) 75%)}.wzPwIW_dotWhite{background:radial-gradient(circle at 35% 30%, var(--stone-white-rim), var(--stone-white-core) 75%);border:1px solid oklch(50% .03 60/.4)}.wzPwIW_dotAmber{background:var(--accent)}.wzPwIW_dotError{background:var(--error)}.wzPwIW_dotNeutral{background:var(--label-tertiary)}.wzPwIW_dotPulse{animation:1.6s ease-in-out infinite wzPwIW_dot-pulse}@keyframes wzPwIW_dot-pulse{0%,to{opacity:1}50%{opacity:.35}}.wzPwIW_retry{border:1px solid var(--error);background:color-mix(in oklab, var(--error) 12%, transparent);color:var(--error);cursor:pointer;border-radius:999px;padding:2px 12px;font-size:12px;transition:background-color .16s}.wzPwIW_retry:hover{background:color-mix(in oklab, var(--error) 24%, transparent)}.wzPwIW_hint{color:var(--label-tertiary);text-align:center;min-height:14px;font-size:11px}.wzPwIW_bottomBar{flex-wrap:wrap;justify-content:center;align-items:center;gap:10px;width:100%;margin-top:6px;display:flex}.wzPwIW_board{aspect-ratio:1;background-color:var(--wood-base);background-image:repeating-linear-gradient(90deg, oklch(66% .09 70/.14) 0 1px, transparent 1px 6px), radial-gradient(120% 60% at 50% 0%, oklch(86% .08 80/.35), transparent 60%), radial-gradient(130% 130% at 50% 50%, transparent 55%, oklch(45% .06 55/.3)), linear-gradient(90deg, transparent calc(50% - .5px), var(--grid-ink) calc(50% - .5px), var(--grid-ink) calc(50% + .5px), transparent calc(50% + .5px)), linear-gradient(to bottom, transparent calc(50% - .5px), var(--grid-ink) calc(50% - .5px), var(--grid-ink) calc(50% + .5px), transparent calc(50% + .5px));user-select:none;background-repeat:repeat,no-repeat,no-repeat,repeat-x,repeat-y;background-size:auto,auto,auto,6.66667% 100%,100% 6.66667%;border-radius:12px;grid-template-columns:repeat(15,1fr);width:100%;max-width:560px;display:grid;overflow:hidden;box-shadow:0 1px 2px oklch(20% .03 50/.4),0 10px 24px oklch(20% .03 50/.28)}.wzPwIW_cell{cursor:pointer;background:0 0;border:none;padding:0;position:relative}.wzPwIW_cell:disabled{cursor:default}.wzPwIW_cell:hover:not(:disabled){background:oklch(100% .02 85/.16)}.wzPwIW_cell:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px}.wzPwIW_stone{pointer-events:none;border-radius:50%;animation:.18s cubic-bezier(.25,1,.4,1) wzPwIW_stone-pop;position:absolute;inset:8%}@keyframes wzPwIW_stone-pop{0%{opacity:.6;transform:scale(.85)}to{opacity:1;transform:scale(1)}}.wzPwIW_stoneBlack{background:radial-gradient(circle at 35% 30%, var(--stone-black-rim), var(--stone-black-core) 75%);box-shadow:0 1px 2px oklch(15% .02 50/.6),inset 0 1px 1px oklch(90% .02 80/.25)}.wzPwIW_stoneWhite{background:radial-gradient(circle at 35% 30%, var(--stone-white-rim), var(--stone-white-core) 75%);box-shadow:0 1px 2px oklch(30% .03 55/.45),inset 0 -1px 1px oklch(50% .03 60/.35)}.wzPwIW_preview{opacity:0;transition:opacity .16s;animation:none}.wzPwIW_cell:hover:not(:disabled) .wzPwIW_preview,.wzPwIW_cell:focus-visible .wzPwIW_preview{opacity:.45}.wzPwIW_lastMove:after{content:\"\";background:var(--cinnabar);border-radius:50%;width:22%;height:22%;position:absolute;top:10%;right:10%;box-shadow:0 0 0 1px oklch(30% .05 30/.35)}.wzPwIW_hoshi{background:var(--hoshi-ink);pointer-events:none;border-radius:50%;width:24%;height:24%;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}.wzPwIW_field{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}.wzPwIW_promptArea{border:1px solid var(--border);background:var(--well-bg);border-radius:10px;flex-direction:column;gap:8px;padding:10px;display:flex}.wzPwIW_promptTitle{color:var(--label-secondary);font-size:12px;font-weight:600}.wzPwIW_promptTextarea{box-sizing:border-box;border:1px solid var(--border);background:var(--well-bg);width:100%;color:inherit;resize:vertical;border-radius:8px;padding:8px;font-family:inherit;font-size:12px;line-height:1.5;transition:border-color .16s}.wzPwIW_promptActions{align-items:center;gap:8px;display:flex}.wzPwIW_flash{color:var(--success);font-size:12px}.wzPwIW_reasoningList{border:1px solid var(--border);background:var(--well-bg);border-radius:10px;flex-direction:column;max-height:320px;padding:6px 10px;display:flex;overflow-y:auto}.wzPwIW_reasoningTitle{color:var(--label-secondary);padding:4px 0 6px;font-size:12px;font-weight:600}.wzPwIW_reasoningItem+.wzPwIW_reasoningItem{border-top:1px solid var(--border-soft)}.wzPwIW_reasoningHeader{box-sizing:border-box;width:100%;color:inherit;text-align:left;cursor:pointer;background:0 0;border:none;border-radius:6px;align-items:baseline;gap:8px;padding:5px 2px;font-size:12px;font-weight:600;transition:background-color .15s;display:flex}.wzPwIW_reasoningHeader:hover{background:var(--interactive-hover)}.wzPwIW_chevron{font-size:10px;transition:transform .15s;display:inline-block}.wzPwIW_chevronOpen{transform:rotate(90deg)}.wzPwIW_reasoningCoord{opacity:.7;margin-left:6px;font-weight:400}.wzPwIW_errorText{color:var(--error);font-weight:400}.wzPwIW_reasoningText{white-space:pre-wrap;word-break:break-word;color:var(--label-secondary);background:var(--well-bg);border-radius:6px;margin:6px 0 2px;padding:8px;font-family:inherit;font-size:11px;line-height:1.5}.wzPwIW_action:focus-visible,.wzPwIW_ghost:focus-visible,.wzPwIW_primary:focus-visible,.wzPwIW_retry:focus-visible,.wzPwIW_segButton:focus-visible,.wzPwIW_reasoningHeader:focus-visible,.wzPwIW_select:focus-visible,.wzPwIW_promptTextarea:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}@container wzPwIW_gomoku (width<=960px){.wzPwIW_inner{flex-direction:column}.wzPwIW_inner>.wzPwIW_boardColumn{order:0;width:100%}.wzPwIW_inner>.wzPwIW_sidePanel{flex-shrink:1;width:100%}.wzPwIW_inner>.wzPwIW_sidePanel:first-child{order:1}.wzPwIW_inner>.wzPwIW_sidePanel:last-child{order:2}}@media (prefers-reduced-motion:reduce){.wzPwIW_stone,.wzPwIW_dotPulse{animation:none}.wzPwIW_segButton,.wzPwIW_action,.wzPwIW_ghost,.wzPwIW_primary,.wzPwIW_retry,.wzPwIW_preview,.wzPwIW_chevron,.wzPwIW_select,.wzPwIW_promptTextarea{transition:none}}" } } })
});

//# sourceMappingURL=client.js.map
import {
	event_types,
	eventSource,
	saveSettingsDebounced,
} from "../../../../../script.js";
import {
	extension_settings,
	renderExtensionTemplateAsync,
} from "../../../../extensions.js";
import { t } from "../../../../i18n.js";
import {
	defaultSettings,
	extensionFolderPath,
	extensionName,
} from "../constants.js";

function setSheldHidden(hidden) {
	const settings = extension_settings[extensionName];
	settings.hideSheld = hidden;
	$("#prome-hide-sheld").prop("checked", hidden);
	document.body.classList.toggle("prome-hide-sheld", hidden);
	saveSettingsDebounced();
}

function measureQuickReplyHeight(bar, limit) {
	const buttons = [...bar.querySelectorAll(".qr--button")]
		.map((button) => button.getBoundingClientRect())
		.filter((rect) => rect.width > 0 && rect.height > 0)
		.sort((left, right) => left.top - right.top);
	let rows = 0;
	let bottom = -Infinity;

	// Buttons on the same wrapped row overlap vertically.
	for (const button of buttons) {
		if (button.top >= bottom && ++rows > limit) {
			const style = getComputedStyle(bar);
			return (
				bottom -
				bar.getBoundingClientRect().top +
				bar.scrollTop +
				(parseFloat(style.paddingBottom) || 0) +
				(parseFloat(style.borderBottomWidth) || 0)
			);
		}
		bottom = Math.max(bottom, button.bottom);
	}

	return Infinity;
}

function initSheldLayout(settings) {
	const sheld = document.getElementById("sheld");
	const form = document.getElementById("form_sheld");
	const sendForm = document.getElementById("send_form");
	const limitRows = document.getElementById("prome-limit-quick-replies");
	if (!sheld || !form || !sendForm || !limitRows) return;

	const rowSettings = document.getElementById("prome-quick-reply-settings");
	const viewport = window.visualViewport;
	let frame = null;

	function applyLayout() {
		frame = null;
		const active = document.body.classList.contains("prome-vn-active");
		const height = viewport?.height ?? window.innerHeight;
		const customHeight = active && settings.sheldHeightPercent > 0;
		sheld.classList.toggle("prome-custom-sheld-height", customHeight);
		if (customHeight) {
			const offset =
				viewport?.scale === 1
					? Math.max(
							0,
							document.documentElement.clientHeight -
								height -
								viewport.offsetTop,
						)
					: 0;
			sheld.style.setProperty(
				"--prome-sheld-height",
				`${(height * settings.sheldHeightPercent) / 100}px`,
			);
			sheld.style.setProperty("--prome-sheld-viewport-height", `${height}px`);
			sheld.style.setProperty("--prome-sheld-viewport-offset", `${offset}px`);
		} else {
			sheld.style.removeProperty("--prome-sheld-height");
			sheld.style.removeProperty("--prome-sheld-viewport-height");
			sheld.style.removeProperty("--prome-sheld-viewport-offset");
		}

		if (!active || !settings.limitQuickReplyRows) return;
		const bar = sendForm.querySelector(":scope > #qr--bar");
		if (!bar?.clientWidth) return;
		const rows =
			height <= settings.quickReplyCompactHeight
				? settings.quickReplyCompactRows
				: settings.quickReplyRows;
		// Leave space for both the composer and the chat above it.
		const available =
			sheld.clientHeight - (form.offsetHeight - bar.offsetHeight);
		const cap = Math.max(
			0,
			Math.min(
				measureQuickReplyHeight(bar, rows),
				sheld.clientHeight / 2,
				available,
			),
		);
		const maxHeight = `${Math.ceil(cap)}px`;
		if (
			bar.style.getPropertyValue("--prome-quick-reply-height") !== maxHeight
		) {
			bar.style.setProperty("--prome-quick-reply-height", maxHeight);
		}
	}

	function scheduleLayout() {
		if (frame === null) frame = window.requestAnimationFrame(applyLayout);
	}

	function syncQuickReplySetting() {
		limitRows.checked = settings.limitQuickReplyRows;
		rowSettings.hidden = !limitRows.checked;
		document.body.classList.toggle(
			"prome-limit-quick-replies",
			limitRows.checked,
		);
	}
	limitRows.addEventListener("change", () => {
		settings.limitQuickReplyRows = limitRows.checked;
		syncQuickReplySetting();
		saveSettingsDebounced();
		scheduleLayout();
	});
	syncQuickReplySetting();

	for (const [id, key] of [
		["prome-sheld-height", "sheldHeightPercent"],
		["prome-quick-reply-rows", "quickReplyRows"],
		["prome-quick-reply-compact-rows", "quickReplyCompactRows"],
		["prome-quick-reply-compact-height", "quickReplyCompactHeight"],
	]) {
		const input = document.getElementById(id);
		const normalize = (value) => {
			const number = parseFloat(value);
			return Number.isFinite(number)
				? Math.min(
						Number(input.max),
						Math.max(Number(input.min), Math.round(number)),
					)
				: defaultSettings[key];
		};
		settings[key] = normalize(settings[key]);
		input.value = settings[key];
		input.addEventListener("change", () => {
			settings[key] = normalize(input.value);
			input.value = settings[key];
			saveSettingsDebounced();
			scheduleLayout();
		});
	}

	const mutations = new MutationObserver((records) => {
		if (
			records.some(({ target }) => {
				const element =
					target instanceof Element ? target : target.parentElement;
				return (
					target === document.body ||
					target === sendForm ||
					element?.closest("#qr--bar")
				);
			})
		) {
			scheduleLayout();
		}
	});
	mutations.observe(document.body, {
		attributes: true,
		attributeFilter: ["class"],
	});
	mutations.observe(sendForm, {
		childList: true,
		subtree: true,
		characterData: true,
		attributes: true,
		attributeFilter: ["class", "style", "hidden"],
	});
	const resize = new ResizeObserver(scheduleLayout);
	resize.observe(sheld);
	resize.observe(form);
	window.addEventListener("resize", scheduleLayout);
	viewport?.addEventListener("resize", scheduleLayout);
	viewport?.addEventListener("scroll", scheduleLayout);
	void document.fonts?.ready.then(scheduleLayout);
	scheduleLayout();
}

async function initTraditionalVN(settings) {
	const chat = document.getElementById("chat");
	const wand = document.getElementById("extensionsMenu");
	if (!chat || !wand) return;

	const html = await renderExtensionTemplateAsync(
		`third-party/${extensionName}/html`,
		"wand_buttons",
	);
	const menuItem = $(html).appendTo(wand);
	const historyButton = menuItem.find("#prome-wand-chat-history");
	const historyLabel = historyButton.find("span");

	function showHistory(show) {
		document.body.classList.toggle("prome-chat-history-open", show);
		historyLabel.text(show ? t`Show latest message` : t`Show chat history`);
	}

	function applyMode() {
		document.body.classList.toggle(
			"prome-traditional-vn",
			settings.showOnlyLastMessage,
		);
		showHistory(false);
	}

	historyButton.on("click", () => {
		const distanceFromBottom =
			chat.scrollHeight - chat.clientHeight - chat.scrollTop;
		const show = !document.body.classList.contains("prome-chat-history-open");
		showHistory(show);
		chat.scrollTop = chat.scrollHeight - chat.clientHeight - distanceFromBottom;
	});

	$("#prome-sheld-last_mes")
		.prop("checked", settings.showOnlyLastMessage)
		.on("change", (event) => {
			settings.showOnlyLastMessage = event.target.checked;
			applyMode();
			saveSettingsDebounced();
		});
	eventSource.on(event_types.CHAT_CHANGED, () => showHistory(false));
	$("#prome-enable-vn").on("click", () => showHistory(false));
	applyMode();
}

// --- Module Lifecycle ---
export async function initSheldModule() {
	try {
		const html = await $.get(`${extensionFolderPath}/html/modules/sheld.html`);
		$("#prome-module-settings").append(html);
		const settings = extension_settings[extensionName];
		initSheldLayout(settings);
		await initTraditionalVN(settings);
	} catch (error) {
		console.error(
			`[${extensionName}] Failed to load sheld module settings:`,
			error,
		);
	}

	const settings = extension_settings[extensionName];

	// Sync UI state with settings
	$("#prome-hide-sheld").prop("checked", settings.hideSheld);

	// Bind event handlers
	$("#prome-hide-sheld").on("change", (event) => {
		setSheldHidden(event.target.checked);
	});

	window.addEventListener(
		"keydown",
		(event) => {
			if (event.defaultPrevented || event.isComposing || event.metaKey) return;
			const controlF1 =
				event.key === "F1" && event.ctrlKey && !event.altKey && !event.shiftKey;
			const altShiftH =
				event.code === "KeyH" &&
				event.altKey &&
				event.shiftKey &&
				!event.ctrlKey;
			if (!controlF1 && !altShiftH) return;
			event.preventDefault();
			if (!event.repeat) setSheldHidden(!settings.hideSheld);
		},
		{ capture: true },
	);

	document.body.classList.toggle("prome-hide-sheld", settings.hideSheld);

	if (settings.hideSheld) {
		toastr.info(
			"Head to Extensions > Prome (Visual Novel Extension) > Sheld Settings and uncheck 'Hide Sheld' to show it again.",
			"Sheld is currently hidden by the Prome Visual Novel Extension.",
		);
	}
}

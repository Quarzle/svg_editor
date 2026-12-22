let activeTool = "rect";
let selectedElements = new Set();
let drawingElement = null;
let drawStart = null;
let drawingPointerId = null;
let selectionDrag = null;

const undoButton = document.getElementById("undoButton");
const redoButton = document.getElementById("redoButton");
const newButton = document.getElementById("newButton");

const toolButtons = document.querySelectorAll("[data-tool]");
const fillInput = document.getElementById("fillInput");
const strokeInput = document.getElementById("strokeInput");
const strokeWidthInput = document.getElementById("strokeWidthInput");
const deleteButton = document.getElementById("deleteButton");

const up1Button = document.getElementById("up1Button");
const down1Button = document.getElementById("down1Button");
const toTopButton = document.getElementById("toTopButton");
const toBottomButton = document.getElementById("toBottomButton");

const SVG_NS = "http://www.w3.org/2000/svg";
const SHAPE_SELECTOR = "rect, circle, line, ellipse, polygon, path, text";

const selectionBox = document.createElementNS(SVG_NS, "rect");
selectionBox.classList.add("selection_box");
selectionBox.setAttribute("fill", "rgba(50, 120, 255, 0.1)");
selectionBox.setAttribute("stroke", "#3278ff");
selectionBox.setAttribute("stroke-dasharray", "4 3");
selectionBox.setAttribute("pointer-events", "none");
selectionBox.style.display = "none";
svg.appendChild(selectionBox);


function captureHistoryState() {
	const layers = getLayers();

	// Exclude selection styling from the saved document.
	const markup = layers.map((element) => {
		const clone = element.cloneNode(true);
		clone.removeAttribute("data-selected");
		return clone.outerHTML;
	}).join("");

	return {
		markup,
		selectedIndices: layers
			.map((element, index) =>
				selectedElements.has(element) ? index : -1
			)
			.filter((index) => index !== -1)
	};
}

let history = [captureHistoryState()];
let historyIndex = 0;
let historyTimer = null;

function updateHistoryButtons() {
	undoButton.disabled = historyIndex === 0;
	redoButton.disabled = historyIndex === history.length - 1;
}

function commitHistory() {
	clearTimeout(historyTimer);
	historyTimer = null;

	const nextState = captureHistoryState();
	const currentState = history[historyIndex];

	// If only the selection changed, update the current snapshot without
	// adding an undo step.
	if (nextState.markup === currentState.markup) {
		history[historyIndex] = nextState;
		updateHistoryButtons();
		return;
	}

	history = history.slice(0, historyIndex + 1);
	history.push(nextState);
	historyIndex++;
	updateHistoryButtons();
}

// Debounce frequent input events, such as dragging a color control.
function scheduleHistoryCommit() {
	clearTimeout(historyTimer);
	historyTimer = setTimeout(commitHistory, 300);
}

function restoreHistoryState(state) {
	// Remove the current drawing but keep the temporary selection box.
	getLayers().forEach((element) => element.remove());

	const parsedSvg = document.createElementNS(SVG_NS, "svg");
	parsedSvg.innerHTML = state.markup;

	[...parsedSvg.children].forEach((element) => {
		svg.appendChild(document.importNode(element, true));
	});

	const layers = getLayers();
	updateSelection(
		state.selectedIndices
			.map((index) => layers[index])
			.filter(Boolean)
	);

	updateHistoryButtons();
}

function undo() {
	// Include any pending styling change before moving back in history.
	if (historyTimer !== null) commitHistory();
	if (historyIndex === 0) return;

	historyIndex--;
	restoreHistoryState(history[historyIndex]);
}

function redo() {
	if (historyTimer !== null) commitHistory();
	if (historyIndex >= history.length - 1) return;

	historyIndex++;
	restoreHistoryState(history[historyIndex]);
}

undoButton.addEventListener("click", undo);
redoButton.addEventListener("click", redo);
updateHistoryButtons();

function updateSelection(elements) {
	selectedElements.forEach((element) => {
		element.removeAttribute("data-selected");
	});

	selectedElements = new Set(
		elements.filter((element) => element && svg.contains(element))
	);

	selectedElements.forEach((element) => {
		element.setAttribute("data-selected", "true");
	});

	const primary = [...selectedElements].at(-1);
	if (primary) {
		fillInput.value = primary.getAttribute("fill") || "#000000";
		strokeInput.value = primary.getAttribute("stroke") || "#000000";
		strokeWidthInput.value =
			primary.getAttribute("stroke-width") || "2";
	}

	deleteButton.disabled = selectedElements.size === 0;
	updateLayerButtons();
}

function getShapeFromTarget(target) {
	const shape = target.closest?.(SHAPE_SELECTOR);
	return shape && svg.contains(shape) ? shape : null;
}

function setSelected(element) {
	updateSelection(element ? [element] : []);
}

function getRectGeometry(rect) {
	const x1 = Number(rect.getAttribute("x")) || 0;
	const y1 = Number(rect.getAttribute("y")) || 0;
	const x2 = x1 + (Number(rect.getAttribute("width")) || 0);
	const y2 = y1 + (Number(rect.getAttribute("height")) || 0);
	return {
		left: Math.min(x1, x2), top: Math.min(y1, y2),
		right: Math.max(x1, x2), bottom: Math.max(y1, y2)
	};
}

function hasNonzeroSize(element) {
	switch (element.tagName.toLowerCase()) {
		case "rect":
			return Number(element.getAttribute("width")) > 0 &&
				Number(element.getAttribute("height")) > 0;
		case "circle":
			return Number(element.getAttribute("r")) > 0;
		case "line":
			return Number(element.getAttribute("x1")) !==
				Number(element.getAttribute("x2")) ||
				Number(element.getAttribute("y1")) !==
				Number(element.getAttribute("y2"));
		default:
			return element.getBBox().width > 0 || element.getBBox().height > 0;
	}
}

toolButtons.forEach((button) => {
	button.addEventListener("click", () => {
		activeTool = button.dataset.tool;

		toolButtons.forEach((item) => {
			item.setAttribute("aria-pressed", String(item === button));
		});
	});
});


svg.addEventListener("pointerdown", (event) => {
	if (event.button === 2) {
		event.preventDefault();

		const shapeAtStart = getShapeFromTarget(event.target);
		const point = screenToSvg(event.clientX, event.clientY);
		const movingSelection =
			shapeAtStart && selectedElements.has(shapeAtStart);

		svg.setPointerCapture(event.pointerId);

		selectionDrag = {
			pointerId: event.pointerId,
			start: point,
			shapeAtStart,
			addToSelection: event.shiftKey,
			moved: false,
			mode: movingSelection ? "move" : "marquee",
			originalTransforms: movingSelection
				? new Map(
					[...selectedElements].map((element) => [
						element,
						element.getAttribute("transform") || ""
					])
				)
				: null
		};

		if (!movingSelection) {
			selectionBox.setAttribute("x", point.x);
			selectionBox.setAttribute("y", point.y);
			selectionBox.setAttribute("width", "0");
			selectionBox.setAttribute("height", "0");
			selectionBox.style.display = "none";
		}
		return;
	}

	if (event.button !== 0 ||
		!["rect", "circle", "line", "text"].includes(activeTool)) return;

	event.preventDefault();
	svg.setPointerCapture(event.pointerId);
	drawingPointerId = event.pointerId;
	drawStart = screenToSvg(event.clientX, event.clientY);

	const style = {
		fill: activeTool === "line" ? "none" : fillInput.value,
		stroke: strokeInput.value,
		"stroke-width": strokeWidthInput.value
	};

	switch (activeTool) {
		case "rect": {
			drawingElement = document.createElementNS(SVG_NS, "rect");
			drawingElement.setAttribute("x", drawStart.x);
			drawingElement.setAttribute("y", drawStart.y);
			drawingElement.setAttribute("width", "0");
			drawingElement.setAttribute("height", "0");
			break;
		}
		case "circle": {
			drawingElement = document.createElementNS(SVG_NS, "circle");
			drawingElement.setAttribute("cx", drawStart.x);
			drawingElement.setAttribute("cy", drawStart.y);
			drawingElement.setAttribute("r", "0");
			break;
		}
		case "line": {
			drawingElement = document.createElementNS(SVG_NS, "line");
			drawingElement.setAttribute("x1", drawStart.x);
			drawingElement.setAttribute("y1", drawStart.y);
			drawingElement.setAttribute("x2", drawStart.x);
			drawingElement.setAttribute("y2", drawStart.y);
			break;
		}
		case "text": {
			event.preventDefault();

			const point = screenToSvg(event.clientX, event.clientY);
			const value = window.prompt("Enter text:");

			if (value === null || value.trim() === "") return;

			const textElement = document.createElementNS(SVG_NS, "text");
			textElement.setAttribute("x", point.x);
			textElement.setAttribute("y", point.y);
			textElement.setAttribute("fill", fillInput.value);
			textElement.setAttribute("stroke", strokeInput.value);
			textElement.setAttribute("stroke-width", strokeWidthInput.value);
			textElement.setAttribute("font-size", "24");
			textElement.textContent = value;

			svg.appendChild(textElement);
			setSelected(textElement);
			commitHistory();
			break;
		}
	}

	for (const [name, value] of Object.entries(style)) {
		drawingElement.setAttribute(name, value);
	}

	svg.appendChild(drawingElement);
	// The shape is selected only after drawing finishes to avoid css glow
});


svg.addEventListener("pointermove", (event) => {
	if (selectionDrag?.pointerId === event.pointerId) {
		const point = screenToSvg(event.clientX, event.clientY);
		const { start } = selectionDrag;

		if (selectionDrag.mode === "move") {
			const dx = point.x - start.x;
			const dy = point.y - start.y;

			if (dx !== 0 || dy !== 0) {
				selectionDrag.moved = true;
				const translation = `translate(${dx} ${dy})`;

				for (const [element, originalTransform]
					of selectionDrag.originalTransforms) {
					element.setAttribute(
						"transform",
						originalTransform
							? `${translation} ${originalTransform}`
							: translation
					);
				}
			}
			return;
		}

		// Marquee selection
		const dx = point.x - start.x;
		const dy = point.y - start.y;

		if (Math.hypot(dx, dy) > 2) {
			selectionDrag.moved = true;
			selectionBox.style.display = "";
			selectionBox.setAttribute("x", Math.min(start.x, point.x));
			selectionBox.setAttribute("y", Math.min(start.y, point.y));
			selectionBox.setAttribute("width", Math.abs(dx));
			selectionBox.setAttribute("height", Math.abs(dy));
		}
		return;
	}

	if (!drawingElement || event.pointerId !== drawingPointerId) return;

	const point = screenToSvg(event.clientX, event.clientY);

	switch (activeTool) {
		case "rect":
			drawingElement.setAttribute("x", Math.min(drawStart.x, point.x));
			drawingElement.setAttribute("y", Math.min(drawStart.y, point.y));
			drawingElement.setAttribute(
				"width",
				Math.abs(point.x - drawStart.x)
			);
			drawingElement.setAttribute(
				"height",
				Math.abs(point.y - drawStart.y)
			);
			break;

		case "circle":
			drawingElement.setAttribute(
				"r",
				Math.hypot(point.x - drawStart.x, point.y - drawStart.y)
			);
			break;

		case "line":
			drawingElement.setAttribute("x2", point.x);
			drawingElement.setAttribute("y2", point.y);
			break;
	}
});


function finishRightDrag(event) {
	if (!selectionDrag || event.pointerId !== selectionDrag.pointerId) return;

	const drag = selectionDrag;
	selectionDrag = null;

	if (drag.mode === "move") {
		if (drag.moved) commitHistory();
		return;
	}

	selectionBox.style.display = "none";

	if (!drag.moved) {
		if (drag.addToSelection) {
			if (drag.shapeAtStart) {
				updateSelection([...selectedElements, drag.shapeAtStart]);
			}
		} else {
			setSelected(drag.shapeAtStart);
		}
		return;
	}

	const area = getRectGeometry(selectionBox);
	const hits = [...svg.querySelectorAll(SHAPE_SELECTOR)].filter((shape) => {
		if (shape === selectionBox) return false;

		const box = shape.getBBox();
		return box.x <= area.right &&
			box.x + box.width >= area.left &&
			box.y <= area.bottom &&
			box.y + box.height >= area.top;
	});

	updateSelection(
		drag.addToSelection
			? [...selectedElements, ...hits]
			: hits
	);
}


function finishDrawing(event) {
	if (!drawingElement || event.pointerId !== drawingPointerId) return;

	const finishedElement = drawingElement;
	drawingElement = null;
	drawStart = null;
	drawingPointerId = null;

	if (!hasNonzeroSize(finishedElement)) {
		finishedElement.remove();
		return;
	}

	setSelected(finishedElement);
	commitHistory();
}


svg.addEventListener("pointerup", (event) => {
	finishRightDrag(event);
	finishDrawing(event);
});


svg.addEventListener("pointercancel", (event) => {
	if (selectionDrag?.pointerId === event.pointerId) {
		selectionDrag = null;
		selectionBox.style.display = "none";
	}
	if (drawingElement && event.pointerId === drawingPointerId) {
		drawingElement.remove();
		drawingElement = null;
		drawStart = null;
		drawingPointerId = null;
	}
});


fillInput.addEventListener("input", () => {
	selectedElements.forEach((element) => {
		if (element.tagName.toLowerCase() !== "line") {
			element.setAttribute("fill", fillInput.value);
			scheduleHistoryCommit();
		}
	});
});


strokeInput.addEventListener("input", () => {
	selectedElements.forEach((element) => {
		element.setAttribute("stroke", strokeInput.value);
		scheduleHistoryCommit();
	});
});


strokeWidthInput.addEventListener("input", () => {
	selectedElements.forEach((element) => {
		element.setAttribute("stroke-width", strokeWidthInput.value);
		scheduleHistoryCommit();
	});
});


deleteButton.addEventListener("click", () => {
	selectedElements.forEach((element) => element.remove());
	updateSelection([]);
	scheduleHistoryCommit();
});

document.addEventListener("keydown", (event) => {
	const modifier = event.ctrlKey || event.metaKey;

	if (modifier && event.key.toLowerCase() === "z") {
		event.preventDefault();
		if (event.shiftKey) redo();
		else undo();
		return;
	}

	if (modifier && event.key.toLowerCase() === "y") {
		event.preventDefault();
		redo();
		return;
	}

	if (event.key === "Backspace" || event.key === "Delete") {
		if (selectedElements.size === 0) return;

		selectedElements.forEach((element) => element.remove());
		updateSelection([]);
		commitHistory();
	}
});

// TODO: Change this to a dialogue where import settings can be changed
newButton.addEventListener("click", () => {
	getLayers().forEach((element) => element.remove());
	updateSelection([]);
	commitHistory();
});


// Layers
function getLayers() {
	return [...svg.children].filter((element) =>
		element.matches(SHAPE_SELECTOR) && element !== selectionBox
	);
}

function updateLayerButtons() {
	const layers = getLayers();
	const selected = new Set(
		[...selectedElements].filter((element) => layers.includes(element))
	);

	if (!selected.size) {
		up1Button.disabled = true;
		down1Button.disabled = true;
		toBottomButton.disabled = true;
		toBottomButton.disabled = true;
		return;
	}

	const indices = layers
		.map((layer, index) => selected.has(layer) ? index : -1)
		.filter((index) => index !== -1);

	up1Button.disabled = indices[indices.length - 1] === layers.length - 1;
	down1Button.disabled = indices[0] === 0;
	toTopButton.disabled = up1Button.disabled;
	toBottomButton.disabled = down1Button.disabled;
}

function moveSelectionUpOne() {
	const layers = getLayers();
	const selected = new Set(
		[...selectedElements].filter((element) => layers.includes(element))
	);

	// Iterate back-to-front so each selected layer advances one unselected
	// layer without changing the selected layers' relative order.
	for (let i = layers.length - 2; i >= 0; i--) {
		if (selected.has(layers[i]) && !selected.has(layers[i + 1])) {
			layers[i + 1].after(layers[i]);
		}
	}

	updateLayerButtons();
}

function moveSelectionDownOne() {
	const layers = getLayers();
	const selected = new Set(
		[...selectedElements].filter((element) => layers.includes(element))
	);

	// Iterate front-to-back for the corresponding downward move.
	for (let i = 1; i < layers.length; i++) {
		if (selected.has(layers[i]) && !selected.has(layers[i - 1])) {
			layers[i - 1].before(layers[i]);
		}
	}

	updateLayerButtons();
}

function moveSelectionToTop() {
	const layers = getLayers();
	const selected = new Set(
		[...selectedElements].filter((element) => layers.includes(element))
	);

	layers
		.filter((layer) => selected.has(layer))
		.forEach((layer) => svg.appendChild(layer));

	updateLayerButtons();
}

function moveSelectionToBottom() {
	const layers = getLayers();
	const selected = new Set(
		[...selectedElements].filter((element) => layers.includes(element))
	);
	const firstLayer = layers[0];

	if (!firstLayer) return;

	layers
		.filter((layer) => selected.has(layer))
		.forEach((layer) => svg.insertBefore(layer, firstLayer));

	updateLayerButtons();
}

up1Button.addEventListener("click", moveSelectionUpOne);
down1Button.addEventListener("click", moveSelectionDownOne);
toTopButton.addEventListener("click", moveSelectionToTop);
toBottomButton.addEventListener("click", moveSelectionToBottom);




//TEMPORARY EXPORT:
const exportButton = document.getElementById("exportButton");

exportButton.addEventListener("click", () => {
	const exportedSvg = svg.cloneNode(true);

	exportedSvg.querySelectorAll(".selection_box").forEach((element) => {
		element.remove();
	});
	exportedSvg.querySelectorAll("[data-selected]").forEach((element) => {
		element.removeAttribute("data-selected");
	});

	exportedSvg.setAttribute("xmlns", SVG_NS);

	const svgText = new XMLSerializer().serializeToString(exportedSvg);
	const file = new Blob(
		[`<?xml version="1.0" encoding="UTF-8"?>\n`, svgText],
		{ type: "image/svg+xml;charset=utf-8" }
	);
	const url = URL.createObjectURL(file);

	const link = document.createElement("a");
	link.href = url;
	link.download = "drawing.svg";
	document.body.appendChild(link);
	link.click();
	link.remove();

	setTimeout(() => {
		URL.revokeObjectURL(url)
	}, 2500);
});

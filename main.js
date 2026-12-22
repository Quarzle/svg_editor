const svg = document.getElementById("canvas");

let panStart = null;

[...document.querySelectorAll(".no_menu")].forEach( el => {
	el.addEventListener('contextmenu', e => e.preventDefault());
});

function getViewBox() {
	const values = svg
		.getAttribute("viewBox")
		.trim()
		.split(/[ ,]+/)
		.map(Number);

	return {
		x: values[0],
		y: values[1],
		width: values[2],
		height: values[3]
	};
}

function setViewBox({ x, y, width, height }) {
  	svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
}

function screenToSvg(x, y) {
	const point = svg.createSVGPoint();
	point.x = x;
	point.y = y;
	return point.matrixTransform(svg.getScreenCTM().inverse());
}

function wheelPixels(event) {
	const lineSize = 16;
	const pageSize = svg.clientHeight;

	if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
		return { x: event.deltaX * lineSize, y: event.deltaY * lineSize };
	}
	if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
		return { x: event.deltaX * pageSize, y: event.deltaY * pageSize };
	}
	return { x: event.deltaX, y: event.deltaY };
}

svg.addEventListener("wheel", (event) => {
	event.preventDefault();

	const box = getViewBox();
	const rect = svg.getBoundingClientRect();
	const delta = wheelPixels(event);

	let moving = false;

	// Ctrl + wheel: pan vertically
	if (event.ctrlKey) {
		const dy = delta.y * box.height / rect.height
		setViewBox({ ...box, y: box.y + dy });
		moving = true;
	}

	// Shift + wheel: pan horizontally.
	if (event.shiftKey) {
		const wheelAmount = delta.x || delta.y;
		const dx = wheelAmount * box.width / rect.width;
		setViewBox({ ...box, x: box.x + dx });
		moving = true;
	}

	if (moving) return;
	// otherwise: zoom
	const pointer = screenToSvg(event.clientX, event.clientY);
	const factor = Math.exp(delta.y * 0.001);
	const width = clamp(box.width * factor, 80, 4000);
	const height = clamp(box.height * factor, 60, 3000);
	const scale = width / box.width;

	setViewBox({
		x: pointer.x - (pointer.x - box.x) * scale,
		y: pointer.y - (pointer.y - box.y) * scale,
		width,
		height
	});
}, { passive: false });


svg.addEventListener("pointerdown", (event) => {
	if (event.button !== 1) return; // only accept middle mouse

	event.preventDefault();
	svg.setPointerCapture(event.pointerId);
	svg.classList.add("panning");
	panStart = {
		pointerId: event.pointerId,
		clientX: event.clientX,
		clientY: event.clientY,
		viewBox: getViewBox()
	};
});

svg.addEventListener("pointermove", (event) => {
	if (!panStart || event.pointerId !== panStart.pointerId) return;
	const rect = svg.getBoundingClientRect();
	const { viewBox } = panStart;

	const dx = (event.clientX - panStart.clientX) * viewBox.width / rect.width;
	const dy= (event.clientY - panStart.clientY) * viewBox.height / rect.height;

	setViewBox({
		...viewBox,
		x: viewBox.x - dx,
		y: viewBox.y - dy
	});
});

function endPan(event) {
	svg.classList.remove("panning");
	if (panStart && event.pointerId === panStart.pointerId) {
		panStart = null;
	}
}

svg.addEventListener("pointerup", endPan);
svg.addEventListener("pointercancel", endPan);



let activeTool = "rect";
let selectedElements = new Set();
let drawingElement = null;
let drawStart = null;
let drawingPointerId = null;
let selectionDrag = null;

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
	return { left: Math.min(x1, x2), top: Math.min(y1, y2),
		right: Math.max(x1, x2), bottom: Math.max(y1, y2) };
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
		!["rect", "circle", "line"].includes(activeTool)) return;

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
		case "rect":
			drawingElement = document.createElementNS(SVG_NS, "rect");
			drawingElement.setAttribute("x", drawStart.x);
			drawingElement.setAttribute("y", drawStart.y);
			drawingElement.setAttribute("width", "0");
			drawingElement.setAttribute("height", "0");
			break;

		case "circle":
			drawingElement = document.createElementNS(SVG_NS, "circle");
			drawingElement.setAttribute("cx", drawStart.x);
			drawingElement.setAttribute("cy", drawStart.y);
			drawingElement.setAttribute("r", "0");
			break;

		case "line":
			drawingElement = document.createElementNS(SVG_NS, "line");
			drawingElement.setAttribute("x1", drawStart.x);
			drawingElement.setAttribute("y1", drawStart.y);
			drawingElement.setAttribute("x2", drawStart.x);
			drawingElement.setAttribute("y2", drawStart.y);
			break;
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

	if (drag.mode === "move") return;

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
		}
	});
});


strokeInput.addEventListener("input", () => {
	selectedElements.forEach((element) => {
		element.setAttribute("stroke", strokeInput.value);
	});
});


strokeWidthInput.addEventListener("input", () => {
	selectedElements.forEach((element) => {
		element.setAttribute("stroke-width", strokeWidthInput.value);
	});
});


deleteButton.addEventListener("click", () => {
	selectedElements.forEach((element) => element.remove());
	updateSelection([]);
});

document.addEventListener("keydown", (event) => {
	if (event.key === "Backspace" || event.key === "Delete") {
		selectedElements.forEach((element) => element.remove());
		updateSelection([]);
	}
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
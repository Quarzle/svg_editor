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
let selectedElement = null;
let drawingElement = null;
let drawStart = null;

const toolButtons = document.querySelectorAll("[data-tool]");
const fillInput = document.getElementById("fillInput");
const strokeInput = document.getElementById("strokeInput");
const strokeWidthInput = document.getElementById("strokeWidthInput");
const deleteButton = document.getElementById("deleteButton");


function setSelected(element) {
	selectedElement?.removeAttribute("data-selected");
	selectedElement = element;

	if (selectedElement) {
		selectedElement.setAttribute("data-selected", "true");
		fillInput.value = selectedElement.getAttribute("fill") || "#000000";
		strokeInput.value = selectedElement.getAttribute("stroke") || "#000000";
		strokeWidthInput.value = selectedElement.getAttribute("stroke-width") || "2";
	}

	deleteButton.disabled = !selectedElement;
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
	if (event.button == 0) { //left mouse button
		if (!["rect", "circle", "line"].includes(activeTool)) return;

		event.preventDefault();
		svg.setPointerCapture(event.pointerId);

		drawStart = screenToSvg(event.clientX, event.clientY);

		const style = {
			fill: activeTool === "line" ? "none" : fillInput.value,
			stroke: strokeInput.value,
			"stroke-width": strokeWidthInput.value
		};

		switch (activeTool) {
			case "rect": {
				drawingElement = document.createElementNS(
					"http://www.w3.org/2000/svg",
					"rect"
				);
				drawingElement.setAttribute("x", drawStart.x);
				drawingElement.setAttribute("y", drawStart.y);
				drawingElement.setAttribute("width", "0");
				drawingElement.setAttribute("height", "0");
				break;
			}
			case "circle": {
				drawingElement = document.createElementNS(
					"http://www.w3.org/2000/svg",
					"circle"
				);
				drawingElement.setAttribute("cx", drawStart.x);
				drawingElement.setAttribute("cy", drawStart.y);
				drawingElement.setAttribute("r", "0");
				break;
			}
			case "line": {
				drawingElement = document.createElementNS(
					"http://www.w3.org/2000/svg",
					"line"
				);
				drawingElement.setAttribute("x1", drawStart.x);
				drawingElement.setAttribute("y1", drawStart.y);
				drawingElement.setAttribute("x2", drawStart.x);
				drawingElement.setAttribute("y2", drawStart.y);
				break;
			}
		}

		for (const [name, value] of Object.entries(style)) {
			drawingElement.setAttribute(name, value);
		}

		svg.appendChild(drawingElement);
		setSelected(drawingElement);

	} else if (event.button = 2) { // right mouse button
		event.preventDefault();
		const shape = event.target.closest(
			"rect, circle, line, ellipse, polygon, path, text"	
		);

		setSelected(shape && svg.contains(shape) ? shape : null);
		return;
	}
});

svg.addEventListener("pointermove", (event) => {
	if (!drawingElement || !drawStart) return;

	const point = screenToSvg(event.clientX, event.clientY);

	switch (activeTool) {
		case "rect": {
			drawingElement.setAttribute("x", Math.min(drawStart.x, point.x));
			drawingElement.setAttribute("y", Math.min(drawStart.y, point.y));
			drawingElement.setAttribute("width", Math.abs(point.x - drawStart.x));
			drawingElement.setAttribute("height", Math.abs(point.y - drawStart.y));
			break;
		}
		case "circle": {
			const radius = Math.hypot(point.x - drawStart.x, point.y - drawStart.y);
			drawingElement.setAttribute("r", radius);
			break;
		}
		case "line": {
			drawingElement.setAttribute("x2", point.x);
			drawingElement.setAttribute("y2", point.y);
			break;
		}
	}
});

function finishDrawing() {
	drawingElement = null;
	drawStart = null;
}

svg.addEventListener("pointerup", finishDrawing);
svg.addEventListener("pointercancel", finishDrawing);

fillInput.addEventListener("input", () => {
	if (selectedElement && selectedElement.tagName !== "line") {
		selectedElement.selectedElement("fill", fillInput.value);
	}
});

strokeInput.addEventListener("input", () => {
	selectedElement?.setAttribute("stroke", strokeInput.value);
});

strokeInput.addEventListener("input", () => {
	selectedElement?.setAttribute("stroke-width", strokeWidthInput.value);
});

deleteButton.addEventListener("click", () => {
	selectedElement?.remove();
	setSelected(null);
});
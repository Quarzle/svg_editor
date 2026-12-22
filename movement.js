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


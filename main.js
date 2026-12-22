const editor = document.getElementById("editor");
const handles = [...editor.querySelectorAll(":scope > .resize_handle")];
const svg = document.getElementById("canvas");

function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
};

handles.forEach((handle, index) => {
  handle.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);

    const property = index === 0 ? "--tools-width" : "--properties-width";
    const fallback = index === 0 ? 72 : 240;
    const parsed = parseFloat(
      getComputedStyle(editor).getPropertyValue(property)
    );
    const startWidth = Number.isFinite(parsed) ? parsed : fallback;
    const startX = event.clientX;

    function onMove(moveEvent) {
      const delta = moveEvent.clientX - startX;
      const width = index === 0
        ? clamp(startWidth + delta, 48, 220)
        : clamp(startWidth - delta, 180, 420);

      editor.style.setProperty(property, `${width}px`);
    }

    function onEnd() {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onEnd);
      handle.removeEventListener("pointercancel", onEnd);
    }

    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
  });
});


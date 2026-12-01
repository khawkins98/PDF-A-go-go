// Debug-only navigation timing. Keep the latest composite because the renderer
// clears the display canvas on each pass, even when tiles are still missing.
export class RequestedPagePaint {
  constructor(page, scrollContainer) {
    this.page = page;
    this.scrollContainer = scrollContainer;
    this.time = null;
    this.rects = [];
    this.schedule = this.schedule.bind(this);
    window.addEventListener('scroll', this.schedule, true);
    window.addEventListener('resize', this.schedule);
    document.addEventListener('visibilitychange', this.schedule);
  }

  composite(canvas, rects) {
    this.canvas = canvas;
    this.rects = rects;
    this.schedule();
  }

  schedule() {
    if (this.frame || !this.rects.length || this.time !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (!this.visible()) return;
      // rAF precedes paint. Sample on the following frame, after the browser
      // has had an opportunity to present the visible PDF tile.
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        if (this.visible()) {
          this.time = performance.now();
          this.destroy();
        }
      });
    });
  }

  visible() {
    if (document.hidden || !this.canvas?.isConnected) return false;
    const rect = this.canvas.getBoundingClientRect();
    const clip = this.scrollContainer.getBoundingClientRect();
    const left = Math.max(0, clip.left);
    const top = Math.max(0, clip.top);
    const right = Math.min(innerWidth, clip.right);
    const bottom = Math.min(innerHeight, clip.bottom);
    if (left >= right || top >= bottom) return false;
    return this.rects.some(([x, y, w, h]) =>
      rect.left + (x + w) * rect.width > left && rect.left + x * rect.width < right &&
      rect.top + (y + h) * rect.height > top && rect.top + y * rect.height < bottom
    );
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('scroll', this.schedule, true);
    window.removeEventListener('resize', this.schedule);
    document.removeEventListener('visibilitychange', this.schedule);
    this.rects = [];
    this.canvas = null;
  }
}

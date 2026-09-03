export default function fullCanvasTick(id, opts={}) {
  const canvas = document.getElementById(id);
  const ctx = canvas.getContext("2d");

  let width = canvas.clientWidth;
  let height = canvas.clientHeight;

  opts.setup && opts.setup(canvas, ctx)

  const observer = new ResizeObserver((entries) => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
  });
  observer.observe(canvas)

  function render(time) {
    // Backing store is drawn at device resolution and then scaled back down, so
    // text and thin grid lines stay sharp. Everything downstream still works in
    // CSS pixels.
    const scale = opts.hidpi ? (window.devicePixelRatio || 1) : 1;
    canvas.width = width * scale;
    canvas.height = height * scale;
    if (scale !== 1) {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    }

    opts.tick && opts.tick(canvas, ctx, time)

    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}

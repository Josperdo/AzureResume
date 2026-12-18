// Draws the "privilege path" through the experience/credential nodes and
// lights each stop up as the line reaches it while scrolling.
//
// No dependencies. Without JS the page is still fully readable: the reveal
// styles only apply once this script adds the `js` class to <html>. With
// prefers-reduced-motion, the whole path is drawn immediately.
(() => {
  const journey = document.querySelector(".journey");
  if (!journey) return;

  const svg = journey.querySelector("svg.trace");
  const line = svg.querySelector(".trace-line");
  const ghost = svg.querySelector(".trace-ghost");
  const dots = [...journey.querySelectorAll(".node-dot")];
  const watched = [...journey.querySelectorAll(".stop, .why")];
  if (dots.length < 2) return;

  document.documentElement.classList.add("js");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pathLength = 0;

  // Hop count = edges between nodes, so it stays correct as stops change.
  document.querySelectorAll("[data-hops]").forEach((el) => {
    el.textContent = String(dots.length - 1);
  });

  function centerOf(el, origin) {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2 - origin.left, r.top + r.height / 2 - origin.top];
  }

  // Build a smooth curve through every node, then size the dash to its length.
  function layout() {
    const box = journey.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const pts = dots.map((d) => centerOf(d, box));
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const midY = (y0 + y1) / 2;
      d += ` C ${x0} ${midY}, ${x1} ${midY}, ${x1} ${y1}`;
    }
    line.setAttribute("d", d);
    ghost.setAttribute("d", d);
    pathLength = line.getTotalLength();
    line.style.strokeDasharray = String(pathLength);
    update();
  }

  // Binary search for how much of the path reaches down to a given y.
  function lengthAtY(y) {
    let lo = 0;
    let hi = pathLength;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (line.getPointAtLength(mid).y < y) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  // The line's tip follows a point 60% of the way down the viewport.
  function update() {
    const box = journey.getBoundingClientRect();
    const tipY = reduceMotion ? Infinity : window.innerHeight * 0.6 - box.top;
    let drawn;
    if (tipY >= box.height) drawn = pathLength;
    else if (tipY <= 0) drawn = 0;
    else drawn = lengthAtY(tipY);
    line.style.strokeDashoffset = String(pathLength - drawn);

    for (const el of watched) {
      const r = el.getBoundingClientRect();
      el.classList.toggle("reached", r.top + r.height / 2 - box.top <= tipY);
    }
  }

  let frameQueued = false;
  window.addEventListener("scroll", () => {
    if (frameQueued) return;
    frameQueued = true;
    requestAnimationFrame(() => {
      frameQueued = false;
      update();
    });
  }, { passive: true });
  window.addEventListener("resize", layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  layout();
})();

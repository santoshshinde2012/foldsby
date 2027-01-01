// All coordinates are in the viewBox. Only the drawing primitives emit SVG.
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function drawing(narrow) {
  const width = narrow ? 360 : 800;
  const font = narrow ? 16 : 18;
  const marks = [];
  const path = (d, fill = "none", stroke = "currentColor") =>
    marks.push(`<path d="${d}" fill="${fill}" stroke="${stroke}"/>`);
  const box = (x, y, w, h, fill = "none") =>
    path(`M${x} ${y}h${w}v${h}h-${w}Z`, fill, fill === "none" ? "currentColor" : "none");
  const label = (x, y, value, anchor = "start") =>
    marks.push(
      `<text x="${x}" y="${y}" dy=".33em" text-anchor="${anchor}">${escape(value)}</text>`,
    );
  const center = (x, y, value) => label(x, y, value, "middle");

  function arrow(from, to, y, caption) {
    const sign = Math.sign(to - from);
    path(`M${from} ${y}H${to - sign * 8}`);
    path(`M${to} ${y}l${-sign * 11} -5.5v11Z`, "currentColor", "none");
    if (caption) center((from + to) / 2, y - 15, caption);
  }
  function down(x, y, end) {
    path(`M${x} ${y}V${end - 6}`);
    path(`M${x} ${end}l-5.5 -11h11Z`, "currentColor", "none");
  }
  function folder(x, y, fill = "none") {
    path(`M${x} ${y - 8}h9l3 3h10v13h-22Z`, fill);
  }

  function svg(title, height) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title">
<title id="title">${escape(title)}</title>
<style>
  svg { color: #5061df; background: #fff }
  @media (prefers-color-scheme: dark) { svg { color: #9caaff; background: #0d1117 } }
  text { font: ${font}px ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace; fill: currentColor }
</style>
<defs>
  <pattern id="dots" width="4" height="4" patternUnits="userSpaceOnUse">
    <path fill="currentColor" d="M0 0h1.5v1.5H0ZM2 2h1.5v1.5H2Z"/>
  </pattern>
</defs>
<g stroke-width="${narrow ? 1.5 : 1.75}">
${marks.join("\n")}
</g>
</svg>
`;
  }

  return { narrow, width, path, box, label, center, arrow, down, folder, svg };
}

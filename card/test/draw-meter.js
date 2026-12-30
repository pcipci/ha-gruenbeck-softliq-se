// Draws an invented water meter from its description (src/meter/types/*.json),
// so the reader can be tested and shown without photos of real meters. Loaded
// into the page by meter.mjs.
//   drawMeter(type, reading, { width, height, scale, angle, squeeze, blur, font, dark, cover, play })
// scale: pixels per dial radius, angle in degrees, squeeze: tilt (1 = none),
// cover: hides the dial with this index, play: digits each pointer is off
window.drawMeter = (type, reading, options = {}) => {
  const o = { width: 1200, height: 1600, scale: 62, angle: 0, squeeze: 1, blur: 0, font: "Liberation Sans, Arial", dark: 0, cover: null, play: [0, 0, 0, 0], ...options };
  const canvas = document.createElement("canvas");
  canvas.width = o.width;
  canvas.height = o.height;
  const c = canvas.getContext("2d");
  if (o.blur) c.filter = `blur(${o.blur}px)`;
  const wall = c.createLinearGradient(0, 0, o.width, o.height);
  wall.addColorStop(0, "#cfcac2");
  wall.addColorStop(1, "#a59d92");
  c.fillStyle = wall;
  c.fillRect(0, 0, o.width, o.height);

  const [left, top, right, bottom] = type.view;
  const [mx, my] = [(left + right) / 2, (top + bottom) / 2 - 0.1];
  c.translate(o.width / 2, o.height / 2);
  c.rotate((o.angle * Math.PI) / 180);
  c.scale(o.scale, o.scale * o.squeeze);
  c.translate(-mx, -my);
  const circle = (x, y, r, fill) => {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = fill;
    c.fill();
  };
  const print = (text, x, y, size, squeezeX = 1, weight = "bold", colour = "#15181b") => {
    c.save();
    c.translate(x, y);
    c.scale((size / 100) * squeezeX, size / 100);
    c.font = `${weight} 100px ${o.font}`;
    c.textAlign = "center";
    c.fillStyle = colour;
    c.fillText(text, 0, 36);
    c.restore();
  };
  // Pipe, housing, ring, face
  c.fillStyle = "#a88442";
  c.fillRect(mx - 1.9, my - 30, 3.8, 60);
  const brass = c.createRadialGradient(mx - 3, my - 3, 1, mx, my, 8.6);
  brass.addColorStop(0, "#d9b56c");
  brass.addColorStop(1, "#8f6c30");
  circle(mx, my, 8.4, brass);
  circle(mx, my, 7.3, "#f3f4f4");
  circle(mx, my, 5.95, "#2f67a8");
  circle(mx, my, 5.75, "#dfe2e4");
  print("EXAMPLE  ·  Q3 4", mx, my + 6.62, 0.6, 1, "normal", "#777");

  // Number rolls
  const { digits: row } = type;
  const whole = String(Math.floor(reading)).padStart(row.count, "0");
  c.save();
  c.transform(1, row.slope / row.pitch, 0, 1, 0, -row.x * (row.slope / row.pitch));
  c.fillStyle = "#c9cdd0";
  c.fillRect(row.x - 0.55, row.y - 0.72, (row.count - 1) * row.pitch + 1.1, 1.5);
  [...whole].forEach((d, i) => {
    const x = row.x + i * row.pitch;
    c.fillStyle = "#f1f2f2";
    c.fillRect(x - 0.36, row.y - 0.62, 0.75, 1.25);
    print(d, x, row.y, row.height / 0.72, 0.62);
  });
  c.restore();
  print("m³", row.x + row.count * row.pitch + 0.15, row.y + 0.7, 0.75);

  // Star wheel
  c.save();
  c.translate(type.dials[0].x - 4.9, type.dials[0].y + 0.1);
  for (let i = 0; i < 6; i++) {
    c.rotate(Math.PI / 3);
    c.fillStyle = "#17191b";
    c.fillRect(-0.18, -0.95, 0.36, 0.95);
  }
  c.restore();

  // Dials: pointer first, the digits are printed on the glass above it
  type.dials.forEach((dial, i) => {
    circle(dial.x, dial.y, 1.12, "#e9ebec");
    const turn = ((reading / dial.factor / 10 + o.play[i] / 10) % 1) * 2 * Math.PI;
    c.save();
    c.translate(dial.x, dial.y);
    c.rotate(turn);
    c.beginPath();
    [[0, -0.98], [0.36, -0.2], [0.36, 0.34], [0, 0.48], [-0.36, 0.34], [-0.36, -0.2]].forEach(([x, y]) => c.lineTo(x, y));
    c.fillStyle = "#d3252b";
    c.fill();
    c.restore();
    for (let d = 0; d < 10; d++) {
      const a = (d * Math.PI) / 5;
      print(String(d), dial.x + Math.sin(a) * 0.68, dial.y - Math.cos(a) * 0.68, 0.34, 0.9);
      c.save();
      c.translate(dial.x, dial.y);
      c.rotate(a);
      c.fillStyle = "#15181b";
      c.fillRect(-0.045, -1.08, 0.09, 0.17);
      c.restore();
    }
    print(`×${String(dial.factor).replace("e-", "e")}`, dial.x - 0.5, dial.y - 1.32, 0.36);
    if (o.cover === i) circle(dial.x + 0.2, dial.y, 1.25, "#f3f4f4");
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.filter = "none";
  if (o.dark) {
    c.fillStyle = `rgba(10, 12, 20, ${o.dark})`;
    c.fillRect(0, 0, o.width, o.height);
  }
  return canvas;
};

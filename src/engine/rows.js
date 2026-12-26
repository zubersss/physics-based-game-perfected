// Sends over only the lines of a sheet that have changed. three.js sends the
// whole picture whatever has changed, which for the moving bodies of people was
// more than a megabyte for every frame.
export class Rows {
  constructor(stage, sheets) { this.stage = stage; this.sheets = sheets; this.wide = sheets[0].image.width; this.marks = new Uint8Array(sheets[0].image.height); }
  mark(row) { this.marks[row] = 1; }
  send() {
    const { stage, marks, wide } = this, high = marks.length, made = stage.webgpu && this.sheets.every((t) => stage.renderer.backend.get(t).texture);
    if (!made) for (const t of this.sheets) t.needsUpdate = true;
    else for (let a = 0; a < high; a++) {
      if (!marks[a]) continue; let b = a + 1; while (b < high && (marks[b] || marks[b + 1])) b++;      // one idle line is cheaper to send than a second parcel
      for (const t of this.sheets) stage.device.queue.writeTexture({ texture: stage.renderer.backend.get(t).texture, origin: [0, a] }, t.image.data, { offset: a * wide * 16, bytesPerRow: wide * 16 }, [wide, b - a]);
      a = b;
    }
    marks.fill(0);
  }
}

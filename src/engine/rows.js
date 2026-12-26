// The bone and debris tables are fixed-size float textures. Three's common
// renderer uploads the entire image on needsUpdate, even for one occupied row.
// Keep the full allocation. Limit only the copy from the CPU for these tables.
const tables = new WeakMap();

export function sendRows(texture, end) {
  let table = tables.get(texture);
  if (!table) {
    table = { end: 0, target: null };
    tables.set(texture, table);
  }
  // Several simulation steps can run before a visible draw. Keep the union.
  table.end = Math.max(table.end, end);
  texture.needsUpdate = true;
}

export function installRowUploads(backend) {
  const upload = backend.updateTexture;
  backend.updateTexture = function (texture, options) {
    const table = tables.get(texture);
    if (!table) return upload.call(this, texture, options);

    const gpu = this.get(texture), target = gpu.textureGPU ?? gpu.texture;
    const { image } = options, height = table.end;
    // Always fill a new allocation, including after a device/context reset.
    // The WebGL backend reads options.height, WebGPU reads image.height.
    if (target && table.target === target && height > 0 && height < image.height) {
      const data = image.data.subarray(0, height * image.width * 4);
      options = { ...options, height, image: { ...image, data, height } };
    }
    const result = upload.call(this, texture, options);
    table.target = target;
    table.end = 0;
    return result;
  };
}

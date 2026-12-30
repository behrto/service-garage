/**
 * Gleicht Schatten auf abfotografierten Seiten aus. Ohne diesen Schritt verliert die
 * Texterkennung in dunklen Bereichen ganze Spalten.
 * Ändert die RGBA-Werte direkt; Farben (Stempel, Unterschriften) bleiben erhalten.
 */
export function flattenShadows(rgba: Uint8ClampedArray, width: number, height: number, tile = 32) {
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]

  // Je Kachel die Helligkeit des Papiers schätzen: die helleren Pixel, nicht die Schrift.
  const cols = Math.ceil(width / tile)
  const rows = Math.ceil(height / tile)
  const paper = new Float32Array(cols * rows)
  const histogram = new Uint32Array(256)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      histogram.fill(0)
      let count = 0
      for (let y = r * tile; y < Math.min(height, (r + 1) * tile); y++) {
        for (let x = c * tile; x < Math.min(width, (c + 1) * tile); x++) {
          histogram[gray[y * width + x]]++
          count++
        }
      }
      let value = 255
      for (let seen = 0; value > 0 && (seen += histogram[value]) < count * 0.1; value--);
      paper[r * cols + c] = Math.max(value, 40)
    }
  }

  // Zwischen den Kachelmitten weich überblenden, damit keine Kanten entstehen.
  const at = (pos: number, max: number) => {
    const p = Math.min(Math.max(pos / tile - 0.5, 0), max - 1)
    const low = Math.floor(p)
    return [low, Math.min(low + 1, max - 1), p - low] as const
  }
  for (let y = 0; y < height; y++) {
    const [r0, r1, fy] = at(y, rows)
    for (let x = 0; x < width; x++) {
      const [c0, c1, fx] = at(x, cols)
      const top = paper[r0 * cols + c0] * (1 - fx) + paper[r0 * cols + c1] * fx
      const bottom = paper[r1 * cols + c0] * (1 - fx) + paper[r1 * cols + c1] * fx
      const i = y * width + x
      const gain = 255 / (top * (1 - fy) + bottom * fy)
      rgba[i * 4] *= gain
      rgba[i * 4 + 1] *= gain
      rgba[i * 4 + 2] *= gain
    }
  }
}

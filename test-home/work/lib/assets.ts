/** Every file the site loads lives in public/assets/ (photos, the crumple simulation and its MIT licence). */
export const assetUrl = (file: string) => `/assets/work-gallery/${file}`;

export const VAT_MESH = assetUrl("vertex_animation_textures1_mesh.fbx");
export const VAT_POS = assetUrl("vertex_animation_textures1_pos.exr");

/**
 * fetch() as an ArrayBuffer with progress. A request that stops delivering for `stallMs` is aborted and
 * retried (up to `tries` times), so one dead connection can't keep the archive blank.
 */
export async function fetchBuffer(url: string, onProgress?: (p: number) => void, stallMs = 15000, tries = 3): Promise<ArrayBuffer> {
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    let timer = setTimeout(() => ctrl.abort(), stallMs);
    const poke = () => {
      clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(), stallMs);
    };
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error(`${res.status} ${url}`);
      const total = Number(res.headers.get("content-length")) || 0;
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        poke();
        chunks.push(value);
        loaded += value.byteLength;
        if (total) onProgress?.(Math.min(1, loaded / total));
      }
      clearTimeout(timer);
      const out = new Uint8Array(loaded);
      let o = 0;
      for (const c of chunks) {
        out.set(c, o);
        o += c.byteLength;
      }
      onProgress?.(1);
      return out.buffer;
    } catch (err) {
      clearTimeout(timer);
      if (attempt >= tries) throw err;
    }
  }
}

/** Lossless transport compression; the original remains a compatibility fallback. */
export async function fetchMesh(onProgress?: (p: number) => void): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== "undefined") {
    try {
      const compressed = await fetchBuffer(`${VAT_MESH}.gz.bin`, onProgress, 8000, 1);
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
      return await new Response(stream).arrayBuffer();
    } catch {
      // A missing/corrupt compressed file must not prevent the gallery opening.
    }
  }
  return fetchBuffer(VAT_MESH, onProgress);
}

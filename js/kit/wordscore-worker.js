// Word Garden's sound check, run in a background thread (see wordscore.js). The letter model takes about
// two seconds for a word; here it never holds up the game's drawing or its voice detector, so the screen
// stays smooth and the check is quicker. Audio comes in, letter likelihoods go out; nothing is kept.
const models = {};   // lang -> Promise<{T, model}>

function load({ lang, dir, dtype, transformersUrl, ortDir, modelsDir }) {
  if (!models[lang]) {
    models[lang] = (async () => {
      const T = await import(transformersUrl);
      T.env.allowRemoteModels = false;          // never fetch from the internet
      T.env.allowLocalModels = true;
      T.env.localModelPath = modelsDir;
      const onnx = T.env.backends && T.env.backends.onnx;
      if (onnx && onnx.wasm) { onnx.wasm.wasmPaths = ortDir; onnx.wasm.numThreads = 1; onnx.wasm.proxy = false; }
      const files = {};
      const model = await T.AutoModelForCTC.from_pretrained(dir, {
        dtype, device: "wasm",
        progress_callback: (p) => {
          if (p && p.file && typeof p.loaded === "number" && p.total) {
            files[p.file] = [p.loaded, p.total];
            const v = Object.values(files), got = v.reduce((a, x) => a + x[0], 0), all = v.reduce((a, x) => a + x[1], 0);
            self.postMessage({ type: "progress", lang, p: Math.min(0.99, all ? got / all : 0) });
          }
        },
      });
      // the first run is slow (the engine prepares itself): once now, on half a second of silence
      try { await model({ input_values: new T.Tensor("float32", new Float32Array(8000), [1, 8000]) }); } catch {}
      return { T, model };
    })();
    models[lang].catch(() => { delete models[lang]; });
  }
  return models[lang];
}

self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === "load") {
      await load(m);
      self.postMessage({ type: "ready", lang: m.lang });
    } else if (m.type === "run") {
      const { T, model } = await models[m.lang];
      const out = await model({ input_values: new T.Tensor("float32", m.audio, [1, m.audio.length]) });
      const data = Float32Array.from(out.logits.data);
      self.postMessage({ type: "logits", id: m.id, data, dims: out.logits.dims }, [data.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, lang: m.lang, message: String((err && err.message) || err) });
  }
};

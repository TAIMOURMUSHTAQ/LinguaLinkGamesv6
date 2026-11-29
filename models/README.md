# Models

The MediaPipe model files are included here and served with the app:

- `face_landmarker.task` (Fish Feast, 3.8 MB)
- `hand_landmarker.task` (Firefly Night, Air Letters, Finger Numbers, Balance Tray, 7.8 MB)
- `pose_landmarker_lite.task` (Animal Moves, 5.8 MB)
- `silero_vad_v5.onnx` (voice detector for Balloon Breeze and Sky Glide, 2.3 MB; Silero VAD, MIT, from the npm package
  `@ricky0123/vad-web@0.0.30`; run by ONNX Runtime Web 1.22.0 in `vendor/onnxruntime/`, MIT)

They are loaded once per visit, reused by every level, and cached for offline use by the service worker.
To refresh them, run `bash scripts/fetch-models.sh` (or `scripts\fetch-models.ps1` on Windows).

If a file is missing, the game falls back to Google's public download link. If that also fails, the
game switches to touch mode and says so, so nothing breaks.

## Word Garden's word checks

- `wav2vec2-base-960h-ONNX/` (the sound check, English, 85 MB): Facebook's wav2vec2-base-960h,
  Apache-2.0, in the 4-bit ONNX version made by Xenova (`onnx/model_bnb4.onnx`). Run by
  Transformers.js in `vendor/transformers/`. It gives how likely each letter is in every 20 ms of a try,
  and `js/kit/wordscore.js` compares the target word with its near misses ("tat" for "cat").
  The 8-bit version of the same model (`model_quantized.onnx`) was tried and is **not** used: it
  missed most short words, while the 4-bit version hears them almost exactly like the full model.
- `moonshine-tiny-ONNX/` (English, 28 MB, MIT): a word recogniser, used only if the sound check
  cannot run on a device.

Both are loaded only by Word Garden, once a visit, and cached by the service worker, so only the
first visit downloads them. To fetch the sound check again: `bash scripts/fetch-models.sh`.

### Adding an Urdu sound check

Word Garden uses an Urdu sound check as soon as a folder `wav2vec2-urdu-ONNX/` is here, with
`config.json`, `preprocessor_config.json`, `vocab.json` and `onnx/model_bnb4.onnx`. Until then the
grown-up checks Urdu words, as before. Until it has been tried with real children, an Urdu model only
says "right" or leaves the word to the grown-up; it never says "try again" by itself
(`LANGS.ur.pilot` in `js/kit/wordscore.js`).

The suggested model is `kingabzpro/wav2vec2-60-Urdu-V8` (Apache-2.0, Common Voice Urdu, 44.6% word
error rate on sentences). No ready ONNX version exists, so it has to be converted once, on a computer
that can run PyTorch (the development laptop's security policy blocks PyTorch):

```bash
python -m venv conv && . conv/bin/activate          # Windows: conv\Scripts\activate
pip install "optimum[onnxruntime]" transformers torch
optimum-cli export onnx --model kingabzpro/wav2vec2-60-Urdu-V8 --task automatic-speech-recognition urdu-onnx
python - <<'PY'
# 4-bit weights, as the English model uses (the 8-bit kind loses too much on short words)
import onnx
from onnxruntime.quantization.matmul_4bits_quantizer import MatMul4BitsQuantizer
m = onnx.load("urdu-onnx/model.onnx")
q = MatMul4BitsQuantizer(m, block_size=32, is_symmetric=True)
q.process()
q.model.save_model_to_file("urdu-onnx/model_bnb4.onnx", use_external_data_format=False)
PY
mkdir -p models/wav2vec2-urdu-ONNX/onnx
cp urdu-onnx/config.json urdu-onnx/preprocessor_config.json urdu-onnx/vocab.json models/wav2vec2-urdu-ONNX/
cp urdu-onnx/model_bnb4.onnx models/wav2vec2-urdu-ONNX/onnx/
```

Then check it on recorded Urdu words before trusting it: `tests/e2e/out/score-probe.mjs` shows how the
English model was checked (words said right and with typical swaps).

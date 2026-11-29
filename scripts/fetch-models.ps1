# Windows version of fetch-models.sh. Run from the lingualink-play folder:
#   powershell -ExecutionPolicy Bypass -File scripts\fetch-models.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
New-Item -ItemType Directory -Force -Path models | Out-Null
Invoke-WebRequest -Uri "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task" -OutFile "models\face_landmarker.task"
Invoke-WebRequest -Uri "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" -OutFile "models\hand_landmarker.task"
Invoke-WebRequest -Uri "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task" -OutFile "models\pose_landmarker_lite.task"
# Word Garden's sound check (English): wav2vec2-base-960h, 4-bit ONNX (Apache-2.0)
$W = "models\wav2vec2-base-960h-ONNX"
New-Item -ItemType Directory -Force -Path "$W\onnx" | Out-Null
foreach ($f in @("config.json", "preprocessor_config.json", "vocab.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json", "quantize_config.json", "onnx/model_bnb4.onnx")) {
  Invoke-WebRequest -Uri "https://huggingface.co/Xenova/wav2vec2-base-960h/resolve/main/$f" -OutFile (Join-Path $W $f)
}
Get-ChildItem models\*.task
Write-Host "Done. Fish Feast and Firefly Night will now load their models from .\models."

#!/bin/sh
# Builds dist/ShowcaseAI (Windows x64), the folder the installer puts in place, from Linux, macOS or Windows (Git Bash).
# desktop/setup/setup.iss makes the installer of it, on Windows.
set -eu
export ONNXRUNTIME_NODE_INSTALL=skip
cd "$(dirname "$0")"
NODE_VERSION=${NODE_VERSION:-24.14.0}
FFMPEG_URL=https://files.pythonhosted.org/packages/d9/07/73b19acba7237928a8199c5526d9370b842bf51db457c4cbe835d7d2b9cd/imageio_ffmpeg-0.8.2-py3-none-win_amd64.whl
FFMPEG_SUM=c5d528e1daa9c17c71d7a600c31e1a0983ca739a20dd014159b2b7431b0b1ea7
(cd .. && npm ci --no-audit --no-fund && npm run build)
rm -rf stage && mkdir -p stage runtime ../dist
cp ../package.json ../package-lock.json stage/
(cd stage && npm ci --omit=dev --no-audit --no-fund)
sum() { node -e 'const h=require("crypto").createHash("sha256").update(require("fs").readFileSync(process.argv[1])).digest("hex"); if (h !== process.argv[2]) { console.error(process.argv[1] + " is not the file it should be: " + h); process.exit(1) }' "$1" "$2"; }
if [ ! -f runtime/node.exe ]; then
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/win-x64/node.exe" -o stage/node.exe
  sum stage/node.exe "$(curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | grep ' win-x64/node.exe$' | cut -d' ' -f1)"
  mv stage/node.exe runtime/node.exe
fi
if [ ! -f runtime/ffmpeg.exe ]; then
  curl -fsSL "$FFMPEG_URL" -o stage/ffmpeg.zip
  sum stage/ffmpeg.zip "$FFMPEG_SUM"
  unzip -q -o -j stage/ffmpeg.zip 'imageio_ffmpeg/binaries/*.exe' -d stage/ffmpeg
  mv stage/ffmpeg/*.exe runtime/ffmpeg.exe
  rm stage/ffmpeg.zip
fi
# The narrator, so it speaks without a download and without another program.
mkdir -p runtime/voice
VOICE_URL=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
for f in "kokoro-v1.0.int8.onnx 6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb" "voices-v1.0.bin bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"; do
  set -- $f
  if [ ! -f "runtime/voice/$1" ]; then
    curl -fsSL "$VOICE_URL/$1" -o "stage/$1"
    sum "stage/$1" "$2"
    mv "stage/$1" "runtime/voice/$1"
  fi
done
# The helper that gives desktop programs a desktop of their own. .NET builds it on any system.
dotnet build helper -c Release --nologo -v quiet
cp helper/bin/stage.exe runtime/stage.exe
VERSION=$(node -p "require('../package.json').version")
(cd winres && go run github.com/tc-hib/go-winres@v0.3.3 make --in winres.json --arch amd64 --out ../rsrc --file-version "$VERSION.0" --product-version "$VERSION.0")
OUT=../dist/ShowcaseAI
rm -rf "$OUT" && mkdir -p "$OUT/app/web"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -H=windowsgui" -o "$OUT/ShowcaseAI.exe" .
cp -r ../server ../shared ../notices ../package.json runtime stage/node_modules "$OUT/app/"
cp -r ../web/dist "$OUT/app/web/dist"
# The reader of pictures needs two of the models it comes with.
find "$OUT/app/node_modules/paddle-ocr-onnx-models/models" -type f ! -name 'ch_PP-OCRv4_det_infer.onnx' ! -name 'en_PP-OCRv4_rec.onnx' -delete
find "$OUT" -name '*.map' -type f -delete
# The voice engine brings itself for every system. Only one of them runs here.
find "$OUT/app/node_modules/onnxruntime-node/bin" -type f ! -path '*/win32/x64/*' -delete
find "$OUT" -type d -empty -delete
echo "Built dist/ShowcaseAI"

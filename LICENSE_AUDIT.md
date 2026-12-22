# LICENSE_AUDIT

**ii-paper-scan** の本番配布物（`dist/`）および依存ライブラリに対する監査結果です。

## 1. OpenCV.js（`@techstark/opencv-js@4.12.0-release.1`）内部監査（R01 / R01-2 / R01-3）

- **配布元**: `https://docs.opencv.org/4.12.0/opencv.js`（パッケージ `README.md` 明記）
- **パッチ内容**: `dist/opencv.js.patch` により `Module = {};` → `var Module = {};` の 1 行のみ変更
- **WASM内 `getBuildInformation()` 確認結果**:
  - バージョン: `OpenCV 4.12.0`（ビルド日時 `2025-07-03T12:04:34Z`, `Linux 6.8.0-1030-azure x86_64`）
  - コンパイラ: `/opt/emsdk-portable/upstream/emscripten/em++ (ver 10.0.0)`
  - フラグ: `-s SINGLE_FILE=1 -s USE_PTHREADS=0 -s EXPORTED_FUNCTIONS="['_malloc', '_free']"`
  - ビルドモジュール: `calib3d core dnn features2d flann imgproc js objdetect photo video`（`highgui imgcodecs ml stitching videoio world ts` は無効）
  - 特許制限アルゴリズム: `Non-free algorithms: NO`
  - 組み込み第三者ライブラリ:
    - `zlib 1.3.1`（Zlib License）
    - `libprotobuf 3.19.1`（BSD-3-Clause）
    - `flatbuffers 23.5.9`（Apache-2.0）
    - `Emscripten / musl / LLVM runtime`（MIT OR NCSA, MIT, Apache-2.0 WITH LLVM-exception）
  - `imgcodecs` が `Disabled` のため、`libpng` / `libjpeg` / `libtiff` / `libwebp` / `openjpeg` 等の外部画像コーデックライブラリは組み込まれていません。
- **R01-3 公式原文照合結果**:
  - **OpenCV 4.12.0 本体**: `https://github.com/opencv/opencv/blob/4.12.0/LICENSE`（Apache-2.0）および `https://github.com/opencv/opencv/blob/4.12.0/COPYRIGHT`（9団体の著作権者表記＋`Third party copyrights are property of their respective owners.`）を直接取得し、`THIRD_PARTY_LICENSES.md` / `THIRD_PARTY_NOTICES.txt` / `src/data/licenses.ts` へ反映済み。`opencv/4.12.0/NOTICE` はルート直下に存在しない（HTTP 404）。
  - **`zlib 1.3.1`**: `https://github.com/opencv/opencv/blob/4.12.0/3rdparty/zlib/LICENSE`（`1995-2022`）および `https://github.com/opencv/opencv/blob/4.12.0/3rdparty/zlib/zlib.h`（`version 1.3.1, January 22nd, 2024`, `1995-2024`）を直接取得し、双方の年表記を反映済み。直下 `NOTICE` は不在（HTTP 404）。
  - **`libprotobuf 3.19.1`**: `https://github.com/opencv/opencv/blob/4.12.0/3rdparty/protobuf/LICENSE` を直接取得し、既存収録文と一致することを確認済み（本文変更なし）。直下 `NOTICE` は不在（HTTP 404）。
  - **`flatbuffers 23.5.9`**: `https://github.com/opencv/opencv/blob/4.12.0/3rdparty/flatbuffers/LICENSE.txt` を直接取得し、`https://github.com/google/flatbuffers/blob/v23.5.9/LICENSE` と同一内容であることを確認済み。`opencv/4.12.0/3rdparty/flatbuffers/` 直下および `google/flatbuffers@v23.5.9` リポジトリルート直下に `NOTICE` ファイルは存在しない（HTTP 404）。サブディレクトリ配下を含む網羅確認は未実施。
  - **`Emscripten / musl / LLVM runtime`**: 以下を各リポジトリの `main` ブランチから直接取得し、全文を `THIRD_PARTY_NOTICES.txt` および `src/data/licenses.ts` へ収録済み。
    - `https://github.com/emscripten-core/emscripten/blob/main/LICENSE`（MIT / University of Illinois/NCSA Open Source License）
    - `https://github.com/emscripten-core/emscripten/blob/main/system/lib/libc/musl/COPYRIGHT`（MIT License＋コントリビュータ・派生元一覧）
    - `https://github.com/llvm/llvm-project/blob/main/llvm/LICENSE.TXT`（Apache-2.0 WITH LLVM-exception＋Legacy License）
    - ただし `em++ (ver 10.0.0)` は Clang/LLVM コンパイラ表記であり Emscripten SDK 自体の版数とは異なるため、`2025-07-03T12:04:34Z` の OpenCV CI ビルドで使用された厳密な SDK / musl / LLVM バージョン・コミットとの完全一致は**未確認（残存リスク）**です。
  - **著作権者欄の修正**: `THIRD_PARTY_LICENSES.md` および `src/data/licenses.ts` の全19パッケージで、ライセンス本文から自動抽出された不要な条文断片（Apache-2.0条文やMIT免責文の切れ端）を除去し、正式な著作権者表記へ修正済み。
  - コピーレフト（ソース公開義務）なし。無料公開・商用利用・バイナリ再配布可。

## 2. 本番成果物（`dist/`）基準の第三者コード一覧（R03）

| パッケージ | バージョン | ライセンス | 区分 | 出力先 |
| --- | --- | --- | --- | --- |
| `@techstark/opencv-js` | `4.12.0-release.1` | Apache-2.0 | npmランタイム依存 | 直接依存（OpenCV 4.12.0 WASM同梱・用紙検知・台形補正・適応二値化） |
| `jspdf` | `4.2.1` | MIT | npmランタイム依存 | 直接依存（PDF生成・addImageのみ利用） |
| `lucide-react` | `0.546.0` | ISC | npmランタイム依存 | 直接依存（UIアイコン） |
| `react` | `19.3.1` | MIT | npmランタイム依存 | 直接依存（UIフレームワーク） |
| `react-dom` | `19.3.1` | MIT | npmランタイム依存 | 直接依存（DOMレンダリング） |
| `scheduler` | `0.28.0` | MIT | npmランタイム依存 | 間接依存（react-dom経由） |
| `@babel/runtime` | `7.29.20` | MIT | npmランタイム依存 | 間接依存（jspdf経由） |
| `fflate` | `0.8.4` | MIT | npmランタイム依存 | 間接依存（jspdf経由） |
| `fast-png` | `6.4.0` | MIT | npmランタイム依存 | 間接依存（jspdf経由） |
| `iobuffer` | `5.4.0` | MIT | npmランタイム依存 | 間接依存（fast-png経由） |
| `pako` | `2.2.0` | (MIT AND Zlib) | npmランタイム依存 | 間接依存（fast-png経由） |
| `@types/pako` | `2.0.4` | MIT | npmランタイム依存 | 間接依存（fast-png経由・型パッケージ） |
| `workbox-window` | `7.4.1` | MIT | ビルド時出力ランタイム | 本番dist同梱（Service Worker登録・dist/assets/workbox-window.*.js） |
| `workbox-core` | `7.4.1` | MIT | ビルド時出力ランタイム | 本番dist同梱（Service Worker基盤・dist/workbox-*.js） |
| `workbox-precaching` | `7.4.1` | MIT | ビルド時出力ランタイム | 本番dist同梱（プリキャッシュ制御・dist/workbox-*.js） |
| `workbox-routing` | `7.4.1` | MIT | ビルド時出力ランタイム | 本番dist同梱（ルート制御・dist/workbox-*.js） |
| `workbox-strategies` | `7.4.1` | MIT | ビルド時出力ランタイム | 本番dist同梱（キャッシュ戦略・dist/workbox-*.js） |
| `tailwindcss` | `4.3.5` | MIT | ビルド時出力ランタイム | 本番dist生成物（dist/assets/index-*.css ベースCSS・Preflight） |
| `vite` | `8.4.4` | MIT | ビルド時出力ランタイム | 本番distランタイムヘルパー（__vitePreload等） |
| `zlib (OpenCV.js WASM内包)` | `1.3.1` | Zlib | OpenCV WASM内包 | OpenCV 4.12.0 WASM ビルド組み込み（getBuildInformation確認済） |
| `Protocol Buffers / libprotobuf (OpenCV.js WASM内包)` | `3.19.1` | BSD-3-Clause | OpenCV WASM内包 | OpenCV 4.12.0 WASM ビルド組み込み（dnn向け・getBuildInformation確認済） |
| `FlatBuffers (OpenCV.js WASM内包)` | `23.5.9` | Apache-2.0 | OpenCV WASM内包 | OpenCV 4.12.0 WASM ビルド組み込み（builtin/3rdparty・getBuildInformation確認済） |
| `Emscripten / musl / LLVM runtime (OpenCV.js WASMリンク)` | `em++ ver 10.0.0（SDK版数未確認）` | MIT OR NCSA (Emscripten), MIT (musl), Apache-2.0 WITH LLVM-exception (LLVM) | OpenCV WASM内包 | OpenCV.js -s SINGLE_FILE=1 WASMコンパイル・ランタイムリンク |

## 3. 開発・ビルド時のみ使用（`dist/` 非同梱）

| パッケージ | バージョン | ライセンス | 状態 |
| --- | --- | --- | --- |
| `typescript` | `7.1.2` | Apache-2.0 | 開発・ビルド時のみ（`dist/` 非同梱） |
| `vite-plugin-pwa` | `2.0.0` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `@vitejs/plugin-react` | `6.3.1` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `@tailwindcss/vite` | `4.3.5` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `tsx` | `4.23.16` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `@types/node` | `22.20.8` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `@types/react` | `19.3.4` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |
| `@types/react-dom` | `19.3.0` | MIT | 開発・ビルド時のみ（`dist/` 非同梱） |

## 4. 削除済み・除外済みライブラリ（R02 / R09）

- **削除済み（`package.json` から除去）**: `@google/genai`, `express`, `dotenv`, `@types/express`, `autoprefixer`, `esbuild`（直接依存から除去。なお `tsx` の間接依存としての `esbuild` は `devDependencies` 側にのみ存在し `dist/` 非同梱）
- **採用見送り**: `jscanify@1.4.3`（`canvas` / `jsdom` 依存のため不採用）
- **ビルド除外**: `html2canvas`, `canvg`, `dompurify`（`jsPDF` のオプション動的依存。`vite.config.ts` の `resolve.alias` により `src/utils/empty-stub.ts` へ差し替え済み。`dist/` にはコード非同梱）

## 5. 素材確認

- アプリアイコン（`public/favicon.ico`, `pwa-192x192.png`, `pwa-512x512.png`, `apple-touch-icon.png`）: 開発元（八百茄子）提供の添付アイコン（1024×1024 RGBA PNG）から色調・デザイン無改変でリサイズ・ICO変換生成。元添付ファイル（`public/assets/aistudio/`）は公開成果物 `dist/` および GitHub 公開対象から除外済み。80%セーフゾーン外に不透明ピクセルが 17.10% はみ出すため `maskable` 用途は除外。
- UIアイコン: `lucide-react@0.546.0`（ISC License）。
- フォント: OS標準システムフォントのみ（外部取得・同梱フォントなし）。

## 6. 残存未確認事項

- OpenCV 4.12.0 WASM ビルド（`2025-07-03T12:04:34Z`、`producers` セクションなし）の公開CIビルドログ・`/opt/emsdk-portable` 実環境は未確認。JSグルー解析から `Emscripten 1.39.0-1.39.5`（`musl 1.1.15`）が推定候補（`2.0.10` は非該当）であるが、単一のパッチ版・コミットまでは特定できていない。
- `pako@2.2.0`（間接依存・OpenCV内包 `zlib 1.3.1` とは別コンポーネント）: `LICENSE`（MIT：`Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn`）および `lib/zlib/inflate.js`・`lib/zlib/deflate.js` 等の Zlib ライセンス原文（`(C) 1995-2013 Jean-loup Gailly and Mark Adler` / `(C) 2014-2017 Vitaly Puzrin and Andrey Tupitsin`）を公式リポジトリ `nodeca/pako@2.2.0` およびインストール済み実ファイルで一致確認し、`THIRD_PARTY_NOTICES.txt`・`THIRD_PARTY_LICENSES.md`・`src/data/licenses.ts` へ反映済み（R01-4、第3条欠落修正済み）。
- OpenCV 4.12.0 ビルド対象モジュールの全 `.cpp` / `.h` ソースファイル全量に対する自動著作権ヘッダー走査は未実施（代表ファイル・WASM内ソースパス・`ocv_install_3rdparty_licenses`・ディレクトリ内ライセンスファイル9件を重点確認）。
- `dist/` に出力されないビルド・開発ツール全体の再帰的な間接依存は全量監査未実施（本監査スコープ外）。

## 7. 公開前最終監査（R01-5・R01-6）結果

### R01-5：Emscripten / musl / LLVM ランタイム特定および原文照合
- **配布元追跡（確認済み）**: `@techstark/opencv-js@4.12.0-release.1` の `README.md` に `https://docs.opencv.org/4.12.0/opencv.js` 由来と明記。パッチは `this`→`globalThis` および `Module = {}`→`var Module = {}` の2箇所のみ。
- **WASMメタデータ（確認済み）**: `Timestamp: 2025-07-03T12:04:34Z`（`opencv-4.12.0-docs.zip` の `13:30:22Z` より86分前）、`Host: Linux 6.8.0-1030-azure x86_64`、`CMake: 3.22.1`、`C++ Compiler: /opt/emsdk-portable/upstream/emscripten/em++ (ver 10.0.0)`、`producers` カスタムセクションなし（セクション 1, 2, 3, 6, 7, 9, 10, 11 のみ）。
- **JSグルー解析（推定根拠）**:
  - `DYNAMICTOP_PTR` 存在（Emscripten `2.0.3` / 2020-09-10 / PR #12057 で廃止）
  - `_emscripten_get_sbrk_ptr` 存在（`1.38.45` なし、`1.39.0`–`2.0.2` あり、`2.0.3` 廃止）
  - `_emscripten_resize_heap` が `var PAGE_MULTIPLE=65536;var LIMIT=2147483648-PAGE_MULTIPLE;` および `2*newSize` / `(3*newSize+2147483648)/4` を使用（`1.39.0`–`1.39.5` と一致、`1.39.6` で `maxHeapSize` / `overGrownHeapSize` へ変更）
  - → **`emscripten/emsdk:2.0.10` は非該当**。**`Emscripten 1.39.0-1.39.5`**（タグ `8704cf471074`〜`71fe619df891`）が推定候補。
- **ライセンス原文照合（SHA-256確認済み）**:
  - `Emscripten LICENSE`：`1.39.0`〜`2.0.10` および `main` で完全一致（`620a78084fc7`, 5,093 bytes）。
  - `LLVM LICENSE.TXT`：`llvmorg-10.0.0` / `10.0.1` / `11.0.0` および `main` で完全一致（`8d85c1057d74`, 15,141 bytes）。
  - `musl COPYRIGHT`：`1.39.0`〜`2.0.10` は **`musl 1.1.15`**（commit `31cf2bb1bc3a`, `70ca142d257e`, 5,927 bytes、`Copyright © 2005-2014 Rich Felker, et al.` + `Szabolcs Nagy` BSD PRNG/search 条項あり）。`main`（`musl 1.2.6`, commit `4bf5fb7a35c3`, `b870108ec5e7`, 6,196 bytes）と差分があるため、`THIRD_PARTY_NOTICES.txt` および `src/data/licenses.ts` を `musl 1.1.15` 原文へ更新済み。

### R01-6：OpenCV 4.12.0 再帰的NOTICE・第三者著作権表示監査
- **調査範囲（確認済み）**: GitHub API `git/trees/4.12.0?recursive=1`（全9,297ファイル、`truncated: false`）でルート、ビルド対象10モジュール（`calib3d`, `core`, `dnn`, `features2d`, `flann`, `imgproc`, `js`, `objdetect`, `photo`, `video`）、`3rdparty/{zlib,protobuf,flatbuffers,include}` の再帰検索と、WASM内 `/home/ci/opencv/...` 全330ソースパスの抽出、および `CMakeLists.txt` の `ocv_install_3rdparty_licenses` 確認を実施。
- **発見ライセンスファイル（9件）**: `LICENSE`, `COPYRIGHT`, `3rdparty/zlib/LICENSE`, `3rdparty/protobuf/LICENSE`, `3rdparty/flatbuffers/LICENSE.txt`, `3rdparty/include/opencl/LICENSE.txt`（非同梱）, `modules/core/3rdparty/SoftFloat/COPYING.txt`, `modules/dnn/src/torch/COPYRIGHT.txt`, `modules/features2d/3rdparty/mscr/chi_table_LICENSE.txt`。`NOTICE*` ファイルはいずれもなし。
- **追加収録した10コンポーネント（すべてWASM内ソースパス／シンボルで確認済み）**:
  1. `Berkeley SoftFloat Release 3c`（`core/3rdparty/SoftFloat/COPYING.txt`, BSD-3-Clause）
  2. `FDLIBM`（`core/src/softfloat.cpp`, Sun Microsystems Permissive）
  3. `Torch7 / THFile・THDiskFile`（`dnn/src/torch/COPYRIGHT.txt`, BSD-3-Clause）
  4. `chi_table.h / MSCR`（`features2d/3rdparty/mscr/chi_table_LICENSE.txt`, BSD-3-Clause-like）
  5. `FAST Corner Detector`（`features2d/src/fast.cpp`, BSD-3-Clause）
  6. `AGAST Corner Detector`（`features2d/src/agast.cpp`, BSD-3-Clause）
  7. `FLANN`（`flann/include/opencv2/flann/kdtree_index.h`, BSD-2-Clause）
  8. `AprilTag / APRIL Robotics Lab`（`objdetect/src/aruco/apriltag/apriltag_quad_thresh.cpp`, 独立著作権注記）
  9. `SQPnP`（`calib3d/src/sqpnp.cpp`, BSD-3-Clause）
  10. `IPPE`（`calib3d/src/ippe.cpp`, BSD-3-Clause）
- **対象外（非同梱根拠）**: `3rdparty/include/opencl/LICENSE.txt`（`-DWITH_OPENCL=OFF`、WASM内ログ `OpenCL target is not available`）、`3rdparty/quirc`（`HAVE_QUIRC` 無効、WASM内ソースパス0件；`QUIRC_DATA_TYPE_BYTE` はログ文字列のみ）、`imgcodecs`/`videoio`/`highgui`/`ml`/`stitching`/`gapi` 用3rdparty（`build_js.py` で無効・`Disabled`/`Unavailable`）。


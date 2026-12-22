# THIRD_PARTY_LICENSES

本ドキュメントは、**ii-paper-scan**（開発元：八百茄子）の本番ビルド成果物（`dist/`）に含まれる第三者ライブラリ・ランタイム・内包バイナリのライセンス一覧です。

## 1. npmランタイム依存（直接・間接）

| ライブラリ名 | バージョン | ライセンス | 著作権者 | NOTICE | 公式リポジトリ | 用途 |
| --- | --- | --- | --- | --- | --- | --- |
| `@techstark/opencv-js` | `4.12.0-release.1` | Apache-2.0 | OpenCV Contributors（OpenCV 4.12.0公式 `COPYRIGHT` 参照：Intel Corporation, Willow Garage Inc., NVIDIA Corporation, Advanced Micro Devices, Inc., OpenCV Foundation, Itseez Inc., Xperience AI, Shenzhen Institute of Artificial Intelligence and Robotics for Society, Southern University of Science And Technology） | なし（npm同梱なし、`opencv/4.12.0/NOTICE` は HTTP 404） | https://github.com/TechStark/opencv-js / https://github.com/opencv/opencv/tree/4.12.0 | 直接依存（OpenCV 4.12.0 WASM同梱・用紙検知・台形補正・適応二値化） |
| `jspdf` | `4.2.1` | MIT | Copyright (c) 2010-2025 James Hall; Copyright (c) 2015-2025 yWorks GmbH | なし | https://github.com/parallax/jsPDF | 直接依存（PDF生成・addImageのみ利用） |
| `lucide-react` | `0.546.0` | ISC | Copyright (c) 2013-2023 Cole Bemis (Feather); Copyright (c) 2025 Lucide Contributors | なし | https://github.com/lucide-icons/lucide | 直接依存（UIアイコン） |
| `react` | `19.3.1` | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. | なし | https://github.com/react/react | 直接依存（UIフレームワーク） |
| `react-dom` | `19.3.1` | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. | なし | https://github.com/react/react | 直接依存（DOMレンダリング） |
| `scheduler` | `0.28.0` | MIT | Copyright (c) Meta Platforms, Inc. and affiliates. | なし | https://github.com/react/react | 間接依存（react-dom経由） |
| `@babel/runtime` | `7.29.20` | MIT | Copyright (c) 2014-present Sebastian McKenzie and other contributors | なし | https://github.com/babel/babel | 間接依存（jspdf経由） |
| `fflate` | `0.8.4` | MIT | Copyright (c) 2026 Arjun Barrett | なし | https://github.com/101arrowz/fflate | 間接依存（jspdf経由） |
| `fast-png` | `6.4.0` | MIT | Copyright (c) 2015 Michaël Zasso | なし | https://github.com/image-js/fast-png | 間接依存（jspdf経由） |
| `iobuffer` | `5.4.0` | MIT | Copyright (c) 2015 Michaël Zasso | なし | https://github.com/image-js/iobuffer | 間接依存（fast-png経由） |
| `pako` | `2.2.0` | (MIT AND Zlib) | Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn (MIT: `LICENSE`) / (C) 1995-2013 Jean-loup Gailly and Mark Adler; (C) 2014-2017 Vitaly Puzrin and Andrey Tupitsin (Zlib: `lib/zlib/*` ※OpenCV内包zlibとは別コンポーネント) | なし | https://github.com/nodeca/pako | 間接依存（fast-png経由） |
| `@types/pako` | `2.0.4` | MIT | Copyright (c) Microsoft Corporation. | なし | https://github.com/DefinitelyTyped/DefinitelyTyped | 間接依存（fast-png経由・型パッケージ） |

※ `@techstark/opencv-js` の npm パッケージ内 `LICENSE` ファイルは無記入テンプレート（`Copyright [yyyy] [name of copyright owner]`）を含むため、OpenCV 4.12.0 公式 `COPYRIGHT`（https://github.com/opencv/opencv/blob/4.12.0/COPYRIGHT）および `LICENSE`（https://github.com/opencv/opencv/blob/4.12.0/LICENSE）を参照し、`THIRD_PARTY_NOTICES.txt` およびアプリ内ライセンス表示へ著作権者一覧を収録しました。

## 2. ビルド生成物（`dist/`）へ出力されるランタイムコード

| ライブラリ名 | バージョン | ライセンス | 著作権者 | NOTICE | 公式リポジトリ | 出力先／用途 |
| --- | --- | --- | --- | --- | --- | --- |
| `workbox-window` | `7.4.1` | MIT | Copyright 2018 Google LLC | なし | https://github.com/googlechrome/workbox | 本番dist同梱（Service Worker登録・dist/assets/workbox-window.*.js） |
| `workbox-core` | `7.4.1` | MIT | Copyright 2018 Google LLC | なし | https://github.com/googlechrome/workbox | 本番dist同梱（Service Worker基盤・dist/workbox-*.js） |
| `workbox-precaching` | `7.4.1` | MIT | Copyright 2018 Google LLC | なし | https://github.com/googlechrome/workbox | 本番dist同梱（プリキャッシュ制御・dist/workbox-*.js） |
| `workbox-routing` | `7.4.1` | MIT | Copyright 2018 Google LLC | なし | https://github.com/googlechrome/workbox | 本番dist同梱（ルート制御・dist/workbox-*.js） |
| `workbox-strategies` | `7.4.1` | MIT | Copyright 2018 Google LLC | なし | https://github.com/googlechrome/workbox | 本番dist同梱（キャッシュ戦略・dist/workbox-*.js） |
| `tailwindcss` | `4.3.5` | MIT | Copyright (c) Tailwind Labs, Inc. | なし | https://github.com/tailwindlabs/tailwindcss | 本番dist生成物（dist/assets/index-*.css ベースCSS・Preflight） |
| `vite` | `8.4.4` | MIT | Copyright (c) 2019-present, VoidZero Inc. and Vite contributors | なし | https://github.com/vitejs/vite | 本番distランタイムヘルパー（__vitePreload等） |

## 3. OpenCV.js（WASM内包）に組み込まれた第三者コンポーネント（R01-3反映）

同梱している `public/vendor/opencv.js` の WASM データセクション内 `General configuration for OpenCV 4.12.0` より確認した結果です。各コンポーネントの公式原文を `THIRD_PARTY_NOTICES.txt` およびアプリ内ライセンス表示（`src/data/licenses.ts`）へ収録し、**OpenCV 4.12.0 タグで照合済みの原文**と**`main` ブランチ参照（ビルド時厳密版数未確認）**を区別して記載します。

| コンポーネント | バージョン | ライセンス | 著作権表示・確認区分 | NOTICE | 公式リポジトリ・確認先URL | 義務・備考 |
| --- | --- | --- | --- | --- | --- | --- |
| `zlib (OpenCV.js WASM内包)` | `1.3.1` | Zlib | `Copyright (C) 1995-2022 Jean-loup Gailly and Mark Adler`（`3rdparty/zlib/LICENSE`）／`Copyright (C) 1995-2024 Jean-loup Gailly and Mark Adler`（`3rdparty/zlib/zlib.h`）※**OpenCV 4.12.0実ファイル確認済** | 直下なし（HTTP 404） | https://github.com/opencv/opencv/blob/4.12.0/3rdparty/zlib/LICENSE / https://github.com/opencv/opencv/blob/4.12.0/3rdparty/zlib/zlib.h | 双方の年表記を `THIRD_PARTY_NOTICES.txt` へ反映。著作権表示・ライセンス原文保持、改変明示、出所誤認防止。ソース公開義務なし。 |
| `Protocol Buffers / libprotobuf (OpenCV.js WASM内包)` | `3.19.1` | BSD-3-Clause | `Copyright 2008 Google Inc. All rights reserved.`＋生成コード条項 ※**OpenCV 4.12.0公式 `LICENSE` と一致確認済** | 直下なし（HTTP 404） | https://github.com/opencv/opencv/blob/4.12.0/3rdparty/protobuf/LICENSE | 既存収録文のまま変更なし。バイナリ再配布時に著作権表示・条件・免責条項記載、無断推奨禁止。ソース公開義務なし。 |
| `FlatBuffers (OpenCV.js WASM内包)` | `23.5.9` | Apache-2.0 | `Copyright 2014 Google Inc. All rights reserved.` ※**OpenCV 4.12.0 `3rdparty/flatbuffers/LICENSE.txt` 確認済**（`google/flatbuffers@v23.5.9/LICENSE` と同一） | なし（再帰確認済） | https://github.com/opencv/opencv/blob/4.12.0/3rdparty/flatbuffers/LICENSE.txt / https://github.com/google/flatbuffers/tree/v23.5.9 | `3rdparty/flatbuffers/` 全18ファイル（`LICENSE.txt`, `README.md`, `include/flatbuffers/*.h`）を再帰確認済み（`NOTICE` なし）。`google/flatbuffers@v23.5.9` ルート直下も不在（HTTP 404）。 |
| `Emscripten / musl / LLVM runtime (OpenCV.js WASMリンク)` | 推定候補：`Emscripten 1.39.0-1.39.5` / `musl 1.1.15` / `Clang・LLVM 10.0.0`（※厳密パッチ版・CIコミットは**未確認**） | MIT OR NCSA (Emscripten), MIT (musl), Apache-2.0 WITH LLVM-exception (LLVM) | Emscripten authors / Rich Felker et al. (`musl 1.1.15`, `2005-2014`) / LLVM Project | 未確認（CI SDK非公開） | https://github.com/emscripten-core/emscripten/blob/1.39.0/LICENSE / https://github.com/emscripten-core/emscripten/blob/1.39.0/system/lib/libc/musl/COPYRIGHT / https://github.com/llvm/llvm-project/blob/llvmorg-10.0.0/llvm/LICENSE.TXT | JSグルー解析により `1.39.0-1.39.5` が候補（`2.0.10` は非該当）。`Emscripten LICENSE`・`LLVM LICENSE.TXT` は候補版〜`main` 間でSHA-256完全一致。`musl COPYRIGHT` は `1.1.15`（`1.39.0-2.0.10` 共通、`main` の `1.2.6` と差分あり）へ更新済み。 |
| `Berkeley SoftFloat Release 3c (OpenCV.js core内包)` | `Release 3c (2017-02-10)` | BSD-3-Clause | `Copyright 2011, 2012, 2013, 2014, 2015, 2016, 2017 The Regents of the University of California. All rights reserved.` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/core/3rdparty/SoftFloat/COPYING.txt | R01-6追加。CMake `ocv_install_3rdparty_licenses(SoftFloat)` 対象・WASM内 `softfloat`/`softdouble` 確認済み。著作権表示・条件・免責条項保持。 |
| `FDLIBM (OpenCV.js core/src/softfloat.cpp 内包)` | OpenCV 4.12.0 内包版 | Sun Microsystems Permissive (FDLIBM) | `Copyright (C) 1993, 2004 by Sun Microsystems, Inc. All rights reserved.` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/core/src/softfloat.cpp | R01-6追加。`softfloat.cpp` 冒頭の独立ライセンスヘッダー。著作権・許諾表示保持。 |
| `Torch7 / THFile・THDiskFile (OpenCV.js dnn内包)` | OpenCV 4.12.0 内包版 | BSD-3-Clause | Idiap Research Institute / Deepmind Technologies / NEC Laboratories America / NYU（2001-2014） | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/dnn/src/torch/COPYRIGHT.txt | R01-6追加。WASM内に `THDiskFile.cpp` / `torch_importer.cpp` 確認済み。著作権表示・条件・免責条項保持。 |
| `chi_table.h / MSCR (OpenCV.js features2d内包)` | `2007`（OpenCV 4.12.0 内包版） | BSD-3-Clause-like | `Copyright (C) 2007 Per-Erik Forssen, all rights reserved.` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/features2d/3rdparty/mscr/chi_table_LICENSE.txt | R01-6追加。`mser.cpp`（WASM内確認済み）が include、CMake `ocv_install_3rdparty_licenses(mscr)` 対象。原文の Intel Corporation 表記を含め全文収録。 |
| `FAST Corner Detector (OpenCV.js features2d内包)` | OpenCV 4.12.0 内包版 | BSD-3-Clause | `Copyright (c) 2006, 2008 Edward Rosten` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/features2d/src/fast.cpp | R01-6追加。WASM内に `FastFeatureDetector` 確認済み。`fast.cpp` 冒頭のライセンス原文収録。 |
| `AGAST Corner Detector (OpenCV.js features2d内包)` | OpenCV 4.12.0 内包版 | BSD-3-Clause | `Copyright (C) 2010 Elmar Mair` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/features2d/src/agast.cpp | R01-6追加。WASM内に `AgastFeatureDetector` 確認済み。`agast.cpp` 冒頭のライセンス原文収録。 |
| `FLANN (OpenCV.js flann内包)` | OpenCV 4.12.0 内包版 | BSD-2-Clause | `Copyright 2008-2009 Marius Muja; David G. Lowe` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/flann/include/opencv2/flann/kdtree_index.h | R01-6追加。WASM内に `kdtree_index.h` / `miniflann.cpp` 確認済み。BSD-2-Clause 原文収録。 |
| `AprilTag / APRIL Robotics Lab (OpenCV.js objdetect内包)` | OpenCV 4.12.0 内包版 | Apache-2.0（OpenCV LICENSE準拠・独立著作権表示あり） | `Copyright (C) 2013-2016, The Regents of The University of Michigan.` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/objdetect/src/aruco/apriltag/apriltag_quad_thresh.cpp | R01-6追加。WASM内に `apriltag_quad_thresh.cpp` 確認済み。独立著作権・免責注記を収録。 |
| `SQPnP (OpenCV.js calib3d内包)` | OpenCV 4.12.0 内包版 | BSD-3-Clause | `Copyright (c) 2020, George Terzakis` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/calib3d/src/sqpnp.cpp | R01-6追加。WASM内に `sqpnp` 確認済み。BSD-3-Clause 原文収録。 |
| `IPPE (OpenCV.js calib3d内包)` | OpenCV 4.12.0 内包版 | BSD-3-Clause | `Copyright 2017 Toby Collins` | なし | https://github.com/opencv/opencv/blob/4.12.0/modules/calib3d/src/ippe.cpp | R01-6追加。WASM内に `ippe.cpp` 確認済み。BSD-3-Clause 原文収録。 |

### 原文照合ステータス注記
- **実ファイル一致確認済（R01-3 / R01-4 / R01-6）**: セクション1・2のnpmパッケージ全19件のローカル `LICENSE` ファイル、OpenCV 4.12.0 の `COPYRIGHT` / `LICENSE`、`3rdparty/zlib/LICENSE`・`zlib.h`、`3rdparty/protobuf/LICENSE`（正規化一致）、`3rdparty/flatbuffers/LICENSE.txt`（および `google/flatbuffers@v23.5.9/LICENSE` 同一確認）、および R01-6 で追加した10件（SoftFloat / FDLIBM / Torch7 / chi_table.h / FAST / AGAST / FLANN / AprilTag / SQPnP / IPPE）。
- **再帰的NOTICE監査範囲（R01-6）**: `opencv/4.12.0` 全9,297ファイルツリー（`truncated: false`）に対し、ビルド対象10モジュール（`calib3d`, `core`, `dnn`, `features2d`, `flann`, `imgproc`, `js`, `objdetect`, `photo`, `video`）および `3rdparty/{zlib,protobuf,flatbuffers,include}` を再帰検索し、関連ライセンスファイル9件をすべて確認済み（`NOTICE*` ファイルは該当なし）。`3rdparty/include/opencl/LICENSE.txt` は `-DWITH_OPENCL=OFF` により非同梱。
- **ランタイム推定・未確認事項（R01-5）**: `public/vendor/opencv.js`（`2025-07-03T12:04:34Z` ビルド、`producers` セクションなし）は JS グルー解析から `Emscripten 1.39.0-1.39.5`（`musl 1.1.15`）が推定候補です（`2.0.10` は非該当）。`Emscripten LICENSE` と `LLVM LICENSE.TXT` は候補版〜`main` 間で SHA-256 完全一致、`musl COPYRIGHT` は `1.1.15`（`1.39.0-2.0.10` 共通）へ更新済み。ただし厳密なパッチ版・CI ビルドログ・`/opt/emsdk-portable` 実ファイルとの完全一致は**未確認**（残存リスク）です。

> 本アプリ（ii-paper-scan）自身のライセンスはルート直下の `LICENSE`（Copyright © 2026 八百茄子）に定められています。本ファイルは第三者ソフトウェアのライセンス情報のみを記載します。

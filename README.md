# ii-paper-scan

開発元：八百茄子

スマートフォンのカメラで紙の書類を撮影し、用紙の自動検知・四隅の手動調整・台形補正・画像補正・複数ページPDF出力までを**完全ローカル処理**で完結する、無料・広告なし・アカウント不要のPWAドキュメントスキャナーです。

## 主な特徴

- 無料・広告なし・アカウント登録不要
- 完全ローカル処理（画像・PDFの外部送信なし）
- 外部CDN・外部フォント・外部API不使用
- オフライン対応PWA（OpenCV.js / WASM同梱）
- リアルタイム用紙検知（緑枠オーバーレイ）＋四隅ドラッグ調整（拡大ルーペ付き）
- 台形補正（A4比率固定、向きは「縦／横」を自動初期判定＋手動切替可）
- 非破壊の画像補正（オリジナル / カラー強調 / グレースケール / 白黒二値化、明るさ・コントラスト・90度回転）
- 作業データの端末内自動保存・復元（ブラウザ内 IndexedDB、既定オン。設定画面からオフ切替時は画像・編集中データ・PDFファイル名・PDF出力設定をすべて削除し、全削除・エラー再試行に対応）
- 複数ページ管理（追加・削除・並び替え・拡大プレビュー・再編集・全削除確認）
- 統合された「PDFを出力」（対応環境ではWeb Share API、非対応環境ではダウンロード；用紙サイズ 画像に合わせる / A4 / A5 / B4(JIS) / B5(JIS)、余白 なし/5mm/10mm、画質3段階）
- ホーム画面追加時の短縮名：`ii-scan`（正式名称：`ii-paper-scan`）

## ローカル開発・ビルド

```bash
npm ci
npm run dev
npm run lint
npm run build
npm run preview
```

## GitHub Pages 公開について

- `vite.config.ts` で `base: './'` を設定しているため、リポジトリ名のサブパス配下（例：`https://<user>.github.io/<repo>/`）でもそのまま動作します。
- Service Worker（`dist/sw.js`）と Web App Manifest（`dist/manifest.webmanifest`）も相対パス（`./`）で構成されています。
- OpenCV.js（`public/vendor/opencv.js`）およびライセンス・プライバシー文書（`LICENSE`, `THIRD_PARTY_LICENSES.md`, `THIRD_PARTY_NOTICES.txt`, `LICENSE_AUDIT.md`, `PRIVACY.md`）はビルド時に `dist/` へ自動同梱されます。
- `.github/workflows/deploy-pages.yml` は安全のため `workflow_dispatch`（手動実行）を既定としています。開発者の承認後、GitHub リポジトリ設定で Pages を有効化して実行してください。

## 関連ドキュメント

- [`LICENSE`](./LICENSE)：本アプリ（ii-paper-scan）自身の利用条件・ライセンス
- [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md)：第三者ライブラリライセンス一覧
- [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt)：再配布用ライセンス原文・著作権表示
- [`LICENSE_AUDIT.md`](./LICENSE_AUDIT.md)：直接・間接依存および素材の監査結果
- [`PRIVACY.md`](./PRIVACY.md)：プライバシーポリシー

## ライセンス

Copyright © 2026 八百茄子

本アプリ（ii-paper-scan）独自部分には、MITなどの既存のオープンソースライセンスは適用されず、独自の利用条件が適用されます。

- 個人・法人を問わず無料で利用可能（業務利用・商用利用可、利用期限なし）
- ソースコードの閲覧は可能
- 本アプリ独自のソースコード、画像、アイコン等の改変・再配布・再販売は、法令やGitHubの利用規約によって認められる場合を除き、八百茄子の事前許諾が必要
- 現状有姿で提供し、動作や利用結果は保証しません（免責は適用法令で認められる範囲）

全文は [`LICENSE`](./LICENSE) をご参照ください。

第三者ライブラリにはそれぞれのライセンスが適用されます。詳細は [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) および [`THIRD_PARTY_NOTICES.txt`](./THIRD_PARTY_NOTICES.txt) をご参照ください。


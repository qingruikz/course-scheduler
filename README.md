# 大学授業スケジュールジェネレーター

**デモサイト**: [https://qingruikz.github.io/course-scheduler/](https://qingruikz.github.io/course-scheduler/)

大学の授業スケジュールを自動生成する Web アプリケーションです。年度、学期、授業回数、曜日、実施方法などの条件を設定することで、休日を考慮した授業日程を自動生成します。

## 機能

- **年度・学期選択**: 複数年度の学年暦データに対応
- **柔軟な授業設定**:
  - 授業回数: 7 回または 14 回
  - 週の授業回数: 週 1 回または週 2 回
  - 曜日選択: 複数の曜日から選択可能
  - 実施方法: 対面・同時双方向・オンデマンド（授業ごとに設定可能）
- **自動休日処理**: 祝日、振替休日、試験期間、長期休暇などを自動的に休講として処理
- **視覚的な表示**:
  - 授業日程リスト表示
  - カレンダー表示（月別）
  - 学年暦モーダル表示
- **データ出力**:
  - Excel 形式（.xlsx）
  - テキスト形式（.txt）
  - Markdown 形式（.md）
  - JSON 形式（.json）
  - クリップボードへのコピー
  - 科目別・全科目・学年暦のカレンダー出力（.ics）

## 技術スタック

- **フレームワーク**: Vue 3 (Composition API)
- **言語**: TypeScript
- **ビルドツール**: Vite
- **主要ライブラリ**:
  - `xlsx`: Excel ファイルの生成
  - `@modyfi/vite-plugin-yaml`: YAML ファイルの読み込み
  - `vite-plugin-singlefile`: 単一ファイルビルド対応

## インストール

### 必要な環境

- Node.js: `^20.19.0` または `>=22.12.0`
- パッケージマネージャー: `pnpm`（推奨）または `npm`

### セットアップ

```bash
# 依存関係のインストール
pnpm install

# 開発サーバーの起動
pnpm dev
```

ブラウザで `http://localhost:5173/course-scheduler/` を開いてアプリケーションにアクセスできます。

## 使用方法

1. **年度を選択**: ドロップダウンから年度を選択します
2. **学期を選択**: 1 学期、2 学期、前期、後期などから選択します
3. **授業回数を設定**: 7 回または 14 回を選択します
4. **週の授業回数を設定**: 週 1 回または週 2 回を選択します
5. **曜日を選択**: 授業を行う曜日を選択します（週 2 回の場合は 2 つの曜日を選択）
6. **実施方法を設定**: 各曜日ごとに対面またはオンラインを選択します
7. **スケジュールを生成**: 「スケジュールを生成」ボタンをクリックします
8. **データを出力**: 生成されたスケジュールを Excel、TXT、Markdown、JSON 形式で出力できます

## 学年暦の更新

年度は4月から翌年3月まで。正式版とプレビューの例を示します。

| 用途 | 正式版 | プレビュー |
|---|---|---|
| 学生用 PDF から作成した背景画像 | `public/calendar_2026.png` | `public/calendar_2027_preview.png` |
| 画像上の月枠、余白、日付 | `src/data/calendar_layout_2026.json` | `src/data/calendar_layout_2027_preview.json` |
| 学期、休講、行事 | `src/data/calendar_2026.yaml` | `src/data/calendar_2027_preview.yaml` |

1. 新年度の PNG を public に保存し、[Calendar Mapper](https://qingruikz.github.io/course-scheduler/admin/calendar-mapper) で同じ PNG を選びます。年度を設定し、各月を囲んで行数・余白・先頭日を調整します。翌年1〜3月や隣月に載る日付も確認します。
2. JSON を出力し src/data に置きます。`images.page1` は public からの相対パスです。2027年度の例では `calendar_2027_preview.png`、正式版では `calendar_2027.png` です。古い配置を再利用する場合は旧画像名、先頭日、曜日、日付の抜けを確認してください。
3. 同じ年度の YAML を用意します。正式版のファイル名は `calendar_YYYY.png`、`calendar_layout_YYYY.json`、`calendar_YYYY.yaml` です。プレビューでは各拡張子の直前に `_preview` を付けます。YAML と配置は個別に正式版を優先し、どちらかがプレビューなら画面にも表示します。
4. **休講日の修正だけなら** 対象 YAML のイベントとプロジェクトの修正日 `updated_at` を変更します。作成日 `created_at`、画像、座標は維持します。下記のビルドとオフライン版の更新も必要です。

### YAML の抜粋

実ファイルには1〜4学期、前期、後期、夏期集中授業期間、春季集中授業期間（春期も可）の全8期間と全イベントを記入します。

```yaml
year: 2027
created_at: 2026-09-04
updated_at: 2026-11-29
semesters:
  1学期: { start: 2027-04-16, end: 2027-06-09 }
  4学期: { start: 2027-11-16, end: 2028-01-25 }
  春期集中授業期間: { start: 2028-01-28, end: 2028-02-03 }
events:
  - name: 昭和の日
    type: national_holiday
    classes_held: true
    date: 2027-04-29
  - name: 昭和の日（4/29）の振替休講日
    type: school_holiday
    classes_held: false
    date: 2027-05-01
  - name: 冬期一斉休業
    type: vacation
    classes_held: false
    start: 2027-12-22
    end: 2028-01-05
```

単日は `date`、期間は両端を含む `start` と `end` で指定します。`type` は national_holiday、school_holiday、academic、event、vacation のいずれかです。`classes_held` が true なら祝日も授業を行い、false なら休講です。例えば2027年4月29日と7月19日は授業可、5月1日は振替休講です。冬期一斉休業に重なる12月28日と元日は個々の行事として残し、休講は同日1回だけ表示します。2028年1月6日と11日も休講です。

日付は利用地の時差で変換しません。同日複数の授業は各時限ごとに数え、最終週は指定回数で終了します。カレンダー出力の時刻は各時限または入力した現地時刻です。配信時刻は重複判定に使いません。[使用ガイド](docs/マニュアル.md) も参照してください。

## ビルド

### 通常のビルド

```bash
pnpm build
```

ビルド結果は `dist/` ディレクトリに出力されます。

### 単一ファイルビルド

```bash
pnpm build:single
```

すべてのリソースを 1 つの HTML ファイルにまとめたビルドが `dist-single/` ディレクトリに出力されます。この形式は、外部ファイルに依存せずに配布できます。

### プレビュー

```bash
pnpm preview
```

ビルドされたアプリケーションをローカルでプレビューできます。

## プロジェクト構造

```
course-scheduler/
├── src/
│   ├── components/          # Vue コンポーネント
│   │   ├── AcademicCalendarModal.vue  # 学年暦モーダル
│   │   └── CalendarView.vue           # カレンダー表示
│   ├── data/                # 学年暦データ（YAML ファイル）
│   │   ├── calendar_2026.yaml
│   │   └── calendar_2027_preview.yaml
│   ├── utils/               # ユーティリティ関数
│   │   ├── export.ts        # データ出力機能
│   │   ├── japaneseEra.ts   # 元号変換
│   │   ├── scheduleGenerator.ts  # スケジュール生成ロジック
│   │   └── yamlConverter.ts      # YAML データ変換
│   ├── App.vue              # メインアプリケーション
│   ├── main.ts              # エントリーポイント
│   └── types.ts             # TypeScript 型定義
├── dist/                    # ビルド出力（通常）
├── dist-single/             # ビルド出力（単一ファイル）
├── package.json
├── vite.config.ts
└── README.md
```

## 開発

### 型チェック

```bash
pnpm type-check
```

TypeScript の型チェックを実行します。

## テストと公開

Node.js 22.20 と pnpm 10 を使用します。ブラウザ検証には Google Chrome が必要です。

```sh
pnpm install --frozen-lockfile
pnpm type-check
pnpm test
pnpm build
pnpm build:single
pnpm test:e2e
```

テストは専用のブラウザとローカルプレビューを起動します。`dist-single/index.html` だけを別の場所に保存してオフラインでも確認できます。修正時には同じソースからこのファイルを再生成し、ソースと一緒に更新します。通常版は `/course-scheduler/`、単一ファイルはハッシュ経由で起動します。

main への push または手動実行で GitHub Actions が検証し、dist の index.html を 404.html にもコピーして GitHub Pages に公開します。公開後は Actions の対象コミットと Pages の年度、更新日、休講、画像、Mapper の直接アクセスを確認してください。

## ライセンス

このプロジェクトはプライベートプロジェクトです。

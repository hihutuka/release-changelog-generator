# Release Changelog Generator 📋

[![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)](https://github.com/features/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> Semantic Versioningに基づくリリースノート・チェンジログの自動生成GitHub Action

## ✨ 特徴

- 📝 **Conventional Commits対応** — コミットメッセージを解析して自動分類
- 📋 **チェンジログ自動生成** — `CHANGELOG.md` を自動更新
- 🏷️ **GitHub Release作成** — リリースノート付きのGitHub Releaseを自動作成
- 🔢 **Semantic Versioning** — `feat`, `fix`, `breaking change` に基づくバージョン自動決定
- 🎨 **カスタマイズ可能** — テンプレートやカテゴリ分類をカスタマイズ

## 🚀 クイックスタート

### 1. ワークフローファイルの作成

`.github/workflows/release.yml`:

```yaml
name: Release
on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # 全履歴を取得

      - uses: hihutuka/release-changelog-generator@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

### 2. Conventional Commitsでコミット

```bash
git commit -m "feat: ユーザー認証機能を追加"
git commit -m "fix: ログインエラーを修正"
git commit -m "docs: READMEを更新"
git commit -m "feat!: APIの破壊的変更"
```

### 3. タグを打ってリリース

```bash
git tag v1.0.0
git push origin v1.0.0
```

## 📖 Conventional Commits形式

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

### サポートされるタイプ

| タイプ | 説明 | セクション |
|--------|------|-----------|
| `feat` | 新機能 | 🚀 新機能 |
| `fix` | バグ修正 | 🐛 バグ修正 |
| `docs` | ドキュメント | 📖 ドキュメント |
| `style` | コードスタイル | 💄 スタイル |
| `refactor` | リファクタリング | ♻️ リファクタリング |
| `perf` | パフォーマンス改善 | ⚡ パフォーマンス |
| `test` | テスト | 🧪 テスト |
| `build` | ビルドシステム | 🏗️ ビルド |
| `ci` | CI設定 | 👷 CI |
| `chore` | その他 | 🔧 その他 |

## ⚙️ 入力パラメータ

| パラメータ | 必須 | デフォルト | 説明 |
|-----------|------|-----------|------|
| `github-token` | ✅ | — | GitHub Token |
| `config-path` | ❌ | `.github/changelog.yml` | 設定ファイルのパス |
| `update-changelog` | ❌ | `true` | CHANGELOG.mdを更新する |
| `create-release` | ❌ | `true` | GitHub Releaseを作成する |
| `draft` | ❌ | `false` | ドラフトリリースとして作成 |
| `prerelease` | ❌ | `false` | プレリリースとしてマーク |

## 📤 出力

| 出力 | 説明 |
|------|------|
| `changelog` | 生成されたチェンジログの内容 |
| `version` | 検出されたバージョン |
| `release-url` | 作成されたGitHub ReleaseのURL |

## 🤝 コントリビューション

コントリビューションを歓迎します！[CONTRIBUTING.md](CONTRIBUTING.md) をご覧ください。

## 📄 ライセンス

[MIT License](LICENSE) の下で公開されています。

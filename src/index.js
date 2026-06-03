const core = require('@actions/core');
const github = require('@actions/github');
const yaml = require('js-yaml');
const fs = require('fs');

/**
 * Conventional Commitメッセージをパースする
 * @param {string} message - コミットメッセージ
 * @returns {Object|null} パース結果 { type, scope, breaking, description }
 */
function parseConventionalCommit(message) {
  const regex = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;
  const firstLine = message.split('\n')[0].trim();
  const match = firstLine.match(regex);

  if (!match) {
    return null;
  }

  const [, type, scope, breaking, description] = match;

  // フッターのBREAKING CHANGEもチェック
  const hasBreakingFooter = message.includes('BREAKING CHANGE:') || message.includes('BREAKING-CHANGE:');

  return {
    type: type.toLowerCase(),
    scope: scope || null,
    breaking: !!breaking || hasBreakingFooter,
    description: description.trim(),
  };
}

/**
 * コミットタイプからセクション情報を取得する
 * @param {string} type - コミットタイプ
 * @param {Object} config - 設定
 * @returns {Object} セクション情報 { title, order }
 */
function getSection(type, config) {
  const defaultSections = {
    feat: { title: '🚀 新機能', order: 0 },
    fix: { title: '🐛 バグ修正', order: 1 },
    docs: { title: '📖 ドキュメント', order: 2 },
    style: { title: '💄 スタイル', order: 3 },
    refactor: { title: '♻️ リファクタリング', order: 4 },
    perf: { title: '⚡ パフォーマンス', order: 5 },
    test: { title: '🧪 テスト', order: 6 },
    build: { title: '🏗️ ビルド', order: 7 },
    ci: { title: '👷 CI', order: 8 },
    chore: { title: '🔧 その他', order: 9 },
  };

  const sections = config.sections || defaultSections;
  return sections[type] || { title: '🔧 その他', order: 99 };
}

/**
 * コミット一覧からチェンジログを生成する
 * @param {Object[]} commits - コミット一覧
 * @param {string} version - バージョン文字列
 * @param {Object} config - 設定
 * @returns {string} チェンジログテキスト
 */
function generateChangelog(commits, version, config) {
  const sections = {};
  const breakingChanges = [];

  for (const commit of commits) {
    const parsed = parseConventionalCommit(commit.message);

    if (!parsed) {
      // Conventional Commitsに従わないコミットは「その他」に分類
      if (!sections['other']) {
        sections['other'] = { title: '🔧 その他', order: 99, items: [] };
      }
      sections['other'].items.push({
        description: commit.message.split('\n')[0],
        sha: commit.sha,
        author: commit.author,
      });
      continue;
    }

    const section = getSection(parsed.type, config);
    const sectionKey = parsed.type;

    if (!sections[sectionKey]) {
      sections[sectionKey] = { ...section, items: [] };
    }

    const scopePrefix = parsed.scope ? `**${parsed.scope}:** ` : '';
    sections[sectionKey].items.push({
      description: `${scopePrefix}${parsed.description}`,
      sha: commit.sha,
      author: commit.author,
    });

    if (parsed.breaking) {
      breakingChanges.push({
        description: `${scopePrefix}${parsed.description}`,
        sha: commit.sha,
      });
    }
  }

  // セクションをソートして出力
  const sortedSections = Object.values(sections).sort((a, b) => a.order - b.order);

  const date = new Date().toISOString().split('T')[0];
  let changelog = `## [${version}](https://github.com/${config.repo}/compare/...${version}) (${date})\n\n`;

  // 破壊的変更
  if (breakingChanges.length > 0) {
    changelog += `### ⚠️ 破壊的変更\n\n`;
    for (const item of breakingChanges) {
      changelog += `- ${item.description} (${item.sha.substring(0, 7)})\n`;
    }
    changelog += '\n';
  }

  // 各セクション
  for (const section of sortedSections) {
    if (section.items.length === 0) continue;

    changelog += `### ${section.title}\n\n`;
    for (const item of section.items) {
      const authorStr = item.author ? ` (@${item.author})` : '';
      changelog += `- ${item.description} (${item.sha.substring(0, 7)})${authorStr}\n`;
    }
    changelog += '\n';
  }

  return changelog;
}

/**
 * 設定ファイルを読み込む
 * @param {string} configPath - 設定ファイルのパス
 * @returns {Object} 設定オブジェクト
 */
function loadConfig(configPath) {
  const defaultConfig = {
    sections: null, // デフォルトのセクション設定を使用
    repo: '',
    exclude: ['chore(deps)'],
  };

  try {
    if (fs.existsSync(configPath)) {
      const fileContent = fs.readFileSync(configPath, 'utf8');
      const userConfig = yaml.load(fileContent);
      return { ...defaultConfig, ...userConfig };
    }
  } catch (error) {
    core.warning(`Failed to load config: ${error.message}`);
  }

  return defaultConfig;
}

/**
 * タグからバージョン文字列を取得する
 * @param {string} ref - Gitリファレンス
 * @returns {string} バージョン文字列
 */
function getVersionFromRef(ref) {
  return ref.replace('refs/tags/', '');
}

/**
 * 前のタグを取得する
 * @param {Object} octokit - GitHub API client
 * @param {Object} context - GitHub context
 * @param {string} currentTag - 現在のタグ名
 * @returns {string|null} 前のタグ名
 */
async function getPreviousTag(octokit, context, currentTag) {
  try {
    const { data: tags } = await octokit.rest.repos.listTags({
      owner: context.repo.owner,
      repo: context.repo.repo,
      per_page: 100,
    });

    const currentIndex = tags.findIndex(t => t.name === currentTag);
    if (currentIndex >= 0 && currentIndex < tags.length - 1) {
      return tags[currentIndex + 1].name;
    }
  } catch (error) {
    core.warning(`Failed to get previous tag: ${error.message}`);
  }

  return null;
}

/**
 * 2つのリファレンス間のコミットを取得する
 * @param {Object} octokit - GitHub API client
 * @param {Object} context - GitHub context
 * @param {string} base - ベースリファレンス
 * @param {string} head - ヘッドリファレンス
 * @returns {Object[]} コミット一覧
 */
async function getCommitsBetween(octokit, context, base, head) {
  try {
    const { data } = await octokit.rest.repos.compareCommitsWithBasehead({
      owner: context.repo.owner,
      repo: context.repo.repo,
      basehead: `${base}...${head}`,
    });

    return data.commits.map(c => ({
      sha: c.sha,
      message: c.commit.message,
      author: c.author?.login || c.commit.author?.name || 'unknown',
    }));
  } catch (error) {
    core.warning(`Failed to compare commits: ${error.message}`);
    return [];
  }
}

/**
 * メイン処理
 */
async function run() {
  try {
    const token = core.getInput('github-token', { required: true });
    const configPath = core.getInput('config-path') || '.github/changelog.yml';
    const updateChangelog = core.getInput('update-changelog') !== 'false';
    const createRelease = core.getInput('create-release') !== 'false';
    const draft = core.getInput('draft') === 'true';
    const prerelease = core.getInput('prerelease') === 'true';

    const octokit = github.getOctokit(token);
    const context = github.context;

    const config = loadConfig(configPath);
    config.repo = `${context.repo.owner}/${context.repo.repo}`;

    // タグからバージョンを取得
    const version = getVersionFromRef(context.ref);
    core.info(`Generating changelog for version: ${version}`);

    // 前のタグを取得
    const previousTag = await getPreviousTag(octokit, context, version);
    core.info(`Previous tag: ${previousTag || 'none (first release)'}`);

    // コミット一覧を取得
    let commits = [];
    if (previousTag) {
      commits = await getCommitsBetween(octokit, context, previousTag, version);
    } else {
      // 初回リリースの場合は全コミットを取得
      const { data } = await octokit.rest.repos.listCommits({
        owner: context.repo.owner,
        repo: context.repo.repo,
        per_page: 100,
      });
      commits = data.map(c => ({
        sha: c.sha,
        message: c.commit.message,
        author: c.author?.login || c.commit.author?.name || 'unknown',
      }));
    }

    core.info(`Found ${commits.length} commits`);

    // チェンジログ生成
    const changelog = generateChangelog(commits, version, config);
    core.info('Changelog generated successfully');

    // CHANGELOG.mdの更新
    if (updateChangelog) {
      const changelogPath = 'CHANGELOG.md';
      let existingContent = '';

      try {
        existingContent = fs.readFileSync(changelogPath, 'utf8');
      } catch {
        existingContent = '# Changelog\n\n';
      }

      const headerEnd = existingContent.indexOf('\n## ');
      if (headerEnd > 0) {
        const header = existingContent.substring(0, headerEnd + 1);
        const rest = existingContent.substring(headerEnd + 1);
        fs.writeFileSync(changelogPath, `${header}\n${changelog}${rest}`);
      } else {
        fs.writeFileSync(changelogPath, `# Changelog\n\n${changelog}`);
      }

      core.info('CHANGELOG.md updated');
    }

    // GitHub Releaseの作成
    let releaseUrl = '';
    if (createRelease) {
      const { data: release } = await octokit.rest.repos.createRelease({
        owner: context.repo.owner,
        repo: context.repo.repo,
        tag_name: version,
        name: version,
        body: changelog,
        draft: draft,
        prerelease: prerelease,
      });
      releaseUrl = release.html_url;
      core.info(`GitHub Release created: ${releaseUrl}`);
    }

    // 出力の設定
    core.setOutput('changelog', changelog);
    core.setOutput('version', version);
    core.setOutput('release-url', releaseUrl);

    core.info('Release changelog generation completed!');
  } catch (error) {
    core.setFailed(`Action failed: ${error.message}`);
  }
}

module.exports = { parseConventionalCommit, getSection, generateChangelog, loadConfig, run };

if (require.main === module) {
  run();
}

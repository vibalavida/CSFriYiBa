const fs = require('fs/promises');
const path = require('path');

const PROJECT_ROOT = __dirname;
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const SOURCE_HTML_DIR = path.join(DATA_DIR, 'major_player');
const OUTPUT_PATH = path.join(DATA_DIR, 'major_pool.json');

function decodeHtml(value) {
  return String(value || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function stripTags(value) {
  return decodeHtml(String(value || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function uniqueSorted(values) {
  return Array.from(
    new Set(
      values
        .filter(Boolean)
        .map((value) => String(value).trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function findHtmlFiles(directoryPath) {
  if (!(await pathExists(directoryPath))) {
    return [];
  }

  const entries = await fs.readdir(directoryPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.html'))
    .map((entry) => path.join(directoryPath, entry.name));
}

function parseMajorPlayersHtml(html) {
  const tableMatch = String(html || '').match(/<table class="stats-table player-ratings-table">([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error('未在 HTML 中找到 stats-table player-ratings-table');
  }

  const playerNames = [];
  const rows = Array.from(tableMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));

  for (const row of rows) {
    const rowHtml = row[1];
    if (!rowHtml.includes('playerCol')) {
      continue;
    }

    const playerCellMatch = rowHtml.match(/<td class="playerCol[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    if (!playerCellMatch) {
      continue;
    }

    const playerLinkMatch = playerCellMatch[1].match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (playerLinkMatch && /\/stats\/players\/\d+\/[^"?]+/i.test(playerLinkMatch[1])) {
      const playerName = stripTags(playerLinkMatch[2]);
      if (playerName) {
        playerNames.push(playerName);
      }
    }
  }

  return uniqueSorted(playerNames);
}

async function main() {
  const htmlFiles = await findHtmlFiles(SOURCE_HTML_DIR);
  if (!htmlFiles.length) {
    throw new Error(`未在 ${SOURCE_HTML_DIR} 中找到可用的 Major 选手 HTML`);
  }

  const allPlayerNames = [];
  for (const htmlPath of htmlFiles) {
    const html = await fs.readFile(htmlPath, 'utf8');
    allPlayerNames.push(...parseMajorPlayersHtml(html));
  }

  const playerNames = uniqueSorted(allPlayerNames);
  const output = {
    generatedAt: new Date().toISOString(),
    source: {
      htmlDir: SOURCE_HTML_DIR,
      htmlFiles
    },
    playerNames,
    metadata: {
      playerCount: playerNames.length
    }
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf8');
  console.log(`已生成 major大王筛选配置：${OUTPUT_PATH}`);
  console.log(`选手数：${output.metadata.playerCount}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

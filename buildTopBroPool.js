const fs = require('fs/promises');
const path = require('path');

const PROJECT_ROOT = __dirname;
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const SOURCE_HTML_DIR = path.join(DATA_DIR, 'top_bro_player');
const OUTPUT_PATH = path.join(DATA_DIR, 'top_bro_pool.json');
const TOP_BRO_PLAYER_LIMIT = 50;
const TOP_BRO_TEAM_LIMIT = 30;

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

async function findFirstHtmlFile(directoryPath) {
  if (!(await pathExists(directoryPath))) {
    return null;
  }

  const entries = await fs.readdir(directoryPath, { withFileTypes: true });
  const htmlEntry = entries.find((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.html'));
  return htmlEntry ? path.join(directoryPath, htmlEntry.name) : null;
}

function extractTeamName(teamCellHtml, teamCellAttributes) {
  const sortMatch = String(teamCellAttributes || '').match(/data-sort="([^"]+)"/i);
  if (sortMatch) {
    return decodeHtml(sortMatch[1]);
  }

  const teamLinkMatch = String(teamCellHtml || '').match(/<a[^>]*href="[^"]*\/stats\/teams\/[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
  if (teamLinkMatch) {
    return stripTags(teamLinkMatch[1]);
  }

  const teamImageAlt = String(teamCellHtml || '').match(/<img[^>]*alt="([^"]+)"/i);
  if (teamImageAlt) {
    return decodeHtml(teamImageAlt[1]);
  }

  return stripTags(teamCellHtml);
}

function parseTeamsTable(html) {
  const tableMatch = String(html || '').match(/<table class="stats-table player-ratings-table">([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error('未在 HTML 中找到 stats-table player-ratings-table');
  }

  const rows = Array.from(tableMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
  const teamNames = [];

  for (const row of rows) {
    if (teamNames.length >= TOP_BRO_TEAM_LIMIT) {
      break;
    }

    const rowHtml = row[1];
    if (!rowHtml.includes('teamCol-teams-overview')) {
      continue;
    }

    const teamCellMatch = rowHtml.match(/<td class="teamCol-teams-overview"([^>]*)>([\s\S]*?)<\/td>/i);
    if (!teamCellMatch) {
      continue;
    }

    const teamName = extractTeamName(teamCellMatch[2], teamCellMatch[1]);
    if (teamName) {
      teamNames.push(teamName);
    }
  }

  return {
    mode: 'teams',
    playerNames: [],
    teamNames: uniqueSorted(teamNames)
  };
}

function parsePlayersTable(html) {
  const tableMatch = String(html || '').match(/<table class="stats-table player-ratings-table">([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error('未在 HTML 中找到 stats-table player-ratings-table');
  }

  const rows = Array.from(tableMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
  const playerNames = [];
  const teamNames = [];

  for (const row of rows) {
    if (playerNames.length >= TOP_BRO_PLAYER_LIMIT) {
      break;
    }

    const rowHtml = row[1];
    if (!rowHtml.includes('playerCol')) {
      continue;
    }

    const playerCellMatch = rowHtml.match(/<td class="playerCol[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const teamCellMatch =
      rowHtml.match(/<td class="teamCol"([^>]*)>([\s\S]*?)<\/td>/i) ||
      rowHtml.match(/<td class="teamCol[^"]*"([^>]*)>([\s\S]*?)<\/td>/i);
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

    if (teamCellMatch) {
      const teamName = extractTeamName(teamCellMatch[2], teamCellMatch[1]);
      if (teamName) {
        teamNames.push(teamName);
      }
    }
  }

  return {
    mode: 'players',
    playerNames: uniqueSorted(playerNames),
    teamNames: uniqueSorted(teamNames)
  };
}

function parseTopBroSourceHtml(html) {
  const normalizedHtml = String(html || '');
  if (normalizedHtml.includes('teamCol-teams-overview')) {
    return parseTeamsTable(normalizedHtml);
  }
  if (normalizedHtml.includes('playerCol')) {
    return parsePlayersTable(normalizedHtml);
  }
  throw new Error('未识别出这是战队榜单还是选手榜单 HTML');
}

async function main() {
  const sourceHtmlPath = await findFirstHtmlFile(SOURCE_HTML_DIR);
  if (!sourceHtmlPath) {
    throw new Error(`未在 ${SOURCE_HTML_DIR} 中找到可用的 TOP 哥榜单 HTML`);
  }

  const sourceHtml = await fs.readFile(sourceHtmlPath, 'utf8');
  const parsed = parseTopBroSourceHtml(sourceHtml);

  const output = {
    generatedAt: new Date().toISOString(),
    source: {
      htmlPath: sourceHtmlPath,
      mode: parsed.mode
    },
    playerNames: parsed.playerNames,
    teamNames: parsed.teamNames,
    metadata: {
      playerCount: parsed.playerNames.length,
      teamCount: parsed.teamNames.length
    }
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf8');
  console.log(`已生成 TOP 哥榜单筛选配置：${OUTPUT_PATH}`);
  console.log(`来源模式：${parsed.mode === 'teams' ? '战队榜单' : '选手榜单'}`);
  console.log(`选手数：${output.metadata.playerCount}`);
  console.log(`战队数：${output.metadata.teamCount}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});

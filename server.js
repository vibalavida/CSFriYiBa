const http = require('http');
const fs = require('fs/promises');
const path = require('path');
const { URL } = require('url');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3010);
const PUBLIC_DIR = path.join(__dirname, 'public');
const CACHE_TTL_MS = 30 * 60 * 1000;
const DATASET_PATH = path.join(__dirname, 'data', 'players.json');
const TOP_BRO_POOL_PATH = path.join(__dirname, 'data', 'top_bro_pool.json');
const MAJOR_POOL_PATH = path.join(__dirname, 'data', 'major_pool.json');
const FALLBACK_PLAYERS = [
  { id: 21167, name: 'donk', team: 'Spirit', teamId: 7020, country: 'Russia', age: 19, majors: 0, rank: 1, profileUrl: 'https://www.hltv.org/player/21167/donk' },
  { id: 11893, name: 'zywoo', team: 'Vitality', teamId: 9565, country: 'France', age: 26, majors: 1, rank: 2, profileUrl: 'https://www.hltv.org/player/11893/zywoo' },
  { id: 19694, name: 'nqz', team: 'paiN', teamId: 4773, country: 'Brazil', age: 21, majors: 0, rank: 3, profileUrl: 'https://www.hltv.org/player/19694/nqz' },
  { id: 13602, name: 'nicoodoz', team: 'ECSTATIC', teamId: 11419, country: 'Denmark', age: 26, majors: 0, rank: 4, profileUrl: 'https://www.hltv.org/player/13602/nicoodoz' },
  { id: 19230, name: 'm0nesy', team: 'Falcons', teamId: 11283, country: 'Russia', age: 20, majors: 4, rank: 5, profileUrl: 'https://www.hltv.org/player/19230/m0nesy' },
  { id: 20312, name: 'xertion', team: 'MOUZ', teamId: 4494, country: 'Israel', age: 21, majors: 2, rank: 10, profileUrl: 'https://www.hltv.org/player/20312/xertion' }
];

let playerCache = [];
let cacheUpdatedAt = 0;
let topBroPoolCache = null;
let majorPoolCache = null;
const SEARCH_RESULT_LIMIT = 10;
const DEFAULT_POOL_ID = 'all-gods';
const POPULARITY_BOOSTS = new Map([
  ['donk', 120],
  ['zywoo', 120],
  ['monesy', 140],
  ['s1mple', 135],
  ['niko', 130],
  ['device', 120],
  ['ropz', 110],
  ['shiro', 105],
  ['jame', 95],
  ['frozen', 95],
  ['broky', 95],
  ['b1t', 90],
  ['xantares', 90],
  ['twistzz', 90],
  ['magisk', 85],
  ['elige', 85]
]);
const TOP_BRO_TEAM_NAMES = [
  'Vitality',
  'Natus Vincere',
  'Spirit',
  'MOUZ',
  'Falcons',
  'The MongolZ',
  'G2',
  'Aurora',
  'FaZe',
  'FURIA',
  'Legacy',
  'paiN',
  'Liquid',
  'GamerLegion',
  'Astralis',
  'Virtus.pro',
  'HEROIC',
  '3DMAX',
  'TYLOO',
  'B8',
  'Nemiga',
  'BetBoom',
  'BIG',
  'M80',
  'Lynn Vision',
  'SAW',
  'FlyQuest',
  'Ninjas in Pyjamas',
  'Complexity',
  'fnatic'
];
const TOP_BRO_PLAYER_NAMES = [
  'ZywOo',
  'donk',
  'm0NESY',
  'NiKo',
  'ropz',
  'sh1ro',
  'w0nderful',
  'b1t',
  'frozen',
  'broky',
  'flameZ',
  'mezii',
  'Jimpphat',
  'torzsi',
  'xertioN',
  'HeavyGod',
  'SunPayus',
  'huNter-',
  'NertZ',
  'malbsMd',
  'mzinho',
  '910',
  'Techno',
  'bLitz',
  'Senzu',
  'XANTARES',
  'woxic',
  'Wicadia',
  'MAJ3R',
  'jL',
  'iM',
  'Aleksib',
  's1mple',
  'electroNic',
  'latto',
  'dumau',
  'nqz',
  'biguzera',
  'yuurih',
  'KSCERATO',
  'FalleN',
  'insani',
  'ultimate',
  'slaxz-',
  'JBa',
  'Lake',
  'Liazz',
  'aliStair',
  'fame',
  'FL1T'
];

function normalizeSearchValue(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/[^a-z0-9]/g, '');
}

const QUESTION_POOLS = [
  {
    id: 'all-gods',
    name: 'CS大王',
    description: '包含当前数据集中的全部职业选手，题量最大，难度最高。'
  },
  {
    id: 'top-bro',
    name: 'TOP哥榜单',
    description: '由近三个月 Top30 战队成员，加上近三个月 Top50 选手合并组成，适合常规游玩。'
  },
  {
    id: 'major-king',
    name: 'major大王',
    description: '只包含参与过 Major 的选手。'
  }
];

function getQuestionPool(poolId) {
  return QUESTION_POOLS.find((pool) => pool.id === poolId) || QUESTION_POOLS[0];
}

async function loadTopBroPoolConfig() {
  try {
    const raw = await fs.readFile(TOP_BRO_POOL_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      playerNames: Array.isArray(parsed.playerNames) && parsed.playerNames.length ? parsed.playerNames : TOP_BRO_PLAYER_NAMES,
      teamNames: Array.isArray(parsed.teamNames) && parsed.teamNames.length ? parsed.teamNames : TOP_BRO_TEAM_NAMES
    };
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {
        playerNames: TOP_BRO_PLAYER_NAMES,
        teamNames: TOP_BRO_TEAM_NAMES
      };
    }
    throw error;
  }
}

async function ensureTopBroPoolLoaded() {
  if (topBroPoolCache) {
    return topBroPoolCache;
  }

  topBroPoolCache = await loadTopBroPoolConfig();
  return topBroPoolCache;
}

async function loadMajorPoolConfig() {
  try {
    const raw = await fs.readFile(MAJOR_POOL_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      playerNames: Array.isArray(parsed.playerNames) ? parsed.playerNames : []
    };
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {
        playerNames: []
      };
    }
    throw error;
  }
}

async function ensureMajorPoolLoaded() {
  if (majorPoolCache) {
    return majorPoolCache;
  }

  majorPoolCache = await loadMajorPoolConfig();
  return majorPoolCache;
}

async function filterPlayersByPool(players, poolId) {
  if (poolId === 'top-bro') {
    const topBroPool = await ensureTopBroPoolLoaded();
    const topBroPlayerSet = new Set(topBroPool.playerNames.map((name) => normalizeSearchValue(name)));
    const topBroTeamSet = new Set(topBroPool.teamNames.map((name) => normalizeSearchValue(name)));

    return players.filter((player) => {
      const normalizedName = normalizeSearchValue(player.name);
      const normalizedTeam = normalizeSearchValue(player.team);
      return topBroPlayerSet.has(normalizedName) || topBroTeamSet.has(normalizedTeam);
    });
  }

  if (poolId === 'major-king') {
    const majorPool = await ensureMajorPoolLoaded();
    const majorPlayerSet = new Set(majorPool.playerNames.map((name) => normalizeSearchValue(name)));
    if (!majorPlayerSet.size) {
      return players.filter((player) => Number(player.majors) > 0);
    }

    return players.filter((player) => majorPlayerSet.has(normalizeSearchValue(player.name)));
  }

  return players;
}

async function getPlayersForPool(players, poolId) {
  const pool = getQuestionPool(poolId);
  return {
    pool,
    players: await filterPlayersByPool(players, pool.id)
  };
}

function isSubsequence(query, target) {
  if (!query) {
    return false;
  }

  let queryIndex = 0;
  for (const char of target) {
    if (char === query[queryIndex]) {
      queryIndex += 1;
      if (queryIndex === query.length) {
        return true;
      }
    }
  }

  return false;
}

function damerauLevenshteinDistance(source, target, maxDistance = Infinity) {
  const sourceLength = source.length;
  const targetLength = target.length;

  if (!sourceLength) {
    return targetLength;
  }
  if (!targetLength) {
    return sourceLength;
  }
  if (Math.abs(sourceLength - targetLength) > maxDistance) {
    return maxDistance + 1;
  }

  const matrix = Array.from({ length: sourceLength + 1 }, () => Array(targetLength + 1).fill(0));
  for (let i = 0; i <= sourceLength; i += 1) {
    matrix[i][0] = i;
  }
  for (let j = 0; j <= targetLength; j += 1) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= sourceLength; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= targetLength; j += 1) {
      const cost = source[i - 1] === target[j - 1] ? 0 : 1;
      let value = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );

      if (
        i > 1 &&
        j > 1 &&
        source[i - 1] === target[j - 2] &&
        source[i - 2] === target[j - 1]
      ) {
        value = Math.min(value, matrix[i - 2][j - 2] + 1);
      }

      matrix[i][j] = value;
      rowMin = Math.min(rowMin, value);
    }

    if (rowMin > maxDistance) {
      return maxDistance + 1;
    }
  }

  return matrix[sourceLength][targetLength];
}

function getPopularityScore(player) {
  const normalizedName = normalizeSearchValue(player.name);
  const majorsScore = Math.min(Number(player.majors) || 0, 20) * 4;
  const manualBoost = POPULARITY_BOOSTS.get(normalizedName) || 0;
  const noTeamPenalty = String(player.team || '').toLowerCase() === 'no team' ? -8 : 0;
  return majorsScore + manualBoost + noTeamPenalty;
}

function scorePlayerMatch(player, rawQuery) {
  const query = normalizeSearchValue(rawQuery);
  if (!query) {
    return null;
  }

  const rawName = String(player.name || '').toLowerCase();
  const normalizedName = normalizeSearchValue(player.name);
  const popularity = getPopularityScore(player);

  let score = -1;

  if (rawName === String(rawQuery || '').trim().toLowerCase()) {
    score = 1200;
  } else if (normalizedName === query) {
    score = 1180;
  } else if (rawName.startsWith(String(rawQuery || '').trim().toLowerCase())) {
    score = 1080;
  } else if (normalizedName.startsWith(query)) {
    score = 1040;
  } else {
    const rawIndex = rawName.indexOf(String(rawQuery || '').trim().toLowerCase());
    const normalizedIndex = normalizedName.indexOf(query);

    if (normalizedName.length >= 4 && query.length >= 4) {
      const distance = damerauLevenshteinDistance(query, normalizedName, 2);
      if (distance <= 2) {
        score = Math.max(score, 980 - distance * 70 - Math.abs(normalizedName.length - query.length) * 10);
      }
    }

    if (rawIndex >= 0) {
      score = Math.max(score, 920 - rawIndex * 15);
    }
    if (normalizedIndex >= 0) {
      score = Math.max(score, 900 - normalizedIndex * 12);
    }
    if (isSubsequence(query, normalizedName)) {
      score = Math.max(score, 820 - (normalizedName.length - query.length) * 8);
    }
  }

  if (score < 0) {
    return null;
  }

  return {
    player,
    score: score + popularity,
    popularity
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

async function sendFile(res, filePath, contentType) {
  try {
    const content = await fs.readFile(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'File not found' });
  }
}

async function loadStoredPlayers() {
  try {
    const raw = await fs.readFile(DATASET_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : FALLBACK_PLAYERS;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return FALLBACK_PLAYERS;
    }
    throw error;
  }
}

async function ensurePlayersLoaded(force = false) {
  const cacheFresh = !force && playerCache.length > 0 && Date.now() - cacheUpdatedAt < CACHE_TTL_MS;
  if (cacheFresh) {
    return playerCache;
  }

  playerCache = await loadStoredPlayers();
  cacheUpdatedAt = Date.now();
  return playerCache;
}

async function handleApi(req, res, url) {
  const requestedPoolId = (url.searchParams.get('pool') || DEFAULT_POOL_ID).trim() || DEFAULT_POOL_ID;

  if (url.pathname === '/api/health') {
    const allPlayers = await ensurePlayersLoaded(false);
    const { players, pool } = await getPlayersForPool(allPlayers, requestedPoolId);
    return sendJson(res, 200, {
      status: 'ok',
      poolId: pool.id,
      cacheCount: players.length,
      cacheUpdatedAt
    });
  }

  if (url.pathname === '/api/question-pools') {
    const allPlayers = await ensurePlayersLoaded(false);
    const pools = [];
    for (const pool of QUESTION_POOLS) {
      const filteredPlayers = await filterPlayersByPool(allPlayers, pool.id);
      pools.push({
        ...pool,
        count: filteredPlayers.length
      });
    }
    return sendJson(res, 200, {
      defaultPoolId: DEFAULT_POOL_ID,
      pools
    });
  }

  if (url.pathname === '/api/players') {
    const allPlayers = await ensurePlayersLoaded(false);
    const { players, pool } = await getPlayersForPool(allPlayers, requestedPoolId);
    return sendJson(res, 200, {
      poolId: pool.id,
      poolName: pool.name,
      players
    });
  }

  if (url.pathname === '/api/random-player') {
    const allPlayers = await ensurePlayersLoaded(false);
    const { players, pool } = await getPlayersForPool(allPlayers, requestedPoolId);
    if (!players.length) {
      return sendJson(res, 404, { error: `题库 ${pool.name} 暂无可用选手` });
    }
    const randomPlayer = players[Math.floor(Math.random() * players.length)];
    return sendJson(res, 200, randomPlayer);
  }

  if (url.pathname === '/api/search-players') {
    const query = (url.searchParams.get('query') || '').trim();
    if (!query) {
      return sendJson(res, 200, []);
    }

    const allPlayers = await ensurePlayersLoaded(false);
    const { players } = await getPlayersForPool(allPlayers, requestedPoolId);
    const matches = players
      .map((player) => scorePlayerMatch(player, query))
      .filter(Boolean)
      .sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }
        if (right.popularity !== left.popularity) {
          return right.popularity - left.popularity;
        }
        return left.player.name.localeCompare(right.player.name);
      })
      .slice(0, SEARCH_RESULT_LIMIT)
      .map(({ player }) => ({
        id: player.id,
        name: player.name,
        team: player.team
      }));
    return sendJson(res, 200, matches);
  }

  return sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      return sendFile(res, path.join(PUBLIC_DIR, 'index.html'), 'text/html; charset=utf-8');
    }

    if (url.pathname === '/app.js') {
      return sendFile(res, path.join(PUBLIC_DIR, 'app.js'), 'text/javascript; charset=utf-8');
    }

    if (url.pathname === '/styles.css') {
      return sendFile(res, path.join(PUBLIC_DIR, 'styles.css'), 'text/css; charset=utf-8');
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (error) {
    console.error(error);
    return sendJson(res, 500, { error: error.message || 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`CSFriYiBa is running at http://${HOST}:${PORT}`);
});

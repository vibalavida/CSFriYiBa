const fs = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');

const PROJECT_ROOT = __dirname;
const DEFAULT_HTML_PATH = path.join(PROJECT_ROOT, 'data', 'Counter-Strike Player statistics database _ HLTV.org.html');
const OUTPUT_PATH = path.join(PROJECT_ROOT, 'data', 'players.json');
const PARTIAL_OUTPUT_PATH = path.join(PROJECT_ROOT, 'data', 'players.partial.json');
const BROWSER_PROFILE_DIR = path.join(PROJECT_ROOT, '.browser-profile', 'hltv-build');
const BROWSER_DEBUG_PORT = 9334;
const HLTV_START_URL = 'https://www.hltv.org/stats/players?startDate=all';
const WAIT_INTERVAL_MS = 2000;
const PAGE_TIMEOUT_MS = 180000;
const CHECKPOINT_INTERVAL = 25;
const MAX_TEXT_FIELD_LENGTH = 120;

const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];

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

function normalizeWhitespace(value) {
  return decodeHtml(String(value || '').replace(/\s+/g, ' ')).trim();
}

function normalizeForComparison(value) {
  return normalizeWhitespace(value).toLowerCase();
}

function clampText(value, maxLength = MAX_TEXT_FIELD_LENGTH) {
  const normalized = normalizeWhitespace(value);
  return normalized.length > maxLength ? normalized.slice(0, maxLength).trim() : normalized;
}

function normalizeAssetUrl(rawUrl) {
  let url = decodeHtml(rawUrl);
  if (!url) {
    return '';
  }
  if (url.startsWith('//')) {
    return `https:${url}`;
  }
  if (url.startsWith('/')) {
    return `https://www.hltv.org${url}`;
  }
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  return url;
}

function extractSectionWindow(source, label, maxLength = 320) {
  const text = String(source || '');
  const lowerText = text.toLowerCase();
  const lowerLabel = String(label || '').toLowerCase();
  const index = lowerText.indexOf(lowerLabel);
  if (index < 0) {
    return '';
  }
  return text.slice(index, index + maxLength);
}

function tokenizeBodyText(value) {
  return String(value || '')
    .split(/\r?\n+/)
    .map((item) => normalizeWhitespace(item))
    .filter(Boolean);
}

function parsePrimaryRoleFromLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return null;
  }

  for (let index = 0; index < lines.length; index += 1) {
    if (!/^Primary role$/i.test(lines[index])) {
      continue;
    }

    for (let cursor = index + 1; cursor < Math.min(lines.length, index + 8); cursor += 1) {
      const line = lines[cursor];
      if (/^(AWPer|Rifler|Coach)$/i.test(line)) {
        return /^coach$/i.test(line) ? 'Unknown' : line;
      }
    }
  }

  return null;
}

function parseSnipingValueFromLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return null;
  }

  for (let index = 0; index < lines.length; index += 1) {
    if (!/^Sniping$/i.test(lines[index])) {
      continue;
    }

    for (let cursor = index + 1; cursor < Math.min(lines.length, index + 6); cursor += 1) {
      const line = lines[cursor];
      const match = line.match(/^(\d{1,3})(?:\s*\/\s*100)?$/);
      if (match) {
        return Number(match[1]);
      }
    }
  }

  return null;
}

function normalizePlayerLink(rawHref) {
  if (!rawHref) {
    return null;
  }

  let href = decodeHtml(rawHref);
  if (href.startsWith('/')) {
    href = `https://www.hltv.org${href}`;
  }

  href = href.split('?')[0];
  return href.replace('/stats/players/', '/player/');
}

function toStatsPlayerLink(profileUrl) {
  if (!profileUrl) {
    return null;
  }

  return String(profileUrl).replace('/player/', '/stats/players/');
}

function parsePlayerId(link) {
  const match = String(link || '').match(/\/player\/(\d+)\//i);
  return match ? Number(match[1]) : null;
}

function readAttribute(tagHtml, attributeName) {
  const match = String(tagHtml || '').match(new RegExp(`${attributeName}="([^"]+)"`, 'i'));
  return match ? decodeHtml(match[1]) : null;
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check, timeoutMs, errorMessage) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const result = await check();
    if (result) {
      return result;
    }
    await sleep(WAIT_INTERVAL_MS);
  }
  throw new Error(errorMessage);
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`调试接口请求失败: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

async function getBrowserVersionInfo() {
  return fetchJson(`http://127.0.0.1:${BROWSER_DEBUG_PORT}/json/version`);
}

async function listBrowserTargets() {
  return fetchJson(`http://127.0.0.1:${BROWSER_DEBUG_PORT}/json/list`);
}

async function findBrowserExecutable() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (await pathExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function launchBrowser() {
  const browserExecutable = await findBrowserExecutable();
  if (!browserExecutable) {
    throw new Error('未找到可用的 Edge 或 Chrome，请先安装浏览器');
  }

  await fs.mkdir(BROWSER_PROFILE_DIR, { recursive: true });

  const child = spawn(
    browserExecutable,
    [
      `--remote-debugging-port=${BROWSER_DEBUG_PORT}`,
      `--user-data-dir=${BROWSER_PROFILE_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--new-window',
      HLTV_START_URL
    ],
    {
      detached: true,
      stdio: 'ignore'
    }
  );

  child.unref();
}

async function ensureBrowser() {
  try {
    await getBrowserVersionInfo();
  } catch {
    console.log('未检测到可复用浏览器，正在启动 Edge/Chrome...');
    await launchBrowser();
  }

  await waitFor(
    async () => {
      try {
        await getBrowserVersionInfo();
        const targets = await listBrowserTargets();
        return targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
      } catch {
        return null;
      }
    },
    30000,
    '浏览器调试端口未就绪，请确认 Edge/Chrome 已成功打开'
  );
}

function looksLikeVerificationPage({ html, bodyText, title, currentUrl, hasPlayerProfileSignals }) {
  const normalizedHtml = String(html || '').toLowerCase();
  const normalizedBodyText = normalizeForComparison(bodyText);
  const normalizedTitle = normalizeForComparison(title);
  const normalizedUrl = String(currentUrl || '').toLowerCase();
  const reachedPlayerPage = normalizedUrl.includes('/player/');

  if (hasPlayerProfileSignals || reachedPlayerPage) {
    return false;
  }

  return (
    normalizedBodyText.includes('security verification') ||
    normalizedBodyText.includes('正在进行安全验证') ||
    normalizedBodyText.includes('checking your browser') ||
    normalizedTitle.includes('security verification') ||
    normalizedTitle.includes('checking your browser') ||
    normalizedHtml.includes('cf-challenge') ||
    normalizedHtml.includes('challenge-platform')
  );
}

class DevToolsPage {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.socket = null;
    this.nextId = 1;
    this.pending = new Map();
    this.connected = false;
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const socket = new WebSocket(this.webSocketUrl);
      this.socket = socket;

      socket.addEventListener('open', () => {
        this.connected = true;
        resolve();
      });

      socket.addEventListener('message', (event) => {
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        if (!payload.id) {
          return;
        }

        const pending = this.pending.get(payload.id);
        if (!pending) {
          return;
        }

        this.pending.delete(payload.id);
        if (payload.error) {
          pending.reject(new Error(payload.error.message || 'DevTools 调用失败'));
        } else {
          pending.resolve(payload.result);
        }
      });

      socket.addEventListener('error', () => {
        if (!this.connected) {
          reject(new Error('无法连接到浏览器调试页面'));
        }
      });

      socket.addEventListener('close', () => {
        this.connected = false;
        for (const [, pending] of this.pending) {
          pending.reject(new Error('浏览器调试连接已关闭'));
        }
        this.pending.clear();
      });
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
        reject(new Error('浏览器调试连接未打开'));
        return;
      }

      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true
    });
    return result.result ? result.result.value : undefined;
  }

  async navigate(url) {
    await this.send('Page.navigate', { url });
  }

  close() {
    try {
      this.socket?.close();
    } catch {
      // ignore close errors
    }
  }
}

async function connectToBrowserPage() {
  await ensureBrowser();
  const target = await waitFor(
    async () => {
      try {
        const targets = await listBrowserTargets();
        return targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      } catch {
        return null;
      }
    },
    30000,
    '未找到可用的浏览器页面，请确认浏览器窗口没有被关闭'
  );

  const page = new DevToolsPage(target.webSocketDebuggerUrl);
  await page.connect();
  return page;
}

function parseMajorStatsHtml(htmlPathContent) {
  const tableMatch = htmlPathContent.match(/<table class="stats-table player-ratings-table">([\s\S]*?)<\/table>/i);
  if (!tableMatch) {
    throw new Error('未在 HTML 中找到 HLTV 选手统计表格');
  }

  const tableHtml = tableMatch[0];
  const rows = Array.from(tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
  const players = [];

  for (const row of rows) {
    const rowHtml = row[1];
    if (!rowHtml.includes('playerCol')) {
      continue;
    }

    const playerCellMatch = rowHtml.match(/<td class="playerCol[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
    const teamCellMatch = rowHtml.match(/<td class="teamCol"([^>]*)>([\s\S]*?)<\/td>/i);
    if (!playerCellMatch) {
      continue;
    }

    const playerCellHtml = playerCellMatch[1];
    const linkMatch = playerCellHtml.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    const flagTagMatch = playerCellHtml.match(/<img[^>]*class="[^"]*flag[^"]*"[^>]*>/i);
    if (!linkMatch) {
      continue;
    }

    const profileUrl = normalizePlayerLink(linkMatch[1]);
    const playerId = parsePlayerId(profileUrl);
    const playerName = stripTags(linkMatch[2]);
    const country = flagTagMatch
      ? readAttribute(flagTagMatch[0], 'alt') || readAttribute(flagTagMatch[0], 'title') || 'Unknown'
      : 'Unknown';

    let team = 'Unknown';
    let teamLogoUrl = '';
    if (teamCellMatch) {
      const attrs = teamCellMatch[1] || '';
      const teamCellHtml = teamCellMatch[2] || '';
      const sortMatch = attrs.match(/data-sort="([^"]+)"/i);
      const teamLogoMatch = teamCellHtml.match(/<img[^>]*src="([^"]+)"[^>]*>/i);
      if (sortMatch) {
        team = decodeHtml(sortMatch[1]);
      } else {
        const teamImgMatch = teamCellHtml.match(/<img[^>]*alt="([^"]+)"/i);
        team = teamImgMatch ? decodeHtml(teamImgMatch[1]) : stripTags(teamCellHtml) || 'Unknown';
      }
      teamLogoUrl = teamLogoMatch ? normalizeAssetUrl(teamLogoMatch[1]) : '';
    }

    players.push({
      id: playerId,
      name: playerName,
      country,
      team,
      teamLogoUrl,
      profileUrl
    });
  }

  return players.filter((player) => player.id && player.name && player.profileUrl);
}

async function loadHtmlInBrowser(page, url, playerName) {
  await page.navigate(url);

  let showedVerificationHint = false;
  let lastState = null;
  const playerNameNeedle = normalizeForComparison(playerName);

  return waitFor(
    async () => {
      try {
        const snapshot = await page.evaluate(`(() => {
          const text = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
          const rawBodyText = document.body ? String(document.body.innerText || document.body.textContent || '') : '';
          const bodyText = rawBodyText;
          const bodyLines = rawBodyText
            .split(/\\r?\\n+/)
            .map((item) => text(item))
            .filter(Boolean);
          const title = text(document.title);
          const currentUrl = location.href;
          const nickname =
            text(document.querySelector('.summaryNickname')?.textContent) ||
            text(document.querySelector('.playerNickname')?.textContent) ||
            '';
          const realName =
            text(document.querySelector('.summaryRealname')?.textContent) ||
            text(document.querySelector('.playerRealname')?.textContent) ||
            '';
          const currentTeamText = text(
            document.querySelector('.SummaryTeamname')?.textContent ||
              document.querySelector('.summaryTeamname')?.textContent ||
              document.querySelector('.team-name')?.textContent ||
              ''
          );
          const currentTeamLogoElement =
            document.querySelector('.SummaryTeamname img') ||
            document.querySelector('.summaryTeamname img') ||
            document.querySelector('.team-name img') ||
            document.querySelector('.summaryTeamLogo img') ||
            document.querySelector('a[href*="/team/"] img') ||
            document.querySelector('a[href*="/stats/teams/"] img');
          const currentTeamLogoUrl = currentTeamLogoElement
            ? currentTeamLogoElement.currentSrc ||
              currentTeamLogoElement.src ||
              currentTeamLogoElement.getAttribute('src') ||
              ''
            : '';
          const imageElement =
            document.querySelector('.summaryBodyshot') ||
            document.querySelector('.bodyshot-img') ||
            document.querySelector('.playerPicture img') ||
            document.querySelector('img[src*="playerbodyshot"]');
          const imageUrl = imageElement
            ? imageElement.currentSrc || imageElement.src || imageElement.getAttribute('src') || ''
            : '';
          const hasPlayerProfileSignals = Boolean(
            document.querySelector('.summaryBodyshot') ||
              document.querySelector('.summaryRealname') ||
              document.querySelector('.summaryNickname') ||
              document.querySelector('.player-stat') ||
              /\\bcurrent team\\b/i.test(rawBodyText) ||
              /\\bplayer achievements\\b/i.test(rawBodyText)
          );
          const primaryRoleText = (() => {
            for (let index = 0; index < bodyLines.length; index += 1) {
              if (!/^Primary role$/i.test(bodyLines[index])) {
                continue;
              }
              for (let cursor = index + 1; cursor < Math.min(bodyLines.length, index + 8); cursor += 1) {
                if (/^(AWPer|Rifler|Coach)$/i.test(bodyLines[cursor])) {
                  return bodyLines[cursor];
                }
              }
            }
            return '';
          })();
          const snipingValue = (() => {
            for (let index = 0; index < bodyLines.length; index += 1) {
              if (!/^Sniping$/i.test(bodyLines[index])) {
                continue;
              }
              for (let cursor = index + 1; cursor < Math.min(bodyLines.length, index + 6); cursor += 1) {
                const match = bodyLines[cursor].match(/^(\\d{1,3})(?:\\s*\\/\\s*100)?$/);
                if (match) {
                  return Number(match[1]);
                }
              }
            }
            return null;
          })();

          return {
            bodyText,
            bodyLines,
            readyState: document.readyState,
            currentUrl,
            title,
            nickname,
            realName,
            currentTeamText,
            currentTeamLogoUrl,
            imageUrl,
            hasPlayerProfileSignals,
            primaryRoleText,
            snipingValue
          };
        })()`);

        const {
          bodyText,
          readyState,
          currentUrl,
          title,
          nickname,
          realName,
          currentTeamText,
          currentTeamLogoUrl,
          imageUrl,
          hasPlayerProfileSignals,
          bodyLines,
          primaryRoleText,
          snipingValue
        } = snapshot || {};

        if (!bodyText || readyState !== 'complete') {
          return null;
        }

        const nameMatched =
          !playerNameNeedle ||
          normalizeForComparison(title).includes(playerNameNeedle) ||
          normalizeForComparison(bodyText).includes(playerNameNeedle) ||
          normalizeForComparison(nickname).includes(playerNameNeedle) ||
          normalizeForComparison(realName).includes(playerNameNeedle);

        const pageLooksReady =
          String(currentUrl || '').includes('/player/') && (hasPlayerProfileSignals || nameMatched || Boolean(currentTeamText));

        if (pageLooksReady) {
          return {
            bodyText,
            bodyLines,
            currentUrl,
            title,
            currentTeamLogoUrl,
            imageUrl,
            primaryRoleText,
            snipingValue
          };
        }

        if (looksLikeVerificationPage({ html: '', bodyText, title, currentUrl, hasPlayerProfileSignals })) {
          if (!showedVerificationHint) {
            showedVerificationHint = true;
            console.log(`HLTV 要求安全验证，请在浏览器中完成后保持页面打开：${playerName}`);
          }
          return null;
        }

        if (!String(currentUrl || '').includes('hltv.org')) {
          return null;
        }

        lastState = {
          currentUrl,
          title,
          readyState,
          nickname,
          realName,
          currentTeamText,
          hasPlayerProfileSignals
        };
        return null;
      } catch {
        return null;
      }
    },
    PAGE_TIMEOUT_MS,
    `等待 ${playerName} 的 HLTV 详情页超时，请确认浏览器中已完成验证且页面保持打开。最后页面状态：${JSON.stringify(lastState)}`
  );
}

async function loadStatsInBrowser(page, url, playerName) {
  await page.navigate(url);

  let showedVerificationHint = false;
  let lastState = null;
  const playerNameNeedle = normalizeForComparison(playerName);

  return waitFor(
    async () => {
      try {
        const snapshot = await page.evaluate(`(() => {
          const text = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
          const rawBodyText = document.body ? String(document.body.innerText || document.body.textContent || '') : '';
          const bodyLines = rawBodyText
            .split(/\\r?\\n+/)
            .map((item) => text(item))
            .filter(Boolean);
          const title = text(document.title);
          const currentUrl = location.href;
          const snipingValue = (() => {
            for (let index = 0; index < bodyLines.length; index += 1) {
              if (!/^Sniping$/i.test(bodyLines[index])) {
                continue;
              }
              for (let cursor = index + 1; cursor < Math.min(bodyLines.length, index + 6); cursor += 1) {
                const match = bodyLines[cursor].match(/^(\\d{1,3})(?:\\s*\\/\\s*100)?$/);
                if (match) {
                  return Number(match[1]);
                }
              }
            }
            return null;
          })();

          return {
            bodyText: rawBodyText,
            bodyLines,
            readyState: document.readyState,
            currentUrl,
            title,
            snipingValue
          };
        })()`);

        const { bodyText, bodyLines, readyState, currentUrl, title, snipingValue } = snapshot || {};
        if (!bodyText || readyState !== 'complete') {
          return null;
        }

        const normalizedTitle = normalizeForComparison(title);
        const normalizedBodyText = normalizeForComparison(bodyText);
        const nameMatched =
          !playerNameNeedle ||
          normalizedTitle.includes(playerNameNeedle) ||
          normalizedBodyText.includes(playerNameNeedle);
        const statsLooksReady =
          String(currentUrl || '').includes('/stats/players/') &&
          (nameMatched || Number.isFinite(snipingValue) || /\bSniping\b/i.test(bodyText));

        if (statsLooksReady) {
          return {
            bodyText,
            bodyLines,
            currentUrl,
            title,
            snipingValue
          };
        }

        if (looksLikeVerificationPage({ html: '', bodyText, title, currentUrl, hasPlayerProfileSignals: false })) {
          if (!showedVerificationHint) {
            showedVerificationHint = true;
            console.log(`HLTV stats 页面要求安全验证，请在浏览器中完成后保持页面打开：${playerName}`);
          }
          return null;
        }

        lastState = {
          currentUrl,
          title,
          readyState,
          snipingValue
        };
        return null;
      } catch {
        return null;
      }
    },
    PAGE_TIMEOUT_MS,
    `等待 ${playerName} 的 HLTV stats 页面超时。最后页面状态：${JSON.stringify(lastState)}`
  );
}

function parseAge(source) {
  const match =
    source.match(/playerAge[\s\S]*?itemprop=['"]text['"][^>]*>\s*(\d+)/i) ||
    source.match(/playerAge[\s\S]*?>(\d+)\s*years/i) ||
    source.match(/\bAge\b[\s:]*([1-9]\d)\b/i);
  return match ? Number(match[1]) : null;
}

function parseSnipingValue(source) {
  const match =
    source.match(/player-stat[\s\S]*?<b>\s*Sniping\s*<\/b>[\s\S]*?<span class="statsVal">[\s\S]*?<b>(\d+)<\/b>/i) ||
    source.match(/role-sniping[\s\S]*?row-stats-section-score[^>]*>\s*(\d+)/i) ||
    source.match(/\bSniping\b[\s:]*([0-9]{1,3})\b/i);
  return match ? Number(match[1]) : null;
}

function parseMajorWins(source) {
  const normalized = normalizeWhitespace(source);
  const achievementsWindow = extractSectionWindow(normalized, 'Player achievements', 260);
  const match =
    achievementsWindow.match(/\b(\d+)\s*x\s*Major winner\b/i) ||
    achievementsWindow.match(/\b(\d+)\s*x\s*Major winners\b/i) ||
    normalized.match(/\b(\d+)\s*x\s*Major winner\b/i) ||
    normalized.match(/\b(\d+)\s*x\s*Major winners\b/i);
  return match ? Number(match[1]) : 0;
}

function parseCurrentTeam(source, fallbackTeam) {
  const section = extractSectionWindow(source, 'Current team');
  const normalized = normalizeWhitespace(section);
  if (!normalized) {
    return fallbackTeam || 'Unknown';
  }
  const boundary = String.raw`(?=\s+Prize money|\s+Player achievements|\s+Info\b|\s+Top 20\b|\s+Team stats\b|\s+[A-Za-z0-9_.-]+'?s statistics\b)`;
  const noTeamPattern = new RegExp(String.raw`Current team\s*Team\s*No team${boundary}`, 'i');
  const noTeamCompactPattern = new RegExp(String.raw`Current team\s*No team${boundary}`, 'i');

  if (noTeamPattern.test(normalized) || noTeamCompactPattern.test(normalized)) {
    return 'No team';
  }

  const teamPattern = new RegExp(String.raw`Current team\s*Team\s*(.+?)${boundary}`, 'i');
  const compactTeamPattern = new RegExp(String.raw`Current team\s*(.+?)${boundary}`, 'i');
  const teamMatch = normalized.match(teamPattern) || normalized.match(compactTeamPattern);

  if (!teamMatch) {
    return fallbackTeam || 'Unknown';
  }

  let currentTeam = clampText(teamMatch[1]);
  if (!currentTeam) {
    return fallbackTeam || 'Unknown';
  }

  if (/^No team$/i.test(currentTeam)) {
    return 'No team';
  }

  const isBenched = /\(benched\)|\bBENCHED\b/i.test(currentTeam);
  currentTeam = currentTeam.replace(/\s*\(benched\)\s*/i, ' ').replace(/\bBENCHED\b/i, ' ').trim();

  return isBenched ? `${currentTeam} (benched)` : currentTeam;
}

function parsePrimaryRole(source) {
  const normalized = normalizeWhitespace(extractSectionWindow(source, 'Primary role', 120) || source);
  const match =
    normalized.match(/\bPrimary role\s*(AWPer|Rifler|Coach)\b/i) ||
    normalized.match(/\bPlayer\s*(AWPer|Rifler|Coach)\s*Primary role\b/i) ||
    normalized.match(/\b(AWPer|Rifler|Coach)\b\s*Primary role\b/i);

  if (!match) {
    return null;
  }

  const role = match[1];
  return /^coach$/i.test(role) ? 'Unknown' : role;
}

function inferRoleFromSource(source) {
  const primaryRole = parsePrimaryRole(source);
  if (primaryRole) {
    return primaryRole;
  }

  const sniping = parseSnipingValue(source);
  if (!Number.isFinite(sniping)) {
    return 'Unknown';
  }
  return sniping > 60 ? 'AWPer' : 'Rifler';
}

function inferRoleFromSnapshot(pageSnapshot) {
  const directPrimaryRole =
    pageSnapshot?.primaryRoleText && /^coach$/i.test(pageSnapshot.primaryRoleText)
      ? 'Unknown'
      : pageSnapshot?.primaryRoleText || null;
  if (directPrimaryRole) {
    return directPrimaryRole;
  }

  const linePrimaryRole = parsePrimaryRoleFromLines(pageSnapshot?.bodyLines);
  if (linePrimaryRole) {
    return linePrimaryRole;
  }

  const directSniping = Number.isFinite(pageSnapshot?.snipingValue) ? pageSnapshot.snipingValue : null;
  const lineSniping = parseSnipingValueFromLines(pageSnapshot?.bodyLines);
  const sniping = Number.isFinite(directSniping) ? directSniping : lineSniping;
  if (Number.isFinite(sniping)) {
    return sniping > 60 ? 'AWPer' : 'Rifler';
  }

  return inferRoleFromSource(pageSnapshot?.bodyText || '');
}

function inferRoleFromStatsSnapshot(statsSnapshot) {
  const directSniping = Number.isFinite(statsSnapshot?.snipingValue) ? statsSnapshot.snipingValue : null;
  const lineSniping = parseSnipingValueFromLines(statsSnapshot?.bodyLines);
  const sniping =
    Number.isFinite(directSniping) ? directSniping : Number.isFinite(lineSniping) ? lineSniping : parseSnipingValue(statsSnapshot?.bodyText || '');

  if (!Number.isFinite(sniping)) {
    return 'Unknown';
  }

  return sniping > 60 ? 'AWPer' : 'Rifler';
}

async function enrichPlayer(player, page) {
  const pageSnapshot = await loadHtmlInBrowser(page, player.profileUrl, player.name);
  const parseSource = pageSnapshot.bodyText;
  const age = parseAge(parseSource);
  const team = parseCurrentTeam(parseSource, player.team);
  let role = inferRoleFromSnapshot(pageSnapshot);
  if (role === 'Unknown') {
    const statsUrl = toStatsPlayerLink(player.profileUrl);
    if (statsUrl) {
      try {
        const statsSnapshot = await loadStatsInBrowser(page, statsUrl, player.name);
        role = inferRoleFromStatsSnapshot(statsSnapshot);
      } catch {
        // keep the original Unknown role when stats fallback fails
      }
    }
  }
  const majors = parseMajorWins(parseSource);

  return {
    ...player,
    age,
    team,
    teamLogoUrl: /^No team$/i.test(team)
      ? ''
      : normalizeAssetUrl(pageSnapshot.currentTeamLogoUrl) || player.teamLogoUrl || '',
    role,
    majors,
    imageUrl: pageSnapshot.imageUrl || player.imageUrl || ''
  };
}

async function loadResumeEntries() {
  try {
    const raw = await fs.readFile(PARTIAL_OUTPUT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function loadExistingOutputEntries() {
  try {
    const raw = await fs.readFile(OUTPUT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function hasCompleteCoverage(players, entries) {
  if (!Array.isArray(players) || !Array.isArray(entries) || entries.length !== players.length) {
    return false;
  }

  const entryMap = new Map(entries.map((entry) => [entry?.id, entry]));
  return players.every((player) => entryMap.has(player.id));
}

function mergePlayerEntry(basePlayer, cachedPlayer) {
  const merged = {
    ...(cachedPlayer || {}),
    ...basePlayer
  };
  const country = normalizeWhitespace(cachedPlayer?.country) || normalizeWhitespace(basePlayer.country) || 'Unknown';
  const team = normalizeWhitespace(cachedPlayer?.team) || normalizeWhitespace(basePlayer.team) || 'Unknown';
  const role = normalizeWhitespace(cachedPlayer?.role);
  const imageUrl = normalizeAssetUrl(cachedPlayer?.imageUrl || '');
  const profileUrl = normalizeWhitespace(cachedPlayer?.profileUrl) || basePlayer.profileUrl;
  const baseTeamLogoUrl = normalizeAssetUrl(basePlayer.teamLogoUrl || '');
  const cachedTeamLogoUrl = normalizeAssetUrl(cachedPlayer?.teamLogoUrl || '');

  return {
    ...merged,
    id: basePlayer.id,
    name: normalizeWhitespace(cachedPlayer?.name) || basePlayer.name,
    country,
    team,
    teamLogoUrl: /^No team$/i.test(team) ? '' : cachedTeamLogoUrl || baseTeamLogoUrl,
    profileUrl,
    age: Number.isFinite(cachedPlayer?.age) ? cachedPlayer.age : null,
    role: !role || /^coach$/i.test(role) ? 'Unknown' : role,
    majors: Number.isFinite(cachedPlayer?.majors) && cachedPlayer.majors >= 0 ? cachedPlayer.majors : 0,
    imageUrl
  };
}

function buildRetryInvalidSeedEntries(players, partialEntries, existingOutputEntries) {
  const partialMap = new Map((partialEntries || []).map((entry) => [entry?.id, entry]));
  const outputMap = new Map((existingOutputEntries || []).map((entry) => [entry?.id, entry]));
  const partialMatchesTotalCount = Array.isArray(partialEntries) && partialEntries.length === players.length;
  const partialHasCompleteCoverage = hasCompleteCoverage(players, partialEntries);
  const seedEntries = [];
  let supplementedFromOutput = 0;
  let seededFromTable = 0;

  for (const player of players) {
    const partialEntry = partialMap.get(player.id);
    if (partialHasCompleteCoverage && partialEntry) {
      seedEntries.push(mergePlayerEntry(player, partialEntry));
      continue;
    }

    if (partialEntry) {
      seedEntries.push(mergePlayerEntry(player, partialEntry));
      continue;
    }

    const outputEntry = outputMap.get(player.id);
    if (outputEntry) {
      seedEntries.push(mergePlayerEntry(player, outputEntry));
      supplementedFromOutput += 1;
      continue;
    }

    seedEntries.push(mergePlayerEntry(player));
    seededFromTable += 1;
  }

  return {
    seedEntries,
    partialMatchesTotalCount,
    partialHasCompleteCoverage,
    supplementedFromOutput,
    seededFromTable
  };
}

function getInvalidFields(player) {
  const invalidFields = [];
  if (!player || typeof player !== 'object') {
    return ['record'];
  }

  if (!Number.isFinite(player.id)) {
    invalidFields.push('id');
  }
  if (!normalizeWhitespace(player.name)) {
    invalidFields.push('name');
  }
  if (!normalizeWhitespace(player.country) || player.country === 'Unknown') {
    invalidFields.push('country');
  }
  if (!normalizeWhitespace(player.team) || player.team === 'Unknown') {
    invalidFields.push('team');
  }
  if (normalizeWhitespace(player.team) && player.team !== 'Unknown' && player.team !== 'No team' && !normalizeWhitespace(player.teamLogoUrl)) {
    invalidFields.push('teamLogoUrl');
  }
  if (!Number.isFinite(player.age)) {
    invalidFields.push('age');
  }
  if (!normalizeWhitespace(player.role) || player.role === 'Unknown') {
    invalidFields.push('role');
  }
  if (!Number.isFinite(player.majors) || player.majors < 0) {
    invalidFields.push('majors');
  }
  if (!normalizeWhitespace(player.profileUrl)) {
    invalidFields.push('profileUrl');
  }
  if (!normalizeWhitespace(player.imageUrl)) {
    invalidFields.push('imageUrl');
  }

  return invalidFields;
}

function buildProgressLine(index, total, player, invalidFields, errorMessage = '') {
  const base = `处理 ${index + 1}/${total}: ${player.name}`;
  const invalidSuffix =
    invalidFields.length > 0 ? ` [无效字段: ${invalidFields.join(', ')}]` : '';
  const errorSuffix = errorMessage ? ` [处理失败: ${errorMessage}]` : '';
  return `${base}${invalidSuffix}${errorSuffix}`;
}

function getResumeCount(players, resumeEntries) {
  let count = 0;
  const maxLength = Math.min(players.length, resumeEntries.length);
  while (count < maxLength) {
    if (players[count]?.id !== resumeEntries[count]?.id) {
      break;
    }
    count += 1;
  }
  return count;
}

async function writePartialOutput(output) {
  await fs.mkdir(path.dirname(PARTIAL_OUTPUT_PATH), { recursive: true });
  await fs.writeFile(PARTIAL_OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
}

function parseCliArgs(argv) {
  let htmlPath = DEFAULT_HTML_PATH;
  let retryInvalid = false;

  for (const arg of argv) {
    if (arg === '--retry-invalid') {
      retryInvalid = true;
      continue;
    }

    if (!arg.startsWith('--')) {
      htmlPath = path.resolve(arg);
    }
  }

  return { htmlPath, retryInvalid };
}

async function buildPlayers(htmlPath = DEFAULT_HTML_PATH, options = {}) {
  const { retryInvalid = false } = options;
  const html = await fs.readFile(htmlPath, 'utf8');
  const players = parseMajorStatsHtml(html);
  const resumeEntries = await loadResumeEntries();
  const existingOutputEntries = retryInvalid ? await loadExistingOutputEntries() : [];
  const canResumeFromPartial = !retryInvalid && resumeEntries.length > 0 && resumeEntries.length < players.length;
  const resumeSeedEntries = canResumeFromPartial ? resumeEntries : [];
  const resumeCount = canResumeFromPartial ? getResumeCount(players, resumeSeedEntries) : 0;
  const output = canResumeFromPartial
    ? resumeSeedEntries.slice(0, resumeCount).map((entry, index) => mergePlayerEntry(players[index], entry))
    : [];
  let retrySeedEntries = [];
  let page = null;

  async function getBrowserPage() {
    if (!page) {
      page = await connectToBrowserPage();
      console.log('浏览器已就绪。若 HLTV 弹出安全验证，请先在打开的浏览器窗口中完成验证。');
    }
    return page;
  }

  try {
    if (retryInvalid) {
      const retrySeed = buildRetryInvalidSeedEntries(players, resumeEntries, existingOutputEntries);
      retrySeedEntries = retrySeed.seedEntries;
      console.log(
        `已启用 --retry-invalid。总表 ${players.length} 人，players.partial.json ${resumeEntries.length} 人。`
      );

      if (retrySeed.partialMatchesTotalCount && retrySeed.partialHasCompleteCoverage) {
        console.log('players.partial.json 与总表人数一致，直接检查无效字段。');
      } else {
        console.log('players.partial.json 与总表人数不一致，先补齐缺失选手到 partial。');
        console.log(
          `已补齐缺失记录：来自 players.json ${retrySeed.supplementedFromOutput} 人，来自总表基础字段 ${retrySeed.seededFromTable} 人。`
        );
        await writePartialOutput(retrySeedEntries);
      }
    } else if (resumeCount > 0) {
      console.log(`检测到已有进度，已从 ${resumeCount + 1}/${players.length} 继续执行。`);
    }

    for (let index = retryInvalid ? 0 : resumeCount; index < players.length; index += 1) {
      const player = players[index];
      const seedPlayer = retryInvalid ? retrySeedEntries[index] || mergePlayerEntry(player) : null;
      if (retryInvalid) {
        const invalidFields = getInvalidFields(seedPlayer);
        if (invalidFields.length === 0) {
          output.push(seedPlayer);
          console.log(`复用 ${index + 1}/${players.length}: ${player.name}`);
          if ((index + 1) % CHECKPOINT_INTERVAL === 0 || index === players.length - 1) {
            await writePartialOutput(output);
          }
          continue;
        }
      }

      try {
        const enriched = await enrichPlayer(retryInvalid ? seedPlayer : player, await getBrowserPage());
        const invalidFields = getInvalidFields(enriched);
        output.push(enriched);
        console.log(buildProgressLine(index, players.length, player, invalidFields));
      } catch (error) {
        const fallbackPlayer = retryInvalid
          ? seedPlayer
          : {
              ...player,
              age: null,
              teamLogoUrl: player.teamLogoUrl || '',
              role: 'Unknown',
              majors: 0,
              imageUrl: ''
            };
        const invalidFields = getInvalidFields(fallbackPlayer);
        output.push(fallbackPlayer);
        console.warn(buildProgressLine(index, players.length, player, invalidFields, error.message));
      }

      if ((index + 1) % CHECKPOINT_INTERVAL === 0 || index === players.length - 1) {
        await writePartialOutput(output);
      }
    }
  } finally {
    page?.close();
  }

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writePartialOutput(output);
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  try {
    await fs.unlink(PARTIAL_OUTPUT_PATH);
  } catch {
    // ignore cleanup errors
  }
  return output;
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const players = await buildPlayers(options.htmlPath, options);
  console.log(`已生成 ${players.length} 条选手数据到 ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});

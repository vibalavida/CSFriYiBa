const MAX_GUESSES = 10;
const STORAGE_POOL_KEY = 'csfriyiba.selectedPoolId';
const STORAGE_BACKGROUND_KEY = 'csfriyiba.background';
const STORAGE_SNOW_KEY = 'csfriyiba.snowEffectEnabled';
const DEFAULT_POOL_ID = 'all-gods';
const DEFAULT_BACKGROUND_ID = 'cologne-stage';
const SETTINGS_TAB_POOL = 'pool';
const SETTINGS_TAB_BACKGROUND = 'background';
const DEFAULT_POOLS = [
  {
    id: 'all-gods',
    name: 'CS大王',
    description: '包含当前数据集中的全部职业选手，题量最大，难度最高。',
    count: null
  },
  {
    id: 'top-bro',
    name: 'TOP哥榜单',
    description: '由近三个月 Top30 战队成员，加上近三个月 Top50 选手合并组成，适合常规游玩。',
    count: null
  },
  {
    id: 'major-king',
    name: 'major大王',
    description: '只包含参与过 Major 的选手。',
    count: null
  }
];
const BACKGROUND_PRESETS = [
  {
    id: 'cologne-stage',
    name: '暖光灯',
    image:
      'radial-gradient(circle at 50% 12%, rgba(255, 215, 122, 0.42), transparent 24%), radial-gradient(circle at 15% 18%, rgba(255, 159, 67, 0.26), transparent 20%), radial-gradient(circle at 85% 16%, rgba(255, 159, 67, 0.26), transparent 18%), linear-gradient(180deg, rgba(31, 23, 54, 0.84) 0%, rgba(14, 18, 35, 0.94) 42%, rgba(10, 12, 22, 1) 100%), linear-gradient(120deg, rgba(255, 186, 73, 0.16) 0%, transparent 28%, transparent 72%, rgba(255, 186, 73, 0.12) 100%)'
  },
  {
    id: 'arena-blue',
    name: '冷光灯',
    image:
      'radial-gradient(circle at 50% 8%, rgba(130, 192, 255, 0.34), transparent 22%), radial-gradient(circle at 20% 18%, rgba(82, 145, 255, 0.28), transparent 18%), radial-gradient(circle at 80% 18%, rgba(82, 145, 255, 0.28), transparent 18%), linear-gradient(180deg, rgba(17, 31, 64, 0.9) 0%, rgba(10, 20, 41, 0.96) 45%, rgba(7, 14, 28, 1) 100%)'
  },
  {
    id: 'sunset-rush',
    name: '落日樱红🌸',
    image:
      'radial-gradient(circle at 50% 14%, rgba(255, 210, 144, 0.34), transparent 22%), radial-gradient(circle at 22% 24%, rgba(255, 154, 118, 0.22), transparent 18%), radial-gradient(circle at 78% 24%, rgba(255, 129, 159, 0.24), transparent 18%), linear-gradient(180deg, rgba(54, 30, 64, 0.86) 0%, rgba(23, 18, 42, 0.95) 48%, rgba(12, 15, 28, 1) 100%)'
  }
];

function loadStoredBackgroundSetting() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_BACKGROUND_KEY) || 'null');
  } catch {
    return null;
  }
}

function loadStoredSnowSetting() {
  return localStorage.getItem(STORAGE_SNOW_KEY) === 'true';
}

const state = {
  players: [],
  pools: DEFAULT_POOLS.slice(),
  currentPoolId: localStorage.getItem(STORAGE_POOL_KEY) || DEFAULT_POOL_ID,
  pendingPoolId: null,
  currentBackground: null,
  pendingBackground: null,
  currentSnowEnabled: false,
  pendingSnowEnabled: false,
  activeSettingsTab: SETTINGS_TAB_POOL,
  targetPlayer: null,
  history: [],
  suggestions: [],
  activeSuggestionIndex: -1,
  roundFinished: false
};

const elements = {
  statusText: document.getElementById('statusText'),
  cacheText: document.getElementById('cacheText'),
  poolText: document.getElementById('poolText'),
  attemptText: document.getElementById('attemptText'),
  guessInput: document.getElementById('guessInput'),
  suggestions: document.getElementById('suggestions'),
  submitGuessButton: document.getElementById('submitGuessButton'),
  surrenderButton: document.getElementById('surrenderButton'),
  newRoundButton: document.getElementById('newRoundButton'),
  appBackground: document.getElementById('appBackground'),
  snowCanvas: document.getElementById('snowCanvas'),
  settingsButton: document.getElementById('settingsButton'),
  settingsModal: document.getElementById('settingsModal'),
  settingsCloseButton: document.getElementById('settingsCloseButton'),
  settingsSaveButton: document.getElementById('settingsSaveButton'),
  settingsTabPool: document.getElementById('settingsTabPool'),
  settingsTabBackground: document.getElementById('settingsTabBackground'),
  settingsPanelPool: document.getElementById('settingsPanelPool'),
  settingsPanelBackground: document.getElementById('settingsPanelBackground'),
  poolOptions: document.getElementById('poolOptions'),
  backgroundOptions: document.getElementById('backgroundOptions'),
  snowEffectToggle: document.getElementById('snowEffectToggle'),
  backgroundUploadInput: document.getElementById('backgroundUploadInput'),
  backgroundUploadButton: document.getElementById('backgroundUploadButton'),
  historyTableBody: document.getElementById('historyTableBody'),
  resultCard: document.getElementById('resultCard'),
  resultTitle: document.getElementById('resultTitle'),
  resultDescription: document.getElementById('resultDescription'),
  resultLink: document.getElementById('resultLink'),
  retryRoundButton: document.getElementById('retryRoundButton'),
  answerModal: document.getElementById('answerModal'),
  answerModalImage: document.getElementById('answerModalImage'),
  answerModalDescription: document.getElementById('answerModalDescription'),
  answerModalCloseButton: document.getElementById('answerModalCloseButton')
};

const COUNTRY_METADATA = {
  Argentina: { code: 'AR', lat: -34.6, lng: -58.4 },
  Australia: { code: 'AU', lat: -35.3, lng: 149.1 },
  Austria: { code: 'AT', lat: 48.2, lng: 16.4 },
  Belarus: { code: 'BY', lat: 53.9, lng: 27.6 },
  Belgium: { code: 'BE', lat: 50.8, lng: 4.4 },
  'Bosnia and Herzegovina': { code: 'BA', lat: 43.9, lng: 18.4 },
  Brazil: { code: 'BR', lat: -15.8, lng: -47.9 },
  Bulgaria: { code: 'BG', lat: 42.7, lng: 23.3 },
  Canada: { code: 'CA', lat: 45.4, lng: -75.7 },
  Chile: { code: 'CL', lat: -33.4, lng: -70.7 },
  China: { code: 'CN', lat: 39.9, lng: 116.4 },
  Colombia: { code: 'CO', lat: 4.7, lng: -74.1 },
  Croatia: { code: 'HR', lat: 45.8, lng: 16.0 },
  'Czech Republic': { code: 'CZ', lat: 50.1, lng: 14.4 },
  Denmark: { code: 'DK', lat: 55.7, lng: 12.6 },
  Estonia: { code: 'EE', lat: 59.4, lng: 24.8 },
  Finland: { code: 'FI', lat: 60.2, lng: 24.9 },
  France: { code: 'FR', lat: 48.9, lng: 2.4 },
  Germany: { code: 'DE', lat: 52.5, lng: 13.4 },
  Greece: { code: 'GR', lat: 37.98, lng: 23.7 },
  Guatemala: { code: 'GT', lat: 14.6, lng: -90.5 },
  Hungary: { code: 'HU', lat: 47.5, lng: 19.0 },
  India: { code: 'IN', lat: 28.6, lng: 77.2 },
  Indonesia: { code: 'ID', lat: -6.2, lng: 106.8 },
  Ireland: { code: 'IE', lat: 53.3, lng: -6.3 },
  Israel: { code: 'IL', lat: 31.8, lng: 35.2 },
  Italy: { code: 'IT', lat: 41.9, lng: 12.5 },
  Kazakhstan: { code: 'KZ', lat: 51.2, lng: 71.4 },
  Kosovo: { code: 'XK', lat: 42.7, lng: 21.2 },
  Latvia: { code: 'LV', lat: 56.9, lng: 24.1 },
  Lithuania: { code: 'LT', lat: 54.7, lng: 25.3 },
  Malaysia: { code: 'MY', lat: 3.1, lng: 101.7 },
  Mexico: { code: 'MX', lat: 19.4, lng: -99.1 },
  Moldova: { code: 'MD', lat: 47.0, lng: 28.9 },
  Mongolia: { code: 'MN', lat: 47.9, lng: 106.9 },
  Montenegro: { code: 'ME', lat: 42.4, lng: 19.3 },
  Netherlands: { code: 'NL', lat: 52.4, lng: 4.9 },
  'New Zealand': { code: 'NZ', lat: -41.3, lng: 174.8 },
  'North Macedonia': { code: 'MK', lat: 41.99, lng: 21.4 },
  Norway: { code: 'NO', lat: 59.9, lng: 10.8 },
  Pakistan: { code: 'PK', lat: 33.7, lng: 73.1 },
  Peru: { code: 'PE', lat: -12.0, lng: -77.0 },
  Poland: { code: 'PL', lat: 52.2, lng: 21.0 },
  Portugal: { code: 'PT', lat: 38.7, lng: -9.1 },
  Romania: { code: 'RO', lat: 44.4, lng: 26.1 },
  Russia: { code: 'RU', lat: 55.8, lng: 37.6 },
  Serbia: { code: 'RS', lat: 44.8, lng: 20.5 },
  Singapore: { code: 'SG', lat: 1.35, lng: 103.8 },
  Slovakia: { code: 'SK', lat: 48.1, lng: 17.1 },
  Slovenia: { code: 'SI', lat: 46.1, lng: 14.5 },
  'South Africa': { code: 'ZA', lat: -25.7, lng: 28.2 },
  Spain: { code: 'ES', lat: 40.4, lng: -3.7 },
  Sweden: { code: 'SE', lat: 59.3, lng: 18.1 },
  Switzerland: { code: 'CH', lat: 46.9, lng: 7.4 },
  Thailand: { code: 'TH', lat: 13.8, lng: 100.5 },
  Turkey: { code: 'TR', lat: 39.9, lng: 32.9 },
  Ukraine: { code: 'UA', lat: 50.5, lng: 30.5 },
  'United Kingdom': { code: 'GB', lat: 51.5, lng: -0.1 },
  'United States': { code: 'US', lat: 38.9, lng: -77.0 },
  Uruguay: { code: 'UY', lat: -34.9, lng: -56.2 },
  Venezuela: { code: 'VE', lat: 10.5, lng: -66.9 },
  Vietnam: { code: 'VN', lat: 21.0, lng: 105.8 }
};
const COUNTRY_VERY_CLOSE_DISTANCE_KM = 1200;
const COUNTRY_CLOSE_DISTANCE_KM = 2500;
const snowState = {
  flakes: [],
  animationFrameId: null,
  enabled: false
};

function normalizeBackgroundSetting(rawSetting) {
  const presetIds = new Set(BACKGROUND_PRESETS.map((item) => item.id));
  if (
    rawSetting &&
    rawSetting.type === 'custom' &&
    typeof rawSetting.image === 'string' &&
    rawSetting.image.startsWith('data:image/')
  ) {
    return {
      type: 'custom',
      name: normalizeWhitespace(rawSetting.name) || '自定义背景',
      image: rawSetting.image
    };
  }

  if (rawSetting && rawSetting.type === 'preset' && presetIds.has(rawSetting.id)) {
    return { type: 'preset', id: rawSetting.id };
  }

  return { type: 'preset', id: DEFAULT_BACKGROUND_ID };
}

function cloneBackgroundSetting(setting) {
  const normalized = normalizeBackgroundSetting(setting);
  return normalized.type === 'custom'
    ? { type: 'custom', name: normalized.name, image: normalized.image }
    : { type: 'preset', id: normalized.id };
}

function areBackgroundSettingsEqual(first, second) {
  const left = normalizeBackgroundSetting(first);
  const right = normalizeBackgroundSetting(second);
  return left.type === right.type && left.id === right.id && left.image === right.image && left.name === right.name;
}

function getBackgroundPreset(backgroundId) {
  return BACKGROUND_PRESETS.find((item) => item.id === backgroundId) || BACKGROUND_PRESETS[0];
}

function getBackgroundImageValue(setting) {
  const normalized = normalizeBackgroundSetting(setting);
  if (normalized.type === 'custom') {
    return `url("${normalized.image}")`;
  }
  return getBackgroundPreset(normalized.id).image;
}

function applyBackground(setting) {
  elements.appBackground.style.backgroundImage = getBackgroundImageValue(setting);
}

function createSnowShardProfile(radius) {
  const pointCount = 4 + Math.floor(Math.random() * 4);
  const points = [];

  for (let index = 0; index < pointCount; index += 1) {
    const angle = (Math.PI * 2 * index) / pointCount;
    const distance = radius * (0.55 + Math.random() * 0.75);
    points.push({ angle, distance });
  }

  return points;
}

function createSnowflake(width, height) {
  const radius = 1.2 + Math.random() * 3.8;
  return {
    x: Math.random() * Math.max(width, 1),
    y: Math.random() * Math.max(height, 1),
    radius,
    speedY: 0.7 + Math.random() * 1.8,
    speedX: -0.35 + Math.random() * 0.7,
    driftAmplitude: 0.15 + Math.random() * 0.7,
    driftPhase: Math.random() * Math.PI * 2,
    driftSpeed: 0.01 + Math.random() * 0.03,
    opacity: 0.24 + Math.random() * 0.52,
    rotation: Math.random() * Math.PI * 2,
    rotationSpeed: (-0.02 + Math.random() * 0.04) * (Math.random() > 0.5 ? 1 : -1),
    shardPoints: createSnowShardProfile(radius)
  };
}

function resetSnowflake(flake, width, height, respawnAbove = false) {
  flake.x = Math.random() * Math.max(width, 1);
  flake.y = respawnAbove ? -10 - Math.random() * 40 : Math.random() * Math.max(height, 1);
  flake.radius = 1.2 + Math.random() * 3.8;
  flake.speedY = 0.7 + Math.random() * 1.8;
  flake.speedX = -0.35 + Math.random() * 0.7;
  flake.driftAmplitude = 0.15 + Math.random() * 0.7;
  flake.driftPhase = Math.random() * Math.PI * 2;
  flake.driftSpeed = 0.01 + Math.random() * 0.03;
  flake.opacity = 0.24 + Math.random() * 0.52;
  flake.rotation = Math.random() * Math.PI * 2;
  flake.rotationSpeed = (-0.02 + Math.random() * 0.04) * (Math.random() > 0.5 ? 1 : -1);
  flake.shardPoints = createSnowShardProfile(flake.radius);
}

function resizeSnowCanvas() {
  const canvas = elements.snowCanvas;
  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
}

function ensureSnowflakes() {
  const canvas = elements.snowCanvas;
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  const desiredCount = Math.max(60, Math.min(150, Math.round(width / 12)));

  while (snowState.flakes.length < desiredCount) {
    snowState.flakes.push(createSnowflake(width, height));
  }
  if (snowState.flakes.length > desiredCount) {
    snowState.flakes.length = desiredCount;
  }
}

function drawSnowFrame() {
  if (!snowState.enabled) {
    return;
  }

  const canvas = elements.snowCanvas;
  const context = canvas.getContext('2d');
  if (!context) {
    return;
  }

  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);

  for (const flake of snowState.flakes) {
    flake.driftPhase += flake.driftSpeed;
    flake.x += flake.speedX + Math.sin(flake.driftPhase) * flake.driftAmplitude;
    flake.y += flake.speedY;
    flake.rotation += flake.rotationSpeed;

    if (flake.y - flake.radius > height || flake.x < -20 || flake.x > width + 20) {
      resetSnowflake(flake, width, height, true);
    }

    context.beginPath();
    context.fillStyle = `rgba(255, 255, 255, ${flake.opacity})`;
    flake.shardPoints.forEach((point, index) => {
      const angle = point.angle + flake.rotation;
      const x = flake.x + Math.cos(angle) * point.distance;
      const y = flake.y + Math.sin(angle) * point.distance;
      if (index === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    });
    context.closePath();
    context.fill();
  }

  snowState.animationFrameId = window.requestAnimationFrame(drawSnowFrame);
}

function startSnowEffect() {
  if (snowState.enabled) {
    return;
  }

  snowState.enabled = true;
  elements.snowCanvas.classList.remove('hidden');
  resizeSnowCanvas();
  ensureSnowflakes();
  drawSnowFrame();
}

function stopSnowEffect() {
  snowState.enabled = false;
  if (snowState.animationFrameId !== null) {
    window.cancelAnimationFrame(snowState.animationFrameId);
    snowState.animationFrameId = null;
  }

  const canvas = elements.snowCanvas;
  const context = canvas.getContext('2d');
  if (context) {
    context.clearRect(0, 0, canvas.width, canvas.height);
  }
  elements.snowCanvas.classList.add('hidden');
}

function applySnowEffect(enabled) {
  if (enabled) {
    startSnowEffect();
  } else {
    stopSnowEffect();
  }
}

async function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取图片失败，请重试'));
    reader.readAsDataURL(file);
  });
}

async function loadImageElement(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片格式无法识别，请换一张图片'));
    image.src = dataUrl;
  });
}

async function normalizeUploadedBackground(file) {
  const rawDataUrl = await readFileAsDataUrl(file);
  const image = await loadImageElement(rawDataUrl);
  const maxSize = 1920;
  const scale = Math.min(1, maxSize / Math.max(image.width || 1, image.height || 1));
  const width = Math.max(1, Math.round((image.width || 1) * scale));
  const height = Math.max(1, Math.round((image.height || 1) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('浏览器暂不支持背景图片处理');
  }

  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.86);
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function getCountryMetadata(countryName) {
  return COUNTRY_METADATA[String(countryName || '').trim()] || null;
}

function getCountryFlagUrl(countryCode) {
  if (!/^[A-Z]{2}$/.test(String(countryCode || ''))) {
    return null;
  }

  return `https://flagcdn.com/24x18/${String(countryCode).toLowerCase()}.png`;
}

function renderCountryContent(countryName, hint = '') {
  const metadata = getCountryMetadata(countryName);
  const flagUrl = metadata ? getCountryFlagUrl(metadata.code) : null;
  const escapedHint = String(hint || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const flagHtml = flagUrl
    ? `<img class="country-flag" src="${flagUrl}" alt="${countryName} 国旗" loading="lazy" width="24" height="18">`
    : '<span class="country-flag country-flag-fallback" aria-hidden="true"></span>';
  return `<span class="country-cell" data-tooltip="${escapedHint}">${flagHtml}<span>${countryName}</span></span>`;
}

function calculateCountryDistanceKm(firstCountry, secondCountry) {
  const first = getCountryMetadata(firstCountry);
  const second = getCountryMetadata(secondCountry);
  if (!first || !second) {
    return null;
  }

  const earthRadiusKm = 6371;
  const deltaLat = toRadians(second.lat - first.lat);
  const deltaLng = toRadians(second.lng - first.lng);
  const firstLat = toRadians(first.lat);
  const secondLat = toRadians(second.lat);
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(firstLat) * Math.cos(secondLat) * Math.sin(deltaLng / 2) ** 2;
  const centralAngle = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return earthRadiusKm * centralAngle;
}

function setStatus(message, cacheMessage = '') {
  elements.statusText.textContent = message;
  elements.cacheText.textContent = cacheMessage;
}

function updatePoolText() {
  const pool = state.pools.find((item) => item.id === state.currentPoolId);
  const poolName = pool ? pool.name : 'CS大王';
  const playerCount = Number.isFinite(pool?.count) ? pool.count : state.players.length;
  elements.poolText.textContent = `题库：${poolName}（共 ${playerCount} 名选手）`;
}

function setSettingsTab(tabId) {
  state.activeSettingsTab = tabId === SETTINGS_TAB_BACKGROUND ? SETTINGS_TAB_BACKGROUND : SETTINGS_TAB_POOL;
  elements.settingsTabPool.classList.toggle('active', state.activeSettingsTab === SETTINGS_TAB_POOL);
  elements.settingsTabBackground.classList.toggle('active', state.activeSettingsTab === SETTINGS_TAB_BACKGROUND);
  elements.settingsPanelPool.classList.toggle('hidden', state.activeSettingsTab !== SETTINGS_TAB_POOL);
  elements.settingsPanelBackground.classList.toggle('hidden', state.activeSettingsTab !== SETTINGS_TAB_BACKGROUND);
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data;

  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('服务端返回了非 JSON 内容，请检查后端日志。');
  }

  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function getPoolQueryString() {
  return `pool=${encodeURIComponent(state.currentPoolId)}`;
}

function renderPoolOptions() {
  elements.poolOptions.innerHTML = '';
  if (!state.pools.length) {
    return;
  }

  state.pools.forEach((pool) => {
    const option = document.createElement('label');
    option.className = `pool-option${pool.id === state.pendingPoolId ? ' active' : ''}`;
    option.dataset.tooltip = pool.description;
    option.innerHTML = `
      <input type="radio" name="questionPool" value="${pool.id}" ${pool.id === state.pendingPoolId ? 'checked' : ''}>
      <span class="pool-option-title">${pool.name}</span>
      <span class="pool-option-meta">${Number.isFinite(pool.count) ? `当前可用 ${pool.count} 名选手` : '切换后自动按该题库加载'}</span>
    `;

    option.addEventListener('click', () => {
      state.pendingPoolId = pool.id;
      renderPoolOptions();
    });

    elements.poolOptions.appendChild(option);
  });
}

function renderBackgroundOptions() {
  elements.backgroundOptions.innerHTML = '';
  const pending = normalizeBackgroundSetting(state.pendingBackground);

  BACKGROUND_PRESETS.forEach((background) => {
    const option = document.createElement('label');
    const isActive = pending.type === 'preset' && pending.id === background.id;
    option.className = `background-option${isActive ? ' active' : ''}`;
    option.innerHTML = `
      <input type="radio" name="appBackground" value="${background.id}" ${isActive ? 'checked' : ''}>
      <span class="background-swatch"></span>
      <span class="background-option-title">${background.name}</span>
    `;
    option.querySelector('.background-swatch').style.backgroundImage = background.image;
    option.addEventListener('click', () => {
      state.pendingBackground = { type: 'preset', id: background.id };
      renderBackgroundOptions();
    });
    elements.backgroundOptions.appendChild(option);
  });

  const customOption = document.createElement('label');
  const isCustom = pending.type === 'custom';
  const customPreview = isCustom ? `url("${pending.image}")` : 'linear-gradient(135deg, rgba(96, 165, 250, 0.28), rgba(244, 114, 182, 0.28))';
  customOption.className = `background-option background-option-custom${isCustom ? ' active' : ''}`;
  customOption.innerHTML = `
    <input type="radio" name="appBackground" value="custom" ${isCustom ? 'checked' : ''}>
    <span class="background-swatch"></span>
    <span class="background-option-title">${isCustom ? pending.name : '自定义背景'}</span>
  `;
  customOption.querySelector('.background-swatch').style.backgroundImage = customPreview;
  customOption.addEventListener('click', () => {
    if (pending.type === 'custom') {
      state.pendingBackground = cloneBackgroundSetting(pending);
      renderBackgroundOptions();
    }
  });
  elements.backgroundOptions.appendChild(customOption);
  elements.snowEffectToggle.checked = Boolean(state.pendingSnowEnabled);
}

function openSettingsModal() {
  state.pendingPoolId = state.currentPoolId;
  state.pendingBackground = cloneBackgroundSetting(state.currentBackground);
  state.pendingSnowEnabled = state.currentSnowEnabled;
  renderPoolOptions();
  renderBackgroundOptions();
  setSettingsTab(state.activeSettingsTab);
  elements.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  elements.settingsModal.classList.add('hidden');
}

async function loadQuestionPools() {
  renderPoolOptions();
  try {
    const response = await fetchJson('/api/question-pools');
    state.pools = Array.isArray(response.pools) && response.pools.length ? response.pools : DEFAULT_POOLS.slice();
    const hasCurrentPool = state.pools.some((pool) => pool.id === state.currentPoolId);
    state.currentPoolId = hasCurrentPool ? state.currentPoolId : response.defaultPoolId || DEFAULT_POOL_ID;
  } catch {
    state.pools = DEFAULT_POOLS.slice();
    const hasCurrentPool = state.pools.some((pool) => pool.id === state.currentPoolId);
    state.currentPoolId = hasCurrentPool ? state.currentPoolId : DEFAULT_POOL_ID;
  }

  state.pendingPoolId = state.currentPoolId;
  updatePoolText();
  renderPoolOptions();
}

function renderSuggestions() {
  elements.suggestions.innerHTML = '';
  if (!state.suggestions.length || state.roundFinished) {
    return;
  }

  state.suggestions.forEach((player, index) => {
    const item = document.createElement('div');
    item.className = `suggestion-item${index === state.activeSuggestionIndex ? ' active' : ''}`;
    item.textContent = player.name;
    item.addEventListener('click', () => {
      elements.guessInput.value = player.name;
      state.suggestions = [];
      state.activeSuggestionIndex = -1;
      renderSuggestions();
    });
    elements.suggestions.appendChild(item);
  });
}

function compareText(guess, target) {
  return String(guess).toLowerCase() === String(target).toLowerCase() ? 'cell-correct' : 'cell-wrong';
}

function getComparableTextLength(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .length;
}

function parseTeamStatusInfo(value) {
  const raw = String(value || '').trim();
  const statuses = [];

  if (/\(contract\)/i.test(raw)) {
    statuses.push('contract');
  }
  if (/\(benched\)/i.test(raw)) {
    statuses.push('benched');
  }
  if (/\(coach\)/i.test(raw)) {
    statuses.push('coach');
  }

  const baseName = raw
    .replace(/\(contract\)/gi, ' ')
    .replace(/\(benched\)/gi, ' ')
    .replace(/\(coach\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    raw,
    baseName,
    normalizedBaseName: baseName.toLowerCase(),
    statuses
  };
}

function formatTeamStatuses(statuses) {
  const labelMap = {
    contract: 'contract',
    benched: 'benched',
    coach: 'coach'
  };

  return statuses.map((status) => labelMap[status] || status).join(' / ');
}

function compareTeam(guess, target) {
  if (String(guess).toLowerCase() === String(target).toLowerCase()) {
    return {
      className: 'cell-correct',
      hint: '战队完全匹配'
    };
  }

  const guessInfo = parseTeamStatusInfo(guess);
  const targetInfo = parseTeamStatusInfo(target);
  const sameBaseTeam =
    guessInfo.normalizedBaseName &&
    targetInfo.normalizedBaseName &&
    guessInfo.normalizedBaseName === targetInfo.normalizedBaseName;

  if (sameBaseTeam && (guessInfo.statuses.length || targetInfo.statuses.length)) {
    if (!guessInfo.statuses.length && targetInfo.statuses.length) {
      return {
        className: 'cell-team-status',
        hint: `战队主体相同，但答案带有状态标签：${formatTeamStatuses(targetInfo.statuses)}`
      };
    }

    if (guessInfo.statuses.length && !targetInfo.statuses.length) {
      return {
        className: 'cell-team-status',
        hint: `战队主体相同，但你猜中的队伍信息带有状态标签：${formatTeamStatuses(guessInfo.statuses)}`
      };
    }

    return {
      className: 'cell-team-status',
      hint: `战队主体相同，但状态标签不同：你猜的是 ${formatTeamStatuses(guessInfo.statuses)}，答案是 ${formatTeamStatuses(targetInfo.statuses)}`
    };
  }

  const diff = Math.abs(getComparableTextLength(guess) - getComparableTextLength(target));
  if (diff <= 1) {
    return {
      className: 'cell-close',
      hint: diff === 0 ? '战队名字长度相同' : `战队名字长度很接近，当前相差 ${diff} 个字符`
    };
  }

  if (diff <= 3) {
    return {
      className: 'cell-close',
      hint: `战队名字长度一般接近，当前相差 ${diff} 个字符`
    };
  }

  return {
    className: 'cell-wrong',
    hint: `战队名字长度差距较大，当前相差 ${diff} 个字符`
  };
}

function compareCountry(guess, target) {
  if (String(guess).toLowerCase() === String(target).toLowerCase()) {
    return {
      className: 'cell-correct',
      hint: '国家完全匹配'
    };
  }

  const distanceKm = calculateCountryDistanceKm(guess, target);
  if (distanceKm !== null && distanceKm <= COUNTRY_VERY_CLOSE_DISTANCE_KM) {
    return {
      className: 'cell-close',
      hint: `国家很接近，地理距离约 ${Math.round(distanceKm)} km`
    };
  }

  if (distanceKm !== null && distanceKm <= COUNTRY_CLOSE_DISTANCE_KM) {
    return {
      className: 'cell-close',
      hint: `国家一般接近，地理距离约 ${Math.round(distanceKm)} km`
    };
  }

  if (distanceKm !== null) {
    return {
      className: 'cell-wrong',
      hint: `国家完全不对，地理距离约 ${Math.round(distanceKm)} km`
    };
  }

  return {
    className: 'cell-wrong',
    hint: '国家完全不对'
  };
}

function compareNumber(guess, target, tolerance) {
  if (guess === target) {
    return 'cell-correct';
  }

  const diff = Math.abs(guess - target);
  if (diff <= tolerance) {
    return 'cell-close';
  }

  return guess > target ? 'cell-higher' : 'cell-lower';
}

function metricContent(value, target, className) {
  let indicator = '';
  if (className === 'cell-higher') {
    indicator = '↓';
  } else if (className === 'cell-lower') {
    indicator = '↑';
  } else if (className === 'cell-close') {
    indicator = value > target ? '↓' : '↑';
  }

  return `<span class="metric-cell"><span>${value}</span>${indicator ? `<span>${indicator}</span>` : ''}</span>`;
}

function renderTeamContent(player) {
  const teamName = player?.team || 'Unknown';
  const teamLogoUrl = String(player?.teamLogoUrl || '').trim();
  const escapedHint = String(player?.teamHint || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const logoHtml =
    teamLogoUrl && teamName !== 'No team'
      ? `<img class="team-logo" src="${teamLogoUrl}" alt="${teamName} 队标" loading="lazy" width="20" height="20">`
      : '<span class="team-logo team-logo-fallback" aria-hidden="true"></span>';
  return `<span class="team-cell" data-tooltip="${escapedHint}">${logoHtml}<span>${teamName}</span></span>`;
}

function renderHistory() {
  elements.historyTableBody.innerHTML = '';

  state.history.forEach((entry) => {
    const row = document.createElement('tr');
    const teamComparison = compareTeam(entry.player.team, state.targetPlayer.team);
    const roleClass = compareText(entry.player.role, state.targetPlayer.role);
    const countryComparison = compareCountry(entry.player.country, state.targetPlayer.country);
    const ageClass = compareNumber(entry.player.age, state.targetPlayer.age, 1);
    const majorsClass = compareNumber(entry.player.majors, state.targetPlayer.majors, 1);

    row.innerHTML = `
      <td>${entry.player.name}</td>
      <td class="${countryComparison.className}">${renderCountryContent(entry.player.country, countryComparison.hint)}</td>
      <td class="${ageClass}">${metricContent(entry.player.age, state.targetPlayer.age, ageClass)}</td>
      <td class="${roleClass}">${entry.player.role || 'Unknown'}</td>
      <td class="${teamComparison.className}">${renderTeamContent({ ...entry.player, teamHint: teamComparison.hint })}</td>
      <td class="${majorsClass}">${metricContent(entry.player.majors, state.targetPlayer.majors, majorsClass)}</td>
    `;

    elements.historyTableBody.appendChild(row);
  });
}

function updateAttemptText() {
  elements.attemptText.textContent = `已猜 ${state.history.length}/${MAX_GUESSES} 次`;
}

function setRoundInputsDisabled(disabled) {
  elements.guessInput.disabled = disabled;
  elements.submitGuessButton.disabled = disabled;
  elements.surrenderButton.disabled = disabled;
}

function hideAnswerModal() {
  elements.answerModal.classList.add('hidden');
  elements.answerModalImage.classList.add('hidden');
  elements.answerModalImage.removeAttribute('src');
}

function showAnswerModal(win, surrendered = false) {
  elements.answerModalDescription.textContent = win
    ? `你在 ${state.history.length} 次内猜中了 ${state.targetPlayer.name}。`
    : surrendered
      ? `你选择了投降，本局答案是 ${state.targetPlayer.name}。`
      : `你已经猜了 ${MAX_GUESSES} 次，仍未猜中。答案是 ${state.targetPlayer.name}。`;

  if (state.targetPlayer.imageUrl) {
    elements.answerModalImage.src = state.targetPlayer.imageUrl;
    elements.answerModalImage.alt = `${state.targetPlayer.name} 的 HLTV 照片`;
    elements.answerModalImage.classList.remove('hidden');
  } else {
    elements.answerModalImage.classList.add('hidden');
    elements.answerModalImage.removeAttribute('src');
  }

  elements.answerModal.classList.remove('hidden');
}

function showResult(win, surrendered = false) {
  elements.resultCard.classList.remove('hidden');
  elements.resultTitle.textContent = win ? '猜对了！' : surrendered ? '本局认输' : '本局失败';
  elements.resultDescription.textContent = win
    ? `你猜中了 ${state.targetPlayer.name}。`
    : surrendered
      ? `你主动结束了本局，答案已经揭晓。`
      : `你在 ${MAX_GUESSES} 次机会内没有猜中目标选手。`;

  if (state.targetPlayer.profileUrl) {
    elements.resultLink.href = state.targetPlayer.profileUrl;
    elements.resultLink.textContent = `查看 ${state.targetPlayer.name} 的 HLTV 页面`;
    elements.resultLink.classList.remove('hidden');
  } else {
    elements.resultLink.classList.add('hidden');
  }

  elements.retryRoundButton.classList.toggle('hidden', win);
}

function handleSurrender() {
  if (!state.targetPlayer || state.roundFinished) {
    return;
  }

  state.roundFinished = true;
  setRoundInputsDisabled(true);
  showResult(false, true);
  showAnswerModal(false, true);
  setStatus('你选择了投降', `答案是 ${state.targetPlayer.name}`);
  elements.guessInput.value = '';
  state.suggestions = [];
  state.activeSuggestionIndex = -1;
  renderSuggestions();
}

function resetRound(targetPlayer) {
  state.targetPlayer = targetPlayer;
  state.history = [];
  state.suggestions = [];
  state.activeSuggestionIndex = -1;
  state.roundFinished = false;
  elements.guessInput.value = '';
  elements.resultCard.classList.add('hidden');
  elements.retryRoundButton.classList.add('hidden');
  setRoundInputsDisabled(false);
  hideAnswerModal();
  updateAttemptText();
  renderSuggestions();
  renderHistory();
}

function findPlayerByName(name) {
  return state.players.find((player) => player.name.toLowerCase() === name.toLowerCase());
}

async function startNewRound() {
  const targetPlayer = await fetchJson(`/api/random-player?${getPoolQueryString()}`);
  resetRound(targetPlayer);
  const pool = state.pools.find((item) => item.id === state.currentPoolId);
  setStatus(`题库已加载，共 ${state.players.length} 名选手`, `${pool ? pool.name : '当前题库'}已刷新`);
}

async function loadPlayers() {
  setStatus('正在加载选手库...');
  const response = await fetchJson(`/api/players?${getPoolQueryString()}`);
  state.players = Array.isArray(response) ? response : Array.isArray(response.players) ? response.players : [];
  if (response && response.poolId) {
    state.currentPoolId = response.poolId;
  }
  const selectedPool = state.pools.find((pool) => pool.id === state.currentPoolId);
  if (selectedPool) {
    selectedPool.count = state.players.length;
  }
  updatePoolText();
  renderPoolOptions();
  await startNewRound();
}

function handleGuessSubmit() {
  if (!state.targetPlayer || state.roundFinished) {
    return;
  }

  const playerName = elements.guessInput.value.trim();
  if (!playerName) {
    return;
  }

  const guessedPlayer = findPlayerByName(playerName);
  if (!guessedPlayer) {
    setStatus(`未找到选手：${playerName}`);
    return;
  }

  const alreadyGuessed = state.history.some((entry) => entry.player.id === guessedPlayer.id);
  if (alreadyGuessed) {
    setStatus(`你已经猜过 ${guessedPlayer.name}`);
    return;
  }

  state.history.unshift({ player: guessedPlayer });
  renderHistory();
  updateAttemptText();

  const win = guessedPlayer.id === state.targetPlayer.id;
  if (win) {
    state.roundFinished = true;
    setRoundInputsDisabled(true);
    showResult(true);
    showAnswerModal(true);
    setStatus('本回合已猜中！', `共猜了 ${state.history.length} 次`);
  } else if (state.history.length >= MAX_GUESSES) {
    state.roundFinished = true;
    setRoundInputsDisabled(true);
    showResult(false);
    showAnswerModal(false);
    setStatus('本局失败', `你已用完 ${MAX_GUESSES} 次机会`);
  } else {
    setStatus(`已猜测 ${state.history.length} 次`, `还剩 ${MAX_GUESSES - state.history.length} 次机会`);
  }

  elements.guessInput.value = '';
  state.suggestions = [];
  state.activeSuggestionIndex = -1;
  renderSuggestions();
}

async function updateSuggestions(query) {
  if (!query.trim()) {
    state.suggestions = [];
    state.activeSuggestionIndex = -1;
    renderSuggestions();
    return;
  }

  state.suggestions = await fetchJson(`/api/search-players?query=${encodeURIComponent(query)}&${getPoolQueryString()}`);
  state.activeSuggestionIndex = -1;
  renderSuggestions();
}

async function applySelectedPool() {
  const nextPoolId = state.pendingPoolId || state.currentPoolId;
  const poolChanged = nextPoolId !== state.currentPoolId;
  const nextBackground = cloneBackgroundSetting(state.pendingBackground || state.currentBackground);
  const backgroundChanged = !areBackgroundSettingsEqual(nextBackground, state.currentBackground);
  const snowChanged = Boolean(state.pendingSnowEnabled) !== Boolean(state.currentSnowEnabled);

  if (backgroundChanged) {
    state.currentBackground = nextBackground;
    localStorage.setItem(STORAGE_BACKGROUND_KEY, JSON.stringify(state.currentBackground));
    applyBackground(state.currentBackground);
  }

  if (snowChanged) {
    state.currentSnowEnabled = Boolean(state.pendingSnowEnabled);
    localStorage.setItem(STORAGE_SNOW_KEY, String(state.currentSnowEnabled));
    applySnowEffect(state.currentSnowEnabled);
  }

  if (poolChanged) {
    state.currentPoolId = nextPoolId;
    localStorage.setItem(STORAGE_POOL_KEY, state.currentPoolId);
    closeSettingsModal();
    await loadPlayers();
    return;
  }

  closeSettingsModal();
  if (backgroundChanged || snowChanged) {
    setStatus('背景已更新', snowChanged ? '背景与粒子效果已生效' : '新的背景已生效');
  }
}

elements.guessInput.addEventListener('input', (event) => {
  updateSuggestions(event.target.value);
});

elements.guessInput.addEventListener('keydown', (event) => {
  if (!state.suggestions.length) {
    if (event.key === 'Enter') {
      handleGuessSubmit();
    }
    return;
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    state.activeSuggestionIndex = Math.min(state.activeSuggestionIndex + 1, state.suggestions.length - 1);
    renderSuggestions();
    return;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    state.activeSuggestionIndex = Math.max(state.activeSuggestionIndex - 1, 0);
    renderSuggestions();
    return;
  }

  if (event.key === 'Enter') {
    event.preventDefault();
    if (state.activeSuggestionIndex >= 0) {
      elements.guessInput.value = state.suggestions[state.activeSuggestionIndex].name;
    }
    handleGuessSubmit();
  }
});

elements.submitGuessButton.addEventListener('click', handleGuessSubmit);
elements.surrenderButton.addEventListener('click', handleSurrender);
elements.newRoundButton.addEventListener('click', startNewRound);
elements.settingsButton.addEventListener('click', openSettingsModal);
elements.settingsTabPool.addEventListener('click', () => setSettingsTab(SETTINGS_TAB_POOL));
elements.settingsTabBackground.addEventListener('click', () => setSettingsTab(SETTINGS_TAB_BACKGROUND));
elements.settingsCloseButton.addEventListener('click', closeSettingsModal);
elements.settingsSaveButton.addEventListener('click', () => {
  applySelectedPool().catch((error) => {
    setStatus(`应用设置失败：${error.message}`);
  });
});
elements.snowEffectToggle.addEventListener('change', (event) => {
  state.pendingSnowEnabled = event.target.checked;
});
elements.backgroundUploadButton.addEventListener('click', () => {
  elements.backgroundUploadInput.click();
});
elements.backgroundUploadInput.addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) {
    return;
  }

  try {
    const normalizedImage = await normalizeUploadedBackground(file);
    state.pendingBackground = {
      type: 'custom',
      name: normalizeWhitespace(file.name.replace(/\.[^.]+$/, '')) || '自定义背景',
      image: normalizedImage
    };
    renderBackgroundOptions();
    setStatus('背景图已载入', '点击“应用设置”后生效');
  } catch (error) {
    setStatus(`上传背景失败：${error.message}`);
  } finally {
    event.target.value = '';
  }
});
elements.answerModalCloseButton.addEventListener('click', hideAnswerModal);
elements.retryRoundButton.addEventListener('click', () => {
  startNewRound().catch((error) => {
    setStatus(`重新开始失败：${error.message}`);
  });
});
elements.answerModal.addEventListener('click', (event) => {
  if (event.target === elements.answerModal) {
    hideAnswerModal();
  }
});
elements.settingsModal.addEventListener('click', (event) => {
  if (event.target === elements.settingsModal) {
    closeSettingsModal();
  }
});
window.addEventListener('resize', () => {
  if (!snowState.enabled) {
    return;
  }
  resizeSnowCanvas();
  ensureSnowflakes();
});

loadQuestionPools()
  .then(() => {
    state.currentBackground = normalizeBackgroundSetting(loadStoredBackgroundSetting());
    state.pendingBackground = cloneBackgroundSetting(state.currentBackground);
    state.currentSnowEnabled = loadStoredSnowSetting();
    state.pendingSnowEnabled = state.currentSnowEnabled;
    applyBackground(state.currentBackground);
    applySnowEffect(state.currentSnowEnabled);
    renderBackgroundOptions();
    setSettingsTab(SETTINGS_TAB_POOL);
    return loadPlayers();
  })
  .catch((error) => {
    setStatus(`加载失败：${error.message}`);
  });

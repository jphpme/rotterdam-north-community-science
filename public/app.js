const API_BASE_URL = document.documentElement.dataset.apiBase || window.location.origin;
const TOKEN_STORAGE_KEY = 'rncs_session_token';

const METRIC_UNITS = {
  Temperature: '°C',
  Humidity: '%',
  CO2: 'ppm',
  'PM2.5': 'µg/m³',
  Noise: 'dB'
};

const elements = {
  mapContainer: document.getElementById('map'),
  metricSelect: document.getElementById('metric-select'),
  chart: document.getElementById('history-chart'),
  measurementTable: document.getElementById('measurement-table'),
  detailsTitle: document.getElementById('details-title'),
  detailsAddress: document.getElementById('details-address'),
  loginForm: document.getElementById('login-form'),
  username: document.getElementById('username'),
  password: document.getElementById('password'),
  logoutButton: document.getElementById('logout-btn'),
  accountInfo: document.getElementById('account-info'),
  accountName: document.getElementById('account-name'),
  accountRole: document.getElementById('account-role'),
  authCard: document.getElementById('auth-card'),
  ownerControls: document.getElementById('owner-controls'),
  ownerMeasurements: document.getElementById('owner-measurements'),
  authMessage: document.getElementById('auth-message'),
  statHouses: document.getElementById('stat-houses'),
  statMeasurements: document.getElementById('stat-measurements'),
  statTopMetric: document.getElementById('stat-top-metric'),
  statLatestDate: document.getElementById('stat-latest-date'),
  trendList: document.getElementById('trend-list')
};

const state = {
  publicMeasurements: [],
  ownerMeasurements: [],
  token: localStorage.getItem(TOKEN_STORAGE_KEY) || null,
  user: null,
  map: null,
  markerLayer: null,
  hasFitBounds: false,
  currentHouseKey: null,
  currentMetric: null
};

initialize();

function initialize() {
  setupMap();
  bindEvents();
  adjustCanvasResolution();
  resetDetailsPanel();
  loadPublicMeasurements();
  restoreSession();
}

function bindEvents() {
  elements.loginForm.addEventListener('submit', handleLoginSubmit);
  elements.logoutButton.addEventListener('click', handleLogout);
  elements.metricSelect.addEventListener('change', () => {
    state.currentMetric = elements.metricSelect.value;
    renderCurrentHouseDetails();
  });
  window.addEventListener('resize', () => {
    adjustCanvasResolution();
    renderCurrentHouseDetails();
  });
}

function adjustCanvasResolution() {
  const canvas = elements.chart;
  const desiredHeight = 260;
  const width = canvas.clientWidth || 600;
  canvas.width = width;
  canvas.height = desiredHeight;
}

function setupMap() {
  const map = L.map(elements.mapContainer, { zoomControl: true });
  map.setView([51.931, 4.478], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors'
  }).addTo(map);
  state.markerLayer = L.layerGroup().addTo(map);
  state.map = map;
}

async function loadPublicMeasurements() {
  try {
    const rows = await fetchMeasurementsCsv('public');
    state.publicMeasurements = rows;
    updateDashboard(rows);
    refreshMap();
  } catch (error) {
    console.error('Failed to load public measurements', error);
  }
}

async function loadOwnerMeasurements() {
  if (!state.token || !state.user || state.user.role !== 'owner') {
    return;
  }
  try {
    const rows = await fetchMeasurementsCsv('owner');
    state.ownerMeasurements = rows;
    renderOwnerMeasurements(rows);
    refreshMap();
  } catch (error) {
    console.error('Failed to load owner measurements', error);
  }
}

async function restoreSession() {
  if (!state.token) {
    updateAccountUI(null);
    return;
  }
  try {
    const response = await fetch(`${API_BASE_URL}/session`, {
      headers: {
        Authorization: `Bearer ${state.token}`
      }
    });
    if (!response.ok) {
      throw new Error('Session expired');
    }
    const data = await response.json();
    state.user = {
      role: data.role,
      displayName: data.displayName,
      userId: data.userId
    };
    updateAccountUI(state.user);
    displayAuthMessage('Session restored', 'success');
    if (state.user.role === 'owner') {
      await loadOwnerMeasurements();
    }
  } catch (error) {
    console.warn('Could not restore session', error);
    setToken(null);
    updateAccountUI(null);
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  const username = elements.username.value.trim();
  const password = elements.password.value.trim();
  if (!username || !password) {
    displayAuthMessage('Enter username and password.');
    return;
  }
  const submitButton = elements.loginForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  displayAuthMessage('Logging in...', 'success');

  try {
    const response = await fetch(`${API_BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({ message: 'Login failed' }));
      throw new Error(errorBody.message || 'Login failed');
    }

    const data = await response.json();
    setToken(data.token);
    state.user = {
      role: data.role,
      displayName: data.displayName,
      userId: data.userId
    };
    elements.loginForm.reset();
    updateAccountUI(state.user);
    displayAuthMessage('Logged in successfully', 'success');

    if (state.user.role === 'owner') {
      await loadOwnerMeasurements();
    }
  } catch (error) {
    console.error('Login error', error);
    displayAuthMessage(error.message || 'Unable to log in');
    setToken(null);
    state.user = null;
    updateAccountUI(null);
  } finally {
    submitButton.disabled = false;
  }
}

function handleLogout() {
  setToken(null);
  state.user = null;
  state.ownerMeasurements = [];
  renderOwnerMeasurements([]);
  updateAccountUI(null);
  displayAuthMessage('Logged out', 'success');
  refreshMap();
}

function updateAccountUI(user) {
  const isAuthenticated = Boolean(user);
  elements.accountInfo.classList.toggle('hidden', !isAuthenticated);
  elements.loginForm.classList.toggle('hidden', isAuthenticated);
  elements.ownerControls.classList.toggle('hidden', !(isAuthenticated && user.role === 'owner'));

  if (isAuthenticated) {
    elements.accountName.textContent = user.displayName;
    elements.accountRole.textContent = user.role === 'owner' ? 'Owner' : 'Public viewer';
  } else {
    elements.accountName.textContent = '';
    elements.accountRole.textContent = '';
  }
}

function setToken(token) {
  state.token = token;
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function fetchMeasurementsCsv(scope) {
  const url = new URL(`${API_BASE_URL}/measurements`);
  url.searchParams.set('scope', scope);
  const headers = {};
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(url.toString(), { headers });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${scope} measurements`);
  }
  const csv = await response.text();
  return parseCsv(csv);
}

function parseCsv(csv) {
  return new Promise((resolve, reject) => {
    Papa.parse(csv, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: {
        latitude: true,
        longitude: true,
        value: true
      },
      complete: (results) => {
        const items = results.data
          .filter((row) => row && row.id)
          .map((row) => normalizeMeasurement(row));
        resolve(items);
      },
      error: (error) => reject(error)
    });
  });
}

function normalizeMeasurement(row) {
  const timestamp = row.date ? new Date(`${row.date}T00:00:00Z`) : new Date();
  return {
    id: row.id,
    address: row.address,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    date: row.date,
    timestamp,
    measurement_type: row.measurement_type,
    value: Number(row.value),
    user_id: row.user_id,
    visibility: row.visibility
  };
}

function getVisibleMeasurements() {
  if (!state.user || state.user.role !== 'owner') {
    return state.publicMeasurements.slice();
  }
  const map = new Map(state.publicMeasurements.map((item) => [item.id, item]));
  state.ownerMeasurements.forEach((item) => {
    map.set(item.id, item);
  });
  return Array.from(map.values());
}

function refreshMap() {
  if (!state.map || !state.markerLayer) return;
  const measurements = getVisibleMeasurements();
  const grouped = groupMeasurementsByAddress(measurements);

  state.markerLayer.clearLayers();

  const bounds = [];
  grouped.forEach((group, key) => {
    const isOwnersHouse = state.user && state.user.role === 'owner' && group.entries.some((entry) => entry.user_id === state.user.userId);
    const marker = L.circleMarker([group.latitude, group.longitude], {
      radius: isOwnersHouse ? 10 : 8,
      weight: 2,
      color: isOwnersHouse ? '#ff6b6b' : '#2552ff',
      fillColor: isOwnersHouse ? '#ffa781' : '#4d6bff',
      fillOpacity: 0.9
    });
    marker.bindPopup(`<strong>${group.address}</strong><br>${group.entries.length} measurements`);
    marker.on('click', () => {
      showHouseDetails(key, group);
      state.map.panTo([group.latitude, group.longitude]);
    });
    marker.addTo(state.markerLayer);
    bounds.push([group.latitude, group.longitude]);
  });

  if (bounds.length && !state.hasFitBounds) {
    state.map.fitBounds(bounds, { padding: [40, 40] });
    state.hasFitBounds = true;
  }

  if (state.currentHouseKey && !grouped.has(state.currentHouseKey)) {
    resetDetailsPanel();
    return;
  }

  renderCurrentHouseDetails();
}

function groupMeasurementsByAddress(measurements) {
  const groups = new Map();
  measurements.forEach((measurement) => {
    if (!measurement.address) return;
    const key = measurement.address;
    if (!groups.has(key)) {
      groups.set(key, {
        address: measurement.address,
        latitude: measurement.latitude,
        longitude: measurement.longitude,
        entries: []
      });
    }
    groups.get(key).entries.push(measurement);
  });
  return groups;
}

function showHouseDetails(key, group) {
  state.currentHouseKey = key;
  const metrics = Array.from(new Set(group.entries.map((entry) => entry.measurement_type))).sort();
  if (!metrics.length) {
    state.currentMetric = null;
    elements.metricSelect.innerHTML = '';
    elements.metricSelect.disabled = true;
  } else {
    elements.metricSelect.disabled = false;
    if (!state.currentMetric || !metrics.includes(state.currentMetric)) {
      state.currentMetric = metrics[0];
    }
    elements.metricSelect.innerHTML = metrics
      .map((metric) => `<option value="${metric}">${metric}</option>`)
      .join('');
    elements.metricSelect.value = state.currentMetric;
  }

  elements.detailsTitle.textContent = group.address;
  const latest = group.entries.slice().sort((a, b) => b.timestamp - a.timestamp)[0];
  elements.detailsAddress.textContent = latest
    ? `Latest update on ${formatDate(latest.timestamp)}`
    : '';

  renderCurrentHouseDetails(group);
}

function renderCurrentHouseDetails(groupOverride) {
  const groups = groupMeasurementsByAddress(getVisibleMeasurements());
  const group = groupOverride || (state.currentHouseKey ? groups.get(state.currentHouseKey) : null);

  if (!group) {
    resetDetailsPanel();
    return;
  }

  const metric = state.currentMetric;
  const entriesForMetric = metric
    ? group.entries.filter((entry) => entry.measurement_type === metric)
    : [];
  entriesForMetric.sort((a, b) => a.timestamp - b.timestamp);

  drawHistoryChart(entriesForMetric, metric);
  renderMeasurementTable(group.entries);
}

function drawHistoryChart(entries, metric) {
  const canvas = elements.chart;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (!entries.length || !metric) {
    ctx.fillStyle = '#5b6c7f';
    ctx.font = '16px "Inter", sans-serif';
    ctx.fillText('Select a metric to view its history.', 24, canvas.height / 2);
    return;
  }

  const padding = { top: 30, right: 30, bottom: 45, left: 60 };
  const width = canvas.width - padding.left - padding.right;
  const height = canvas.height - padding.top - padding.bottom;

  const values = entries.map((entry) => entry.value);
  const timestamps = entries.map((entry) => entry.timestamp.getTime());
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const valueRange = maxValue - minValue || 1;
  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const timeRange = maxTime - minTime || 1;

  ctx.strokeStyle = 'rgba(32, 52, 102, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding.left, padding.top);
  ctx.lineTo(padding.left, padding.top + height);
  ctx.lineTo(padding.left + width, padding.top + height);
  ctx.stroke();

  ctx.font = '12px "Inter", sans-serif';
  ctx.fillStyle = '#5b6c7f';
  ctx.textAlign = 'right';
  ctx.fillText(formatValue(minValue, metric), padding.left - 10, padding.top + height + 4);
  ctx.fillText(formatValue(maxValue, metric), padding.left - 10, padding.top + 10);

  ctx.textAlign = 'center';
  const dateLabelY = padding.top + height + 28;
  entries.forEach((entry) => {
    const x = padding.left + ((entry.timestamp.getTime() - minTime) / timeRange) * width;
    ctx.fillText(formatShortDate(entry.timestamp), x, dateLabelY);
  });

  ctx.strokeStyle = '#2552ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  entries.forEach((entry, index) => {
    const x = padding.left + ((entry.timestamp.getTime() - minTime) / timeRange) * width;
    const y = padding.top + height - ((entry.value - minValue) / valueRange) * height;
    if (index === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();

  ctx.fillStyle = '#2552ff';
  entries.forEach((entry) => {
    const x = padding.left + ((entry.timestamp.getTime() - minTime) / timeRange) * width;
    const y = padding.top + height - ((entry.value - minValue) / valueRange) * height;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  });
}

function renderMeasurementTable(entries) {
  const container = elements.measurementTable;
  if (!entries.length) {
    container.innerHTML = '<p>No measurements recorded yet.</p>';
    return;
  }
  const sorted = entries.slice().sort((a, b) => b.timestamp - a.timestamp);
  const rows = sorted
    .map(
      (entry) => `
        <tr>
          <td>${formatDate(entry.timestamp)}</td>
          <td>${entry.measurement_type}</td>
          <td>${formatValue(entry.value, entry.measurement_type)}</td>
          <td>${entry.visibility}</td>
        </tr>
      `
    )
    .join('');
  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Metric</th>
          <th>Value</th>
          <th>Visibility</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function resetDetailsPanel() {
  state.currentHouseKey = null;
  state.currentMetric = null;
  elements.metricSelect.innerHTML = '';
  elements.metricSelect.disabled = true;
  elements.detailsTitle.textContent = 'Select a house to explore its data';
  elements.detailsAddress.textContent = '';
  drawHistoryChart([], null);
  elements.measurementTable.innerHTML = '<p>Select a house to inspect measurements.</p>';
}

function updateDashboard(dataset) {
  if (!dataset || !dataset.length) {
    elements.statHouses.textContent = '0';
    elements.statMeasurements.textContent = '0';
    elements.statTopMetric.textContent = '—';
    elements.statLatestDate.textContent = '—';
    elements.trendList.innerHTML = '<li>No public data yet</li>';
    return;
  }

  const uniqueHouses = new Set(dataset.map((entry) => entry.address));
  elements.statHouses.textContent = uniqueHouses.size.toString();
  elements.statMeasurements.textContent = dataset.length.toString();

  const metricCounts = dataset.reduce((acc, entry) => {
    acc[entry.measurement_type] = (acc[entry.measurement_type] || 0) + 1;
    return acc;
  }, {});
  const topMetric = Object.entries(metricCounts).sort((a, b) => b[1] - a[1])[0];
  elements.statTopMetric.textContent = topMetric ? `${topMetric[0]} (${topMetric[1]})` : '—';

  const latest = dataset.slice().sort((a, b) => b.timestamp - a.timestamp)[0];
  elements.statLatestDate.textContent = latest ? formatDate(latest.timestamp) : '—';

  renderTrends(dataset);
}

function renderTrends(dataset) {
  const grouped = dataset.reduce((acc, entry) => {
    if (!acc.has(entry.measurement_type)) {
      acc.set(entry.measurement_type, []);
    }
    acc.get(entry.measurement_type).push(entry);
    return acc;
  }, new Map());

  const listItems = [];
  grouped.forEach((entries, metric) => {
    const sorted = entries.slice().sort((a, b) => a.timestamp - b.timestamp);
    if (sorted.length < 2) return;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const change = last.value - first.value;
    const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'steady';
    const formattedChange = `${change > 0 ? '+' : ''}${change.toFixed(1)} ${METRIC_UNITS[metric] || ''}`.trim();
    listItems.push({ metric, direction, formattedChange });
  });

  if (!listItems.length) {
    elements.trendList.innerHTML = '<li>More data needed for trend analysis</li>';
    return;
  }

  elements.trendList.innerHTML = listItems
    .map(
      (item) => `
        <li>
          <span>${item.metric}</span>
          <span class="trend-value ${item.direction}">${item.formattedChange}</span>
        </li>
      `
    )
    .join('');
}

function renderOwnerMeasurements(measurements) {
  const container = elements.ownerMeasurements;
  if (!state.user || state.user.role !== 'owner') {
    container.innerHTML = '';
    return;
  }
  if (!measurements.length) {
    container.innerHTML = '<p>No measurements loaded for your property yet.</p>';
    return;
  }

  const sorted = measurements.slice().sort((a, b) => b.timestamp - a.timestamp);
  container.innerHTML = '';

  sorted.forEach((measurement) => {
    const card = document.createElement('article');
    card.className = 'owner-measurement';

    const title = document.createElement('div');
    title.innerHTML = `<strong>${measurement.measurement_type}</strong> · ${formatValue(measurement.value, measurement.measurement_type)}`;

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.innerHTML = `<span>${measurement.address}</span><span>${formatDate(measurement.timestamp)}</span>`;

    const toggle = document.createElement('div');
    toggle.className = 'visibility-toggle';
    const label = document.createElement('span');
    label.textContent = 'Visibility';
    const select = document.createElement('select');
    ['public', 'private'].forEach((optionValue) => {
      const option = document.createElement('option');
      option.value = optionValue;
      option.textContent = optionValue.charAt(0).toUpperCase() + optionValue.slice(1);
      select.appendChild(option);
    });
    select.value = measurement.visibility;
    select.addEventListener('change', async (event) => {
      const newValue = event.target.value;
      const previousValue = measurement.visibility;
      select.disabled = true;
      try {
        await updateMeasurementVisibility(measurement.id, newValue);
        measurement.visibility = newValue;
        await Promise.all([loadOwnerMeasurements(), loadPublicMeasurements()]);
        displayAuthMessage('Visibility updated', 'success');
      } catch (error) {
        console.error('Failed to update visibility', error);
        select.value = previousValue;
        displayAuthMessage('Unable to update visibility');
      } finally {
        select.disabled = false;
      }
    });

    toggle.append(label, select);
    card.append(title, meta, toggle);
    container.appendChild(card);
  });
}

async function updateMeasurementVisibility(id, visibility) {
  if (!state.token) {
    throw new Error('Not authenticated');
  }
  const response = await fetch(`${API_BASE_URL}/visibility`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.token}`
    },
    body: JSON.stringify({ measurementId: id, visibility })
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: 'Failed to update visibility' }));
    throw new Error(body.message || 'Failed to update visibility');
  }
  return response.json();
}

function displayAuthMessage(message, variant = 'error') {
  if (!elements.authMessage) return;
  elements.authMessage.textContent = message || '';
  elements.authMessage.classList.toggle('success', variant === 'success');
}

function formatValue(value, metric) {
  const unit = METRIC_UNITS[metric] || '';
  const formatted = typeof value === 'number' && !Number.isNaN(value)
    ? (Math.abs(value) >= 100 || Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1))
    : value;
  return unit ? `${formatted} ${unit}` : formatted;
}

function formatDate(date) {
  return date.toLocaleDateString('nl-NL', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatShortDate(date) {
  return date.toLocaleDateString('nl-NL', {
    month: 'short',
    day: 'numeric'
  });
}

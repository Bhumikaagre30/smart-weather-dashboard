/**
 * Nagpur Weather Dashboard — Main Dashboard JS
 * ==============================================
 * Handles: data polling, Leaflet map, KPI cards, station table, alerts feed.
 */

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let map = null;
let markers = {};        // station_id -> L.circleMarker
let stationsCache = [];  // latest station data
let alertsCache = [];
let cityStatsCache = {};

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------
const STATUS_COLORS = {
    normal:   '#10B981',
    warning:  '#F59E0B',
    critical: '#EF4444',
};

function statusColor(status) {
    return STATUS_COLORS[status] || STATUS_COLORS.normal;
}

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------
function updateClock() {
    const el = document.getElementById('live-clock');
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleTimeString('en-IN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
    }) + ' IST';
}

// ---------------------------------------------------------------------------
// Leaflet Map
// ---------------------------------------------------------------------------
let mapTileLayer = null;

function initMap() {
    map = L.map('map', {
        center: [21.1458, 79.0882],
        zoom: 12,
        zoomControl: true,
        attributionControl: true,
    });

    const currentTheme = document.documentElement.getAttribute('data-bs-theme') || 'light';
    const tileUrl = currentTheme === 'dark' 
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png' 
        : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    mapTileLayer = L.tileLayer(tileUrl, {
        attribution: '&copy; <a href="https://carto.com/">CARTO</a> &copy; <a href="https://osm.org/copyright">OSM</a>',
        subdomains: 'abcd',
        maxZoom: 19,
    }).addTo(map);
}

function updateMapMarkers(stations) {
    stations.forEach(s => {
        const color = statusColor(s.status);
        const popupHTML = `
            <div class="popup-title">
                <span style="color:${color}">●</span> ${s.name}
            </div>
            <div class="popup-row"><span class="popup-label">Area</span><span class="popup-value">${s.area}</span></div>
            <div class="popup-row"><span class="popup-label">Temp</span><span class="popup-value">${s.temperature}°C</span></div>
            <div class="popup-row"><span class="popup-label">Humidity</span><span class="popup-value">${s.humidity}%</span></div>
            <div class="popup-row"><span class="popup-label">Pressure</span><span class="popup-value">${s.pressure} hPa</span></div>
            <div class="popup-row"><span class="popup-label">Rainfall</span><span class="popup-value">${s.rainfall} mm</span></div>
            <div class="popup-row"><span class="popup-label">Wind</span><span class="popup-value">${s.wind_speed} km/h ${s.wind_direction}</span></div>
            <div class="popup-row"><span class="popup-label">Status</span><span class="popup-value" style="color:${color}">${s.status.toUpperCase()}</span></div>
            <div style="margin-top:.6rem;text-align:center">
                <a href="/station/${s.id}" style="color:#3B82F6;font-size:.8rem;font-weight:600;">View Details →</a>
            </div>`;

        if (markers[s.id]) {
            markers[s.id].setStyle({ color, fillColor: color });
            markers[s.id].setPopupContent(popupHTML);
        } else {
            const m = L.circleMarker([s.lat, s.lng], {
                radius: 10,
                color: color,
                fillColor: color,
                fillOpacity: 0.7,
                weight: 2,
            }).addTo(map);
            m.bindPopup(popupHTML, { maxWidth: 260 });
            m.bindTooltip(s.name, {
                permanent: false,
                direction: 'top',
                className: 'leaflet-tooltip-dark',
            });
            markers[s.id] = m;
        }
    });
}

// ---------------------------------------------------------------------------
// KPI Cards
// ---------------------------------------------------------------------------
function updateKPIs(stats) {
    animateValue('kpi-temp',      stats.avg_temperature,         '°C');
    animateValue('kpi-humidity',   stats.avg_humidity,            '%');
    animateValue('kpi-pressure',   stats.avg_pressure,            ' hPa');
    animateValue('kpi-rainfall',   stats.total_rainfall,          ' mm');
    animateValue('kpi-wind',       stats.avg_wind_speed,          ' km/h');

    const dirEl = document.getElementById('kpi-direction');
    if (dirEl) dirEl.textContent = stats.dominant_wind_direction || '--';

    // Status bar counts
    setTextIfExists('stat-total',    stats.total_stations);
    setTextIfExists('stat-normal',   stats.normal_count);
    setTextIfExists('stat-warning',  stats.warning_count);
    setTextIfExists('stat-critical', stats.critical_count);
}

function animateValue(id, value, suffix) {
    const el = document.getElementById(id);
    if (!el) return;
    const current = parseFloat(el.textContent) || 0;
    const target = parseFloat(value) || 0;
    const diff = target - current;
    const steps = 15;
    let step = 0;
    const timer = setInterval(() => {
        step++;
        const v = current + diff * (step / steps);
        el.innerHTML = v.toFixed(1) + `<span class="kpi-unit">${suffix}</span>`;
        if (step >= steps) {
            clearInterval(timer);
            el.innerHTML = target.toFixed(1) + `<span class="kpi-unit">${suffix}</span>`;
            el.classList.add('value-updated');
            setTimeout(() => el.classList.remove('value-updated'), 300);
        }
    }, 20);
}

function setTextIfExists(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val ?? '--';
}

// ---------------------------------------------------------------------------
// Station Table
// ---------------------------------------------------------------------------
function renderStationTable(stations) {
    const tbody = document.getElementById('station-tbody');
    if (!tbody) return;

    tbody.innerHTML = stations.map(s => `
        <tr onclick="window.location='/station/${s.id}'" title="View ${s.name} details">
            <td><strong>${s.id}</strong></td>
            <td>
                <div style="font-weight:600">${s.name}</div>
                <div style="font-size:.7rem;color:var(--text-muted)">${s.area}</div>
            </td>
            <td>${s.temperature}°C</td>
            <td>${s.humidity}%</td>
            <td>${s.pressure}</td>
            <td>${s.rainfall}</td>
            <td>${s.wind_speed}</td>
            <td>${s.wind_direction}</td>
            <td>
                <span class="status-badge ${s.status}">
                    <span class="status-dot ${s.status}"></span>
                    ${s.status}
                </span>
            </td>
        </tr>
    `).join('');
}

// ---------------------------------------------------------------------------
// Alerts Feed
// ---------------------------------------------------------------------------
function renderAlerts(alertsList) {
    const container = document.getElementById('alerts-feed');
    if (!container) return;

    if (!alertsList || alertsList.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-shield-check"></i>
                <div>No alerts at this time</div>
            </div>`;
        return;
    }

    container.innerHTML = alertsList.slice(0, 30).map(a => {
        const isActive = a.status === 'active';
        const iconClass = isActive ? a.severity : 'resolved';
        const icon = isActive
            ? (a.severity === 'critical' ? 'bi-exclamation-triangle-fill' : 'bi-exclamation-circle-fill')
            : 'bi-check-circle-fill';
        const ts = new Date(a.timestamp);
        const timeStr = ts.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

        return `
        <div class="alert-item ${isActive ? 'active-alert' : 'resolved-alert'}">
            <div class="alert-icon ${iconClass}"><i class="bi ${icon}"></i></div>
            <div class="alert-content">
                <div class="alert-title">${a.message}</div>
                <div class="alert-meta">
                    ${a.station_name} · ${a.value} · ${timeStr}
                    ${!isActive ? ' · <span style="color:var(--accent-success)">Resolved</span>' : ''}
                </div>
            </div>
        </div>`;
    }).join('');
}

// ---------------------------------------------------------------------------
// Alert Counters
// ---------------------------------------------------------------------------
function updateAlertCounters(alertsList) {
    const active = alertsList.filter(a => a.status === 'active').length;
    const resolved = alertsList.filter(a => a.status === 'resolved').length;
    setTextIfExists('alert-active-count', active);
    setTextIfExists('alert-resolved-count', resolved);
}

// ---------------------------------------------------------------------------
// Data Fetching
// ---------------------------------------------------------------------------
async function fetchStations() {
    try {
        const res = await fetch('/api/stations');
        stationsCache = await res.json();
        updateMapMarkers(stationsCache);
        renderStationTable(stationsCache);
    } catch (e) {
        console.error('Failed to fetch stations:', e);
    }
}

async function fetchCityStats() {
    try {
        const res = await fetch('/api/city-stats');
        cityStatsCache = await res.json();
        updateKPIs(cityStatsCache);
    } catch (e) {
        console.error('Failed to fetch city stats:', e);
    }
}

async function fetchAlerts() {
    try {
        const res = await fetch('/api/alerts');
        alertsCache = await res.json();
        renderAlerts(alertsCache);
        updateAlertCounters(alertsCache);
    } catch (e) {
        console.error('Failed to fetch alerts:', e);
    }
}

// ---------------------------------------------------------------------------
// Theme Toggle
// ---------------------------------------------------------------------------
function initThemeToggle() {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return;
    
    const icon = document.getElementById('theme-icon');
    
    function applyTheme(theme) {
        document.documentElement.setAttribute('data-bs-theme', theme);
        if (icon) {
            icon.className = theme === 'dark' ? 'bi bi-moon-stars-fill' : 'bi bi-sun-fill';
        }
    }

    // Init theme
    let currentTheme = localStorage.getItem('dashboard-theme') || 'light';
    applyTheme(currentTheme);

    // Toggle event
    btn.addEventListener('click', () => {
        currentTheme = document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(currentTheme);
        localStorage.setItem('dashboard-theme', currentTheme);
        
        if (typeof mapTileLayer !== 'undefined' && mapTileLayer) {
            const url = currentTheme === 'dark' 
                ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png' 
                : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
            mapTileLayer.setUrl(url);
        }
    });
}

// ---------------------------------------------------------------------------
// Initialise
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initMap();
    updateClock();
    setInterval(updateClock, 1000);

    // Initial fetch
    fetchStations();
    fetchCityStats();
    fetchAlerts();

    // Polling
    setInterval(fetchStations,  5000);
    setInterval(fetchCityStats, 5000);
    setInterval(fetchAlerts,   10000);
});

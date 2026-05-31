/**
 * Nagpur Weather Dashboard — Station Detail JS
 * ===============================================
 * Handles: single-station polling, 5 ApexCharts, time-range filter,
 *          station comparison overlay, and alert history.
 */

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentRange = '24h';
let charts = {};             // key -> ApexCharts instance
let comparisonChart = null;
let stationData = null;

// Chart colour palette
const CHART_COLORS = {
    temperature: '#EF4444',
    humidity:    '#06B6D4',
    pressure:    '#8B5CF6',
    rainfall:    '#3B82F6',
    wind_speed:  '#10B981',
};

const COMPARE_PALETTE = [
    '#F59E0B', '#EC4899', '#8B5CF6', '#14B8A6', '#F97316',
    '#6366F1', '#84CC16', '#E11D48', '#0EA5E9', '#A855F7',
];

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
// Common ApexCharts Theme
// ---------------------------------------------------------------------------
function baseChartOptions(type, color, yLabel) {
    const currentTheme = document.documentElement.getAttribute('data-bs-theme') || 'light';
    return {
        chart: {
            type: type,
            height: 240,
            background: 'transparent',
            toolbar: { show: true, tools: { download: true, selection: false, zoom: true, zoomin: true, zoomout: true, pan: false, reset: true } },
            animations: { enabled: true, easing: 'easeinout', speed: 500 },
            fontFamily: 'Inter, sans-serif',
        },
        theme: { mode: currentTheme },
        colors: [color],
        stroke: { curve: 'smooth', width: type === 'bar' ? 0 : 2.5 },
        fill: {
            type: type === 'area' ? 'gradient' : (type === 'bar' ? 'solid' : 'solid'),
            gradient: { shadeIntensity: 1, opacityFrom: 0.45, opacityTo: 0.05, stops: [0, 90, 100] },
            opacity: type === 'bar' ? 0.85 : 1,
        },
        grid: {
            borderColor: '#1E293B',
            strokeDashArray: 3,
            xaxis: { lines: { show: false } },
        },
        xaxis: {
            type: 'datetime',
            labels: { style: { colors: '#64748B', fontSize: '10px' }, datetimeUTC: false },
            axisBorder: { show: false },
            axisTicks: { show: false },
        },
        yaxis: {
            title: { text: yLabel, style: { color: '#94A3B8', fontSize: '11px' } },
            labels: { style: { colors: '#94A3B8', fontSize: '10px' } },
        },
        tooltip: {
            theme: 'dark',
            x: { format: 'dd MMM HH:mm:ss' },
            style: { fontSize: '12px' },
        },
        dataLabels: { enabled: false },
        series: [{ name: yLabel, data: [] }],
        noData: {
            text: 'Loading data…',
            style: { color: '#64748B', fontSize: '14px' },
        },
    };
}

// ---------------------------------------------------------------------------
// Chart Initialisation
// ---------------------------------------------------------------------------
function initCharts() {
    charts.temperature = new ApexCharts(
        document.getElementById('chart-temperature'),
        baseChartOptions('line', CHART_COLORS.temperature, 'Temperature (°C)')
    );
    charts.humidity = new ApexCharts(
        document.getElementById('chart-humidity'),
        baseChartOptions('area', CHART_COLORS.humidity, 'Humidity (%)')
    );
    charts.pressure = new ApexCharts(
        document.getElementById('chart-pressure'),
        baseChartOptions('line', CHART_COLORS.pressure, 'Pressure (hPa)')
    );
    charts.rainfall = new ApexCharts(
        document.getElementById('chart-rainfall'),
        baseChartOptions('bar', CHART_COLORS.rainfall, 'Rainfall (mm)')
    );
    charts.wind = new ApexCharts(
        document.getElementById('chart-wind'),
        { ...baseChartOptions('area', CHART_COLORS.wind_speed, 'Wind Speed (km/h)'), chart: { ...baseChartOptions('area', CHART_COLORS.wind_speed, 'Wind Speed (km/h)').chart, height: 220 } }
    );

    Object.values(charts).forEach(c => c.render());
}

// ---------------------------------------------------------------------------
// Update Charts with History Data
// ---------------------------------------------------------------------------
function updateCharts(historyData) {
    if (!historyData || historyData.length === 0) return;

    const tempData = historyData.map(h => [new Date(h.timestamp).getTime(), h.temperature]);
    const humData  = historyData.map(h => [new Date(h.timestamp).getTime(), h.humidity]);
    const presData = historyData.map(h => [new Date(h.timestamp).getTime(), h.pressure]);
    const rainData = historyData.map(h => [new Date(h.timestamp).getTime(), h.rainfall]);
    const windData = historyData.map(h => [new Date(h.timestamp).getTime(), h.wind_speed]);

    charts.temperature.updateSeries([{ name: 'Temperature (°C)', data: tempData }]);
    charts.humidity.updateSeries([{ name: 'Humidity (%)', data: humData }]);
    charts.pressure.updateSeries([{ name: 'Pressure (hPa)', data: presData }]);
    charts.rainfall.updateSeries([{ name: 'Rainfall (mm)', data: rainData }]);
    charts.wind.updateSeries([{ name: 'Wind Speed (km/h)', data: windData }]);
}

// ---------------------------------------------------------------------------
// Live Parameters
// ---------------------------------------------------------------------------
function updateParams(data) {
    if (!data) return;
    stationData = data;

    const params = ['temperature', 'humidity', 'pressure', 'rainfall', 'wind_speed', 'wind_direction', 'heat_index', 'dew_point'];
    params.forEach(p => {
        const el = document.getElementById(`param-${p}`);
        if (el) {
            const val = data[p];
            el.textContent = (typeof val === 'number') ? val.toFixed(1) : (val || '--');
            el.classList.add('value-updated');
            setTimeout(() => el.classList.remove('value-updated'), 300);
        }
    });

    // Status badge
    const badge = document.getElementById('station-status-badge');
    if (badge && data.status) {
        badge.className = `status-badge ${data.status}`;
        badge.innerHTML = `<span class="status-dot ${data.status}"></span> ${data.status.toUpperCase()}`;
    }

    // Last update
    const updateEl = document.getElementById('station-last-update');
    if (updateEl && data.timestamp) {
        const ts = new Date(data.timestamp);
        updateEl.textContent = ts.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
}

// ---------------------------------------------------------------------------
// Time Range
// ---------------------------------------------------------------------------
function changeRange(range, btn) {
    currentRange = range;
    document.querySelectorAll('.time-range-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    fetchHistory();
    loadComparison();
}

// Make it globally accessible for onclick
window.changeRange = changeRange;

// ---------------------------------------------------------------------------
// Alert History (filtered to this station)
// ---------------------------------------------------------------------------
function renderStationAlerts(alertsList) {
    const container = document.getElementById('alerts-feed');
    if (!container) return;

    const stationAlerts = alertsList.filter(a => a.station_id === STATION_ID);
    const active = stationAlerts.filter(a => a.status === 'active').length;
    const resolved = stationAlerts.filter(a => a.status === 'resolved').length;

    const activeEl = document.getElementById('alert-active-count');
    const resolvedEl = document.getElementById('alert-resolved-count');
    if (activeEl) activeEl.textContent = active;
    if (resolvedEl) resolvedEl.textContent = resolved;

    if (stationAlerts.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-shield-check"></i>
                <div>No alerts for this station</div>
            </div>`;
        return;
    }

    container.innerHTML = stationAlerts.slice(0, 20).map(a => {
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
                    Value: ${a.value} · Threshold: ${a.threshold} · ${timeStr}
                    ${!isActive ? ' · <span style="color:var(--accent-success)">Resolved</span>' : ''}
                </div>
            </div>
        </div>`;
    }).join('');
}

// ---------------------------------------------------------------------------
// Station Comparison
// ---------------------------------------------------------------------------
async function loadComparison() {
    const paramSelect = document.getElementById('compare-param');
    const stationsSelect = document.getElementById('compare-stations');
    if (!paramSelect || !stationsSelect) return;

    const param = paramSelect.value;
    const selectedIds = Array.from(stationsSelect.selectedOptions).map(o => o.value);

    if (selectedIds.length === 0) {
        if (comparisonChart) {
            comparisonChart.updateSeries([]);
        }
        document.getElementById('compare-legend').innerHTML = '<span style="font-size:.8rem;color:var(--text-muted)">Select stations above to compare</span>';
        return;
    }

    // Always include current station
    const allIds = [STATION_ID, ...selectedIds.map(Number)];
    const uniqueIds = [...new Set(allIds)];

    try {
        const res = await fetch(`/api/compare?ids=${uniqueIds.join(',')}&param=${param}&range=${currentRange}`);
        const data = await res.json();

        const series = [];
        const legendHTML = [];
        let colorIdx = 0;

        for (const [sid, info] of Object.entries(data)) {
            const color = parseInt(sid) === STATION_ID ? CHART_COLORS[param] || '#3B82F6' : COMPARE_PALETTE[colorIdx++ % COMPARE_PALETTE.length];
            const seriesData = info.data.map(d => [new Date(d.timestamp).getTime(), d.value]);
            series.push({ name: info.name, data: seriesData });
            legendHTML.push(`<div class="compare-legend-item"><span class="compare-legend-dot" style="background:${color}"></span>${info.name}</div>`);
        }

        document.getElementById('compare-legend').innerHTML = legendHTML.join('');

        const paramLabels = {
            temperature: 'Temperature (°C)',
            humidity: 'Humidity (%)',
            pressure: 'Pressure (hPa)',
            rainfall: 'Rainfall (mm)',
            wind_speed: 'Wind Speed (km/h)',
        };

        if (!comparisonChart) {
            const opts = baseChartOptions('line', '#3B82F6', paramLabels[param] || param);
            opts.colors = [CHART_COLORS[param] || '#3B82F6', ...COMPARE_PALETTE];
            opts.series = series;
            opts.chart.height = 300;
            opts.stroke = { curve: 'smooth', width: 2 };
            comparisonChart = new ApexCharts(document.getElementById('chart-comparison'), opts);
            comparisonChart.render();
        } else {
            comparisonChart.updateOptions({
                colors: [CHART_COLORS[param] || '#3B82F6', ...COMPARE_PALETTE],
                yaxis: { title: { text: paramLabels[param] || param, style: { color: '#94A3B8' } }, labels: { style: { colors: '#94A3B8' } } },
            });
            comparisonChart.updateSeries(series);
        }
    } catch (e) {
        console.error('Failed to load comparison:', e);
    }
}

// Make it globally accessible
window.loadComparison = loadComparison;

// ---------------------------------------------------------------------------
// Data Fetching
// ---------------------------------------------------------------------------
async function fetchStationData() {
    try {
        const res = await fetch(`/api/stations/${STATION_ID}`);
        const data = await res.json();
        updateParams(data);
    } catch (e) {
        console.error('Failed to fetch station data:', e);
    }
}

async function fetchHistory() {
    try {
        const res = await fetch(`/api/stations/${STATION_ID}/history?range=${currentRange}`);
        const data = await res.json();
        updateCharts(data);
    } catch (e) {
        console.error('Failed to fetch history:', e);
    }
}

async function fetchAlerts() {
    try {
        const res = await fetch('/api/alerts');
        const data = await res.json();
        renderStationAlerts(data);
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
        
        // Update ApexCharts themes
        if (typeof charts !== 'undefined') {
            Object.values(charts).forEach(c => {
                c.updateOptions({ theme: { mode: currentTheme } });
            });
        }
        if (typeof comparisonChart !== 'undefined' && comparisonChart) {
            comparisonChart.updateOptions({ theme: { mode: currentTheme } });
        }
    });
}

// ---------------------------------------------------------------------------
// Initialise
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    updateClock();
    setInterval(updateClock, 1000);

    initCharts();

    // Initial fetches
    fetchStationData();
    fetchHistory();
    fetchAlerts();

    // Polling
    setInterval(fetchStationData, 5000);
    setInterval(() => fetchHistory(), 15000);  // Less frequent for history
    setInterval(fetchAlerts, 10000);
});

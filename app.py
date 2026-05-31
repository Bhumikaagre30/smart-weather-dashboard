"""
Nagpur Smart Weather Monitoring Dashboard — Backend
====================================================
Flask application with background mock data generation for 15 weather
stations across Nagpur city. Data refreshes every 10 seconds.
"""

from flask import Flask, render_template, jsonify, request
import threading
import time
import random
import math
from datetime import datetime, timedelta

app = Flask(__name__)

# ---------------------------------------------------------------------------
# Station Definitions — 15 weather stations across Nagpur
# ---------------------------------------------------------------------------
STATIONS = [
    {"id": 1,  "name": "Sitabuldi",     "lat": 21.1458, "lng": 79.0882, "area": "City Center"},
    {"id": 2,  "name": "Dharampeth",    "lat": 21.1535, "lng": 79.0735, "area": "West"},
    {"id": 3,  "name": "Sadar",         "lat": 21.1590, "lng": 79.0950, "area": "North-Central"},
    {"id": 4,  "name": "Wardha Road",   "lat": 21.1200, "lng": 79.1100, "area": "South-East"},
    {"id": 5,  "name": "Kamptee",       "lat": 21.2200, "lng": 79.1950, "area": "North-East"},
    {"id": 6,  "name": "Hingna",        "lat": 21.1000, "lng": 78.9800, "area": "South-West"},
    {"id": 7,  "name": "Manewada",      "lat": 21.1700, "lng": 79.1200, "area": "East"},
    {"id": 8,  "name": "Pratap Nagar",  "lat": 21.1300, "lng": 79.0500, "area": "West"},
    {"id": 9,  "name": "Laxmi Nagar",   "lat": 21.1400, "lng": 79.1000, "area": "Central"},
    {"id": 10, "name": "Civil Lines",   "lat": 21.1600, "lng": 79.0800, "area": "North"},
    {"id": 11, "name": "Gandhibagh",    "lat": 21.1500, "lng": 79.0950, "area": "Central"},
    {"id": 12, "name": "Nandanvan",     "lat": 21.1350, "lng": 79.1150, "area": "South-East"},
    {"id": 13, "name": "Wadi",          "lat": 21.1800, "lng": 79.0600, "area": "North-West"},
    {"id": 14, "name": "Koradi",        "lat": 21.2400, "lng": 79.1200, "area": "Far North"},
    {"id": 15, "name": "Hudkeshwar",    "lat": 21.1100, "lng": 79.1300, "area": "South"},
]

WIND_DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]

# ---------------------------------------------------------------------------
# In-Memory Data Stores
# ---------------------------------------------------------------------------
stations_data = {}          # station_id -> current reading dict
stations_history = {}       # station_id -> list of timestamped records
alerts = []                 # list of alert dicts
alert_id_counter = 0
data_lock = threading.Lock()

MAX_HISTORY = 8640  # 24 h at 10-second intervals


# ---------------------------------------------------------------------------
# Derived Metric Calculations
# ---------------------------------------------------------------------------
def calculate_heat_index(temp_c, humidity):
    """Steadman's Heat Index (°C)."""
    temp_f = temp_c * 9.0 / 5.0 + 32.0
    if temp_f < 80:
        return round(temp_c, 1)
    hi = (
        -42.379
        + 2.04901523 * temp_f
        + 10.14333127 * humidity
        - 0.22475541 * temp_f * humidity
        - 0.00683783 * temp_f ** 2
        - 0.05481717 * humidity ** 2
        + 0.00122874 * temp_f ** 2 * humidity
        + 0.00085282 * temp_f * humidity ** 2
        - 0.00000199 * temp_f ** 2 * humidity ** 2
    )
    return round((hi - 32.0) * 5.0 / 9.0, 1)


def calculate_dew_point(temp_c, humidity):
    """Magnus-formula dew point (°C)."""
    if humidity <= 0:
        humidity = 1
    a, b = 17.27, 237.7
    alpha = (a * temp_c) / (b + temp_c) + math.log(humidity / 100.0)
    return round((b * alpha) / (a - alpha), 1)


# ---------------------------------------------------------------------------
# Status & Alert Logic
# ---------------------------------------------------------------------------
def determine_status(temp, humidity, rainfall, wind_speed):
    if temp > 45 or rainfall > 100 or wind_speed > 60:
        return "critical"
    if temp > 40 or humidity > 90 or rainfall > 50 or wind_speed > 40:
        return "warning"
    return "normal"


def check_alerts(station_id, station_name, reading):
    """Return list of new alerts triggered by *reading*."""
    global alert_id_counter
    new = []
    checks = [
        ("temperature",  reading["temperature"],  45,  "Temperature exceeds 45 °C",    "critical"),
        ("humidity",     reading["humidity"],      95,  "Humidity exceeds 95 %",         "warning"),
        ("rainfall",     reading["rainfall"],      100, "Rainfall exceeds 100 mm",       "critical"),
        ("wind_speed",   reading["wind_speed"],    60,  "Wind Speed exceeds 60 km/h",    "critical"),
    ]
    for param, value, threshold, message, severity in checks:
        if value > threshold:
            alert_id_counter += 1
            new.append({
                "id": alert_id_counter,
                "station_id": station_id,
                "station_name": station_name,
                "parameter": param,
                "value": round(value, 1),
                "threshold": threshold,
                "message": message,
                "severity": severity,
                "status": "active",
                "timestamp": datetime.now().isoformat(),
            })
    return new


# ---------------------------------------------------------------------------
# Mock Data Generator
# ---------------------------------------------------------------------------
def generate_reading(station_id, prev=None):
    """Return a single weather reading dict with gradual drift from *prev*."""
    if prev:
        temp       = prev["temperature"]  + random.uniform(-2, 2)
        humidity   = prev["humidity"]      + random.uniform(-5, 5)
        pressure   = prev["pressure"]      + random.uniform(-2, 2)
        rainfall   = prev["rainfall"]      + random.uniform(-10, 10)
        wind_speed = prev["wind_speed"]    + random.uniform(-5, 5)
    else:
        temp       = random.uniform(25, 42)
        humidity   = random.uniform(30, 80)
        pressure   = random.uniform(1000, 1030)
        rainfall   = random.uniform(0, 30)
        wind_speed = random.uniform(5, 35)

    # Clamp to spec ranges
    temp       = round(max(20, min(48, temp)), 1)
    humidity   = round(max(20, min(95, humidity)), 1)
    pressure   = round(max(980, min(1050, pressure)), 1)
    rainfall   = round(max(0, min(150, rainfall)), 1)
    wind_speed = round(max(0, min(80, wind_speed)), 1)
    wind_dir   = random.choice(WIND_DIRECTIONS)

    return {
        "temperature":    temp,
        "humidity":       humidity,
        "pressure":       pressure,
        "rainfall":       rainfall,
        "wind_speed":     wind_speed,
        "wind_direction": wind_dir,
        "heat_index":     calculate_heat_index(temp, humidity),
        "dew_point":      calculate_dew_point(temp, humidity),
        "timestamp":      datetime.now().isoformat(),
        "status":         determine_status(temp, humidity, rainfall, wind_speed),
    }


def _seed_history(count=60):
    """Pre-populate ~10 min of history so charts aren't empty on first load."""
    now = datetime.now()
    for station in STATIONS:
        sid = station["id"]
        stations_history[sid] = []
        prev = None
        for i in range(count):
            reading = generate_reading(sid, prev)
            reading["timestamp"] = (now - timedelta(seconds=10 * (count - i))).isoformat()
            stations_history[sid].append({**reading, "station_id": sid})
            prev = reading
        stations_data[sid] = prev


def data_generator():
    """Background thread — generates mock data every 10 seconds."""
    _seed_history()

    while True:
        time.sleep(10)
        with data_lock:
            for station in STATIONS:
                sid = station["id"]
                prev = stations_data.get(sid)
                reading = generate_reading(sid, prev)
                stations_data[sid] = reading

                # Append to history
                stations_history[sid].append({**reading, "station_id": sid})
                if len(stations_history[sid]) > MAX_HISTORY:
                    stations_history[sid] = stations_history[sid][-MAX_HISTORY:]

                # Resolve alerts whose value dropped back under threshold
                for alert in alerts:
                    if (alert["station_id"] == sid
                            and alert["status"] == "active"
                            and reading.get(alert["parameter"], 0) <= alert["threshold"]):
                        alert["status"] = "resolved"
                        alert["resolved_at"] = datetime.now().isoformat()

                # Check for new alerts
                alerts.extend(check_alerts(sid, station["name"], reading))

            # Cap total alerts kept in memory
            if len(alerts) > 300:
                del alerts[:-300]


# ---------------------------------------------------------------------------
# Page Routes
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return render_template("index.html")


@app.route("/station/<int:station_id>")
def station_detail(station_id):
    station = next((s for s in STATIONS if s["id"] == station_id), None)
    if not station:
        return "Station not found", 404
    return render_template("station.html", station=station, stations=STATIONS)


# ---------------------------------------------------------------------------
# REST API Routes
# ---------------------------------------------------------------------------
@app.route("/api/stations")
def api_stations():
    with data_lock:
        return jsonify([
            {**s, **stations_data.get(s["id"], {})}
            for s in STATIONS
        ])


@app.route("/api/stations/<int:station_id>")
def api_station(station_id):
    with data_lock:
        station = next((s for s in STATIONS if s["id"] == station_id), None)
        if not station:
            return jsonify({"error": "Station not found"}), 404
        return jsonify({**station, **stations_data.get(station_id, {})})


@app.route("/api/stations/<int:station_id>/history")
def api_station_history(station_id):
    range_param = request.args.get("range", "24h")
    with data_lock:
        history = stations_history.get(station_id, [])
        now = datetime.now()
        deltas = {"24h": timedelta(hours=24), "7d": timedelta(days=7), "30d": timedelta(days=30)}
        cutoff = now - deltas.get(range_param, timedelta(hours=24))
        filtered = []
        for entry in history:
            try:
                if datetime.fromisoformat(entry["timestamp"]) >= cutoff:
                    filtered.append(entry)
            except Exception:
                filtered.append(entry)
        return jsonify(filtered)


@app.route("/api/city-stats")
def api_city_stats():
    with data_lock:
        if not stations_data:
            return jsonify({})
        readings = list(stations_data.values())
        n = len(readings)

        def avg(key):
            return round(sum(r[key] for r in readings) / n, 1)

        # Dominant wind direction
        dir_counts = {}
        for r in readings:
            d = r["wind_direction"]
            dir_counts[d] = dir_counts.get(d, 0) + 1
        dominant_dir = max(dir_counts, key=dir_counts.get) if dir_counts else "N"

        statuses = [r.get("status", "normal") for r in readings]

        return jsonify({
            "avg_temperature":          avg("temperature"),
            "avg_humidity":             avg("humidity"),
            "avg_pressure":             avg("pressure"),
            "total_rainfall":           round(sum(r["rainfall"] for r in readings), 1),
            "avg_wind_speed":           avg("wind_speed"),
            "dominant_wind_direction":  dominant_dir,
            "total_stations":           len(STATIONS),
            "normal_count":             statuses.count("normal"),
            "warning_count":            statuses.count("warning"),
            "critical_count":           statuses.count("critical"),
            "last_updated":             datetime.now().isoformat(),
        })


@app.route("/api/alerts")
def api_alerts():
    with data_lock:
        sorted_alerts = sorted(alerts, key=lambda a: a["timestamp"], reverse=True)
        return jsonify(sorted_alerts[:100])


@app.route("/api/compare")
def api_compare():
    ids_param   = request.args.get("ids", "")
    param       = request.args.get("param", "temperature")
    range_param = request.args.get("range", "24h")

    try:
        station_ids = [int(x) for x in ids_param.split(",") if x.strip()]
    except ValueError:
        return jsonify({"error": "Invalid station IDs"}), 400

    with data_lock:
        now = datetime.now()
        deltas = {"24h": timedelta(hours=24), "7d": timedelta(days=7), "30d": timedelta(days=30)}
        cutoff = now - deltas.get(range_param, timedelta(hours=24))

        result = {}
        for sid in station_ids:
            station = next((s for s in STATIONS if s["id"] == sid), None)
            if not station:
                continue
            history = stations_history.get(sid, [])
            data_points = []
            for entry in history:
                try:
                    if datetime.fromisoformat(entry["timestamp"]) >= cutoff:
                        data_points.append({
                            "timestamp": entry["timestamp"],
                            "value": entry.get(param, 0),
                        })
                except Exception:
                    pass
            result[str(sid)] = {"name": station["name"], "data": data_points}

        return jsonify(result)


# ---------------------------------------------------------------------------
# Entry Point
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    generator_thread = threading.Thread(target=data_generator, daemon=True)
    generator_thread.start()
    print("=" * 55)
    print("  Nagpur Smart Weather Monitoring Dashboard")
    print("  Mock data generator running (10-sec interval)")
    print("  Open  http://127.0.0.1:5000  in your browser")
    print("=" * 55)
    app.run(debug=False, host="0.0.0.0", port=5000)

# RouteResQ — Collaborative GPS Resilience for Road Transport

A selection-round demo of 1–10 simulated vehicles responding to inconsistent or missing GPS. The road network and buildings are fictional and centred near Bengaluru. All sensor readings, incident reports and performance metrics are synthetic. There is no hardware access, radio transmission, real navigation guidance or live traffic feed.

## Run the bundled demo

Extract the entire archive first. The compiled React site is in dist. Python 3.12 is recommended. You need internet for the first dependency installation. World map mode streams OpenFreeMap tiles. Demo grid mode uses local resources.

**Windows 11** — Open https://routeresq-c11k.onrender.com in one browser tab.
## 90-second judging demo

| Time | Show and explain |
| --- | --- |
| 0–10 s | Hit Reset. Point out the synthetic badge, five vehicle IDs and baseline fleet trust. |
| 10–20 s | Click GPS spoofing. The first affected vehicle rejects an implausible jump. The second reports two ticks later. Show the red zone and dashed orange shortest paths. |
| 20–35 s | Select AMB-01 in Fleet status. Compare expected and observed travel, rising uncertainty and the two route lengths. The longer route can have lower risk. Close with Escape. |
| 35–45 s | Choose Normal navigation. Show the three-fix recovery in Incident log. The zone persists briefly for approaching vehicles. |
| 45–60 s | Return to Live map. Reset and select GPS jamming. Open a vehicle marked Recovery. Missing coordinates trigger dead reckoning. Close the panel. |
| 60–75 s | Pause. Open Analytics to compare trust histories and detection delay. The values describe this simulation only. |
| 75–90 s | Return to Live map, select Normal navigation and Resume. Switch to 2D and show recovery. Finish with the incident history. |

A mode chosen during pause takes effect on the next tick. Choose the number of affected vehicles or individual IDs in the simulator. The first target is affected on the first tick, others on the third. Changing fleet size resets to a new normal drive; Reset retains configured fleet size and targets. Reset before the demo for consistent timing. Normal navigation removes the injected fault. Reset also clears the incident history.

## How the prototype works

- **Frontend** — main.tsx uses React, TypeScript, Tailwind CSS and Framer Motion. City.tsx uses the MapLibre GL JS camera for projection and interaction. A seeded canvas layer draws the pitched city and is cached between camera changes. SVG paths and CSS interpolation move the fleet. Select 2D for flat roads. A canvas projection supports dragging and zoom buttons without WebGL2. The offline demo grid needs no tile service.
- **Simulation** — World map street segments or a fictional 150 m demo grid with up to 10 vehicles. Synthetic GPS faults modify only simulated observations. The simulator owns truth and attack configuration; the detector receives sensor rows only.
- **Trust and EKF** — three-state position/heading filter uses independent speed, heading, and gyro Z, with nonlinear motion prediction, a Jacobian covariance update and gated GPS correction. The 32-tree Isolation Forest is fitted once on clean residuals from the supplied synthetic normal training split; its decision score supplements a physical innovation gate. Missing fixes are rejected directly.
- **Recovery** — three consistent fixes restore GPS correction. Uncertainty is a modelled covariance radius, not measured accuracy; the nearest heading-compatible fictional road segment is used only within 18 m, without reducing covariance. Accelerometer samples are logged, not fused.
- **Collaboration** — DBSCAN clusters distinct estimated incident reports (650 m neighborhood, minimum two vehicles). Noise reports do not make zones. Reports expire after 35 seconds unless recovery continues. Multiple zone centers feed the risk-weighted Dijkstra route. Zones are suspected areas, not verified interference sources.
- **Routing** — Dijkstra compares distance against distance plus an edge penalty of 1200 × max(0, 1 − midpoint distance / 285), in metre-equivalent units. Vehicles finish their current segment before turning. Dashed orange shows the distance-only path for warned vehicles. The solid path includes the travelled trail and planned route. Red marks recovery. Route lengths in telemetry exclude the trail. A detour is only selected when it lowers the weighted cost.
- **Analytics** — active incidents count vehicles in recovery. Detection delay is measured from the start of each vehicle’s synthetic fault interval to first rejection. With 1 Hz sampling, first-sample detection takes one simulated second. Analytics shows the maximum latest delay across vehicles with a detection. Incident log keeps 200 events. No real-world accuracy, coverage or latency claim is implied.

## Dataset adapter

No real dataset has been supplied. The live UI stays synthetic. Use dataset.py separately for offline CSV or JSON replay. It whitelists sensor columns and creates one detector per vehicle. Each JSON file is an array of objects. CSV uses the same header. See samples/synthetic.csv and samples/synthetic.json for identical 130-row examples.

| Field | Type and unit |
| --- | --- |
| vehicle_id | Nonempty string |
| timestamp | Numeric seconds, strictly increasing per scenario/vehicle |
| latitude, longitude | Decimal degrees. Both missing for signal loss, blank in CSV or null in JSON. First observation must have a trusted fix. |
| speed | Independent nonnegative speed in m/s |
| heading | Independent degrees clockwise from north in [0, 360) |
| ax, ay, az | Body-frame acceleration in m/s², including gravity on Z |
| gx, gy, gz | Angular velocity in rad/s |

With the virtual environment activated, run

    python generate.py
    python dataset.py samples/synthetic.csv
    python dataset.py samples/synthetic.json
    python -m unittest -v

generate.py overwrites the two synthetic example files only. For future data, map names and convert units before read(), preserve missing coordinates and time order, and change the local projection in detector.py for a different region. Keep labels and reference trajectories in separate evaluation files. Validate sensor independence, thresholds and drift before any field use. Real-data replay is CLI-only.

## Frontend development

Use Node.js 22.12+ or 24 with npm. In a second terminal beside the API run

    npm ci
    npm run dev

Open http://localhost:5173. Vite proxies /api to 127.0.0.1:8000. Run npm run build to type-check and regenerate dist, then restart FastAPI. The local API supports GET /api/state and POST /api/{tick,Normal,Spoofing,Jamming,NaturalLoss,pause,resume,reset} using one action at a time. Keep the unauthenticated demo on localhost.

## Camera and analytics update

- Drag the map background to pan. Right-drag or Shift-drag horizontally to rotate, vertically to tilt. Tilt is available in 3D. Use the bottom-right arrows for the same adjustments. Scroll to zoom or use + and −. Recenter restores the initial camera.
- Ambulances have a white roof and medical cross, trucks have ribbed cargo boxes, and the van has a purple body. Click any vehicle or fleet entry for telemetry. Red indicates motion-based recovery.
- Bengaluru area names are illustrative labels on the synthetic grid. Their positions and boundaries are fictional. Labels near a vehicle may hide to keep the vehicle visible.
- Open Analytics to compare the last 50 samples of fleet GPS trust and maximum uncertainty. The equation uses the latest GPS scores. The individual charts below show up to 40 samples per vehicle. A fleet score of 60% can mean three trusted readings and two rejected ones. It does not measure detection accuracy.

## Position availability and reproducible benchmark

Position availability is the share of estimated covariance radii within the illustrative 10 m budget. It is not real-world availability or positional accuracy. GPS trust is a consistency score, not confidence probability.

Run `python benchmark.py` to compare the previous detector and EKF/map-matching on identical sensor rows in 9 synthetic runs (1, 5 and 10 vehicles, normal/spoofing/jamming). The historical benchmark-results.json predates the 10-vehicle cap and dataset training. It reports confusion counts, error vs separate truth, recovery and CPU tick timing. No real driving, gradual spoofing, variable sensor bias or multipath validation is claimed. The synthetic grid is not for real routing.

### Dataset handoff

CSV or JSON telemetry accepts optional scenario_id. Group by scenario_id and vehicle_id; time must strictly increase within each group. GPS missing values are blank/null; an initial valid fix is required. Ground truth is separate CSV with scenario_id,vehicle_id,timestamp,true_latitude,true_longitude,attack_type (normal/spoofing/jamming/natural_loss). Training must use entirely clean scenarios, and evaluation must use disjoint scenario IDs.

The app fits its cached forest from NORMAL_001 through NORMAL_014 in datasets/data/normal_telemetry.csv. The other drives are reserved. The live simulator continues to generate its own motion on the selected roads. Analytics shows separate synthetic test results. Rebuild them before the frontend build with:

    python evaluate_bundle.py > dataset_results.json
    npm run build

The evaluator checks telemetry against separate reference keys from all four files and scores only the test partition. Mixed faults contribute to the corresponding spoofing and jamming counts. The supplied set has no natural loss labels. The detector uses a covariance-dependent lower threshold for unusual GPS innovations to catch gradual displacement earlier. These synthetic scenarios share a generator and the test score was previously inspected. Further validation requires independent drives. The fictional graph and incident annotations stay offline. External telemetry evaluation uses the EKF without snapping to unrelated simulator streets.

### Configuration API

POST /api/configure with JSON such as {"fleet_size": 10, "attack_count": 5} or {"target_ids": ["AMB-01", "TRK-02"]}. The count and explicit list are mutually exclusive. Fleet size 1–10, count 0–fleet size. Invalid or duplicate IDs return 422. Resizing starts a new normal drive. Target changes restart the synthetic injection schedule. State includes targets, affected_ids, zones and per-vehicle ml_score. The existing API endpoints, UI, Render build configuration and 2D fallback remain supported.

All scenarios are software-only and do not transmit RF signals or access actual vehicles.


## World map and live detection scores

The World map uses OpenFreeMap Liberty with OpenStreetMap data and MapLibre attribution. A network connection and WebGL2 are needed. Use the top-left map switch for the offline fictional grid. If startup times out or WebGL is unavailable, the dashboard returns to the grid. Map label density and building footprints depend on coverage and zoom. Extruded building heights can be approximations.

Click the map, then use WASD to move, Q/E for bearing, R/F for altitude via zoom, I/K for tilt in 3D and Shift for faster motion. Right-drag rotates and tilts. Fly to a preset city or explore manually. Recenter returns to the active city. Fleet markers hide below zoom 10.

Analytics shows cumulative per-observation F1, precision, recall and confusion counts for this drive. Each mode compares its own injected faults against all clean observations and excludes the other fault. The overall result counts clean readings once. The evaluation module sees fault labels only after inference. A score below 60 is a rejection. F1 is 2TP/(2TP+FP+FN) and remains blank until a positive example occurs. Pause stops sampling. Reset or resize starts a new evaluation. These are synthetic detector scores, not real-world validation or an Isolation Forest-only evaluation.

## Street mode

World map starts in 2D. Choose a city to move the fleet, or pan to a neighborhood and choose **Move fleet here**. Both start a fresh drive and reset scores, preserving fleet size, selected targets, pause and fault mode. Each page load starts an independent drive. The UI sends a random X-RouteResQ-Session UUID on every API call. The single worker stores up to 32 browser drives in memory, expiring them after 30 minutes idle or evicting the least recently used at capacity. Reloading or restarting the server starts fresh. API scripts without the header share a separate legacy drive. This separates simulations but provides no user authentication. Follow tracks a selected vehicle. Drag to disengage. Switch to 3D for tilt.

The browser extracts road lines once per deployment from loaded OpenFreeMap transportation tiles (OpenStreetMap contributors, ODbL). Up to 2,400 segments around the camera center are sent to /api/streets. The server selects a connected component, simulates traffic and runs risk-weighted routing on it. The graph is undirected. Map tiles simplify geometry and omit some intersections, one-way restrictions and turn rules. Vehicles may share starts on sparse networks. This is a visual simulation, unsuitable for driving directions. Choose another neighborhood if roads are unavailable. The demo grid remains available via the map switch.

The fleet is capped at ten vehicles. A single-pixel-ratio map and 2D default reduce graphics work. Performance depends on device and tile availability.

### Street risk areas and detours

Street mode draws a red 180 m demonstration buffer around each vehicle's estimated position when it first rejects GPS. The radius is illustrative. The simulated faults target vehicle IDs, so leaving a circle does not switch off a fault. Reports stay for 35 simulation seconds from first detection, or longer while recovery continues. DBSCAN separately counts corroborated clusters. Offline grid mode retains its original 285 m cluster model.

Routing compares the length of each road inside the union of the buffers, then breaks ties by distance. Vehicles finish their current segment before taking a different branch. Orange dashes show the original route, green shows the chosen detour. When no route reduces exposure, the vehicle stays on its path. Surface road crossings are inferred from map geometry, excluding tagged bridges, tunnels, nonzero layers and major limited-access roads from extra junction splitting. This simulation cannot establish an actual interference footprint or legal driving directions.

### Incident replay and route comparison

Select Replay in the incident timeline to start three samples before the most recent recovery onset, or at the beginning of the available window. The current tab retains up to 30 simulated seconds in memory. Pause and drag the slider to review the fleet, the map and scores together. Back to live resumes this tab's polling. Other browser tabs run independently. Reloading, resetting, switching cities or resizing the fleet clears the window.

Select a vehicle on a street detour to compare both routes from the same decision junction. The distance inside risk areas counts overlapping buffers only once. The comparison stays fixed while the detour is active. Other vehicles display remaining route distances. No database or new dependency is required.

Run the replay checks using Node 22.12+ with `node --experimental-strip-types test_replay.mjs`.

### Environmental signal loss

Select Natural loss in the GNSS Scenario Simulator. Each selected vehicle experiences three seconds of reflected GPS fixes near tall buildings, six seconds without fixes in a tunnel and three seconds of reflections on exit. The simulation then returns to normal automatically. Three consistent fixes restore GPS use. Choose Normal navigation to end the scenario early.

The surroundings are scripted and independent of actual map features. Vehicle details show the synthetic environment. The detector receives only sensor measurements. Natural loss F1 scores unreliable fixes against normal observations. It does not establish why a signal failed. Map areas represent reported GPS risk. The original benchmark excludes this mode.

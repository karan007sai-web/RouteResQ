# RouteResQ — Collaborative GPS Resilience for Road Transport

A selection-round demo of five simulated vehicles responding to inconsistent or missing GPS. The road network and buildings are fictional and centred near Bengaluru. All sensor readings, incident reports and performance metrics are synthetic. There is no hardware access, radio transmission, real navigation guidance or live traffic feed.

## Run the bundled demo

Extract the entire archive first. The compiled React site is in dist. Python 3.12 is recommended. You need internet for the first dependency installation. After that the demo uses local resources.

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

A mode chosen during pause takes effect on the next tick. Affected vehicles depend on their separation. Reset before the demo for consistent timing. Normal navigation removes the injected fault. Reset also clears the incident history.

## How the prototype works

- **Frontend** — main.tsx uses React, TypeScript, Tailwind CSS and Framer Motion. City.tsx uses the MapLibre GL JS camera for projection and interaction. A seeded canvas layer draws the pitched city and is cached between camera changes. SVG paths and CSS interpolation move the fleet. Select 2D for flat roads. A canvas projection supports dragging and zoom buttons without WebGL2. No tile service, token or external font host is needed.
- **Simulation** — simulation.py runs a deterministic 150 m road grid with blocked links and alternating destinations. Sensor noise is deterministic. Spoofing offsets the synthetic fix by 330 m east and 215 m south. Jamming omits both coordinates. Two nearby targets receive the synthetic fault two seconds apart. The simulator alone owns true positions and fault settings. The API exposes the current scenario to the UI. Detector.feed receives only the sensor row.
- **Trust** — detector.py uses a local metre approximation. Expected travel equals independent speed times elapsed seconds. The detector projects the previous accepted or predicted position along the independent heading. Start at 100 and subtract 4 points per metre of distance mismatch above 2 m, 3 per metre of predicted-position residual above 2 m, and 0.45 per degree of wrapped heading disagreement above 12 degrees. Heading is checked when both distances exceed 3 m. Round and clamp at zero. A missing fix scores zero. The fleet score averages five current scores.
- **Recovery** — below 60, ignore GPS and integrate speed and heading from the last trusted position. Continue until three consecutive scores of at least 60. A good instantaneous score can therefore coexist with recovery. The uncertainty estimate starts at 3 m and grows by 0.45 m per elapsed second plus 2% of dead-reckoned travel until GPS returns. The dashboard shows the largest radius. These thresholds are demo assumptions without field calibration. Accelerometer and gyro readings are retained for inspection and future sensor fusion.
- **Collaboration** — each vehicle reports on entry into recovery, using its estimate. The two newest distinct reports within 650 m define one suspected zone at their midpoint. Reports expire after 35 simulation seconds unless the vehicle remains in recovery. An approaching route within 285 m triggers a warning. No actual interference source is inferred.
- **Routing** — Dijkstra compares distance against distance plus an edge penalty of 1200 × max(0, 1 − midpoint distance / 285), in metre-equivalent units. Vehicles finish their current segment before turning. Dashed orange shows the distance-only path for warned vehicles. The solid path includes the travelled trail and planned route. Red marks recovery. Route lengths in telemetry exclude the trail. A detour is only selected when it lowers the weighted cost.
- **Analytics** — active incidents count vehicles in recovery. Detection delay is measured from the start of each vehicle’s synthetic fault interval to first rejection. With 1 Hz sampling, first-sample detection takes one simulated second. Analytics shows the maximum latest delay across vehicles with a detection. Incident log keeps 200 events. No real-world accuracy, coverage or latency claim is implied.

## Dataset adapter

No real dataset has been supplied. The live UI stays synthetic. Use dataset.py separately for offline CSV or JSON replay. It whitelists sensor columns and creates one detector per vehicle. Each JSON file is an array of objects. CSV uses the same header. See samples/synthetic.csv and samples/synthetic.json for identical 130-row examples.

| Field | Type and unit |
| --- | --- |
| vehicle_id | Nonempty string |
| timestamp | Numeric seconds, strictly increasing per vehicle |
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

Open http://localhost:5173. Vite proxies /api to 127.0.0.1:8000. Run npm run build to type-check and regenerate dist, then restart FastAPI. The local API supports GET /api/state and POST /api/{tick,Normal,Spoofing,Jamming,pause,resume,reset} using one action at a time. Keep the unauthenticated demo on localhost.

## Camera and analytics update

- Drag the map background to pan. Right-drag or Shift-drag horizontally to rotate, vertically to tilt. Tilt is available in 3D. Use the bottom-right arrows for the same adjustments. Scroll to zoom or use + and −. Recenter restores the initial camera.
- Ambulances have a white roof and medical cross, trucks have ribbed cargo boxes, and the van has a purple body. Click any vehicle or fleet entry for telemetry. Red indicates motion-based recovery.
- Bengaluru area names are illustrative labels on the synthetic grid. Their positions and boundaries are fictional. Labels near a vehicle may hide to keep the vehicle visible.
- Open Analytics to compare the last 50 samples of fleet GPS trust and maximum uncertainty. The equation uses the five latest GPS scores. The individual charts below show up to 40 samples per vehicle. A fleet score of 60% can mean three trusted readings and two rejected ones. It does not measure detection accuracy.

## Position availability and reproducible benchmark

GPS trust remains the average consistency score of all five raw GPS signals.
Do not raise it artificially when fixes are missing or inconsistent. The new
**Position availability** tile is the percentage of fleet vehicles whose
modelled position uncertainty is at most the demo budget of 10 m. During a
short attack it can remain at 100% while GPS trust drops to 60%; longer
dead-reckoning intervals exceed the budget and reduce availability. The
10 m threshold is an illustrative design decision, not a safety certification
or a probability of correct navigation.

Run `python benchmark.py` to evaluate 48 reproducible scenarios (six
attack onset times, two attack types, four durations: 5/10/20/60 ticks),
plus 1,000 normal ticks. The evaluator compares the detector's per-fix
decision (score below 60) to synthetic labels held outside the detector.
It also measures recovery after three normal ticks and ground-truth position
error during attacks. See `benchmark-results.json` for the recorded run:
10,700 evaluated readings, 2,184 true positives, 8,516 true negatives,
zero false positives and false negatives, and recovery within three ticks
in all 48 scenarios. These tests cover only the existing deterministic
large spoof offset and missing-fix patterns; they do not establish
performance on gradual spoofing, variable sensor bias, multipath, real
urban driving or the future real dataset. The detection rules themselves
are unchanged. To improve robustness, independently validate future
telemetry, then compare a motion-sensor Kalman filter and baseline detector
on held-out drives before adopting new thresholds.

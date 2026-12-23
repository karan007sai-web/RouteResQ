# RouteResQ synthetic datasets

All generated routes, telemetry, faults and reports are synthetic. No real vehicle or RF interference is involved.

## Generate
Python 3.10+:
```bash
python -m pip install -r requirements.txt
python generate_dataset.py --out data --seed 20261223
python validate_dataset.py --data data
```

The four telemetry files contain exactly 20,000 / 10,000 / 10,000 / 10,000 rows. The generator also writes 50,000 separate ground-truth rows, incident reports and a fictional 9×9, 150 m road grid compatible with RouteResQ's demo-grid scale.

Telemetry columns (exact order): scenario_id, vehicle_id, timestamp, latitude, longitude, speed, heading, ax, ay, az, gx, gy, gz.

Timestamp is numeric seconds and strictly increasing per scenario/vehicle. Speed is m/s; heading is degrees clockwise from north; acceleration is m/s²; angular velocity is rad/s. Speed and heading are independently simulated, not derived from observed GPS. Missing GPS coordinates are blank. Ground truth contains true positions, attack labels, GPS availability, vehicle type and scenario-level split; never pass it to the detector.

Vehicle types: ambulance, truck, van, car. Faults include abrupt/gradual spoofing, temporary/prolonged missing GPS, multi-vehicle mixed faults and post-fault recovery. Seed defaults to 20261223. Splits are assigned by scenario ID, not row, to avoid leakage.

The road graph is fictional and for offline experimentation only; it is not a surveyed map or a navigation network. These synthetic data do not establish real-world detection accuracy or safety.

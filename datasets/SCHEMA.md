# Schema
Model-input telemetry: scenario_id (string), vehicle_id (string), timestamp (seconds), latitude/longitude (observed decimal-degree GPS; blank during outages), speed (m/s), heading (degrees clockwise from north), ax/ay/az (m/s²), gx/gy/gz (rad/s).

Ground truth is separate: scenario_id, vehicle_id, timestamp, true_latitude, true_longitude, attack_type (normal/spoofing/jamming), gps_available, vehicle_type, split (train/validation/test), scenario_kind, fault_style, synthetic.

Incident reports contain scenario and vehicle IDs, vehicle type, incident type, start/end seconds, fault style, recovery flag and synthetic marker. Road graph JSON has metadata, nodes (ID/grid x/y/lat/lon) and undirected edges (from/to/length_m). All values are synthetic.

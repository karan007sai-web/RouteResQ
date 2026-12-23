from typing import Literal, Annotated
from streets import Streets
from pathlib import Path
from collections import OrderedDict
from time import monotonic
from uuid import UUID
from fastapi import FastAPI, HTTPException, Header, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from simulation import Simulation

app = FastAPI()
class Session:
    def __init__(self):
        self.sim = Simulation()
        self.last_used = monotonic()


# One Render worker. Each handler runs without yielding during mutation.
SessionID = Annotated[UUID | None, Header(alias="X-RouteResQ-Session")]
default = Session()  # Compatibility for scripts without the browser header.
sessions: OrderedDict[UUID, Session] = OrderedDict()
MAX_SESSIONS = 32
IDLE_SECONDS = 1800


def session(key):
    if key is None:
        return default
    now = monotonic()
    while sessions and now - next(iter(sessions.values())).last_used >= IDLE_SECONDS:
        sessions.popitem(last=False)
    current = sessions.pop(key, None)
    if current is None:
        if len(sessions) >= MAX_SESSIONS:
            sessions.popitem(last=False)
        current = Session()
    current.last_used = now
    sessions[key] = current
    return current


class Configuration(BaseModel):
    fleet_size: int | None = Field(default=None, ge=1, le=10)
    attack_count: int | None = Field(default=None, ge=0, le=10)
    target_ids: list[str] | None = Field(default=None, max_length=10)

@app.get("/api/state")
async def state(response: Response, key: SessionID = None):
    response.headers["Cache-Control"] = "no-store"
    return session(key).sim.state()

@app.post("/api/configure")
async def configure(config: Configuration, key: SessionID = None):
    current = session(key)
    sim = current.sim
    # Fleet resize intentionally resets the simulated drive; target updates
    # preserve the drive. Validate before replacing shared state.
    candidate = Simulation(config.fleet_size, sim.streets) if config.fleet_size is not None and config.fleet_size != len(sim.fleet) else sim
    if config.attack_count is not None and config.target_ids is not None:
        raise HTTPException(422, "Choose attack_count or target_ids, not both")
    targets = config.target_ids
    if config.attack_count is not None:
        if config.attack_count > len(candidate.fleet):
            raise HTTPException(422, "Attack count exceeds fleet size")
        targets = [v.id for v in candidate.fleet[:config.attack_count]]
    if targets is not None:
        try:
            candidate.configure_targets(targets)
        except ValueError as exc:
            raise HTTPException(422, str(exc))
    current.sim = sim = candidate
    return sim.state()

Coord = Annotated[int, Field(ge=-1600, le=1600)]
class RoadRequest(BaseModel):
    city: str = Field(min_length=1, max_length=45)
    center: tuple[Annotated[float, Field(ge=-180,le=180)], Annotated[float, Field(ge=-80,le=80)]]
    edges: list[tuple[Coord,Coord,Coord,Coord]] = Field(min_length=3, max_length=2400)

@app.post("/api/streets")
async def streets(data: RoadRequest, key: SessionID = None):
    current = session(key)
    sim = current.sim
    try:
        graph = Streets(data.city, data.center, data.edges)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    candidate = Simulation(len(sim.fleet), graph)
    candidate.configure_targets(sim.targets)
    candidate.set_mode(sim.mode)
    candidate.paused = sim.paused
    candidate.log("Fleet", "New drive · "+data.city, "info")
    current.sim = sim = candidate
    return sim.state()

@app.post("/api/grid")
async def grid(key: SessionID = None):
    current = session(key)
    sim = current.sim
    candidate = Simulation(len(sim.fleet))
    candidate.configure_targets(sim.targets)
    candidate.set_mode(sim.mode)
    candidate.paused = sim.paused
    current.sim = sim = candidate
    return sim.state()

@app.post("/api/{action}")
async def command(action: Literal["Normal","Spoofing","Jamming","NaturalLoss","pause","resume","reset","tick"], key: SessionID = None):
    current = session(key)
    sim = current.sim
    if action == "reset":
        size, targets = len(sim.fleet), sim.targets
        current.sim = sim = Simulation(size, sim.streets)
        sim.configure_targets(targets)
    elif action == "tick":
        sim.tick()
    elif action in ("pause","resume"):
        sim.paused = action == "pause"
    else:
        sim.set_mode(action)
    return sim.state()

if Path("dist").exists():
    app.mount("/", StaticFiles(directory="dist", html=True))

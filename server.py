from typing import Literal
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from simulation import Simulation

app = FastAPI()
sim = Simulation()


@app.get("/api/state")
async def state():
    return sim.state()


@app.post("/api/{action}")
async def command(
    action: Literal[
        "Normal", "Spoofing", "Jamming", "pause", "resume", "reset", "tick"
    ],
):
    global sim
    if action == "reset":
        sim = Simulation()
    elif action == "tick":
        sim.tick()
    elif action in ("pause", "resume"):
        sim.paused = action == "pause"
    else:
        sim.set_mode(action)
    return sim.state()


if Path("dist").exists():
    app.mount("/", StaticFiles(directory="dist", html=True))

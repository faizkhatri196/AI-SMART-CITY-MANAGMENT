import asyncio
import logging
import time
from typing import Any, Dict, Optional

from app.agents.department_agents import agent_orchestrator
from app.core.event_bus import event_bus

logger = logging.getLogger("DisasterSimulator")


class DisasterSimulator:
    def __init__(self):
        self.active_disaster: Optional[Dict[str, Any]] = None
        self.disaster_types = [
            "Earthquake",
            "Flood",
            "Wildfire",
            "Gas Leak",
            "Power Grid Collapse",
            "Building Collapse",
            "Heatwave",
        ]

    async def trigger_disaster(
        self,
        disaster_type: str,
        severity: int = 8,
        location: str = "Selected Sector",
        lat: Optional[float] = None,
        lon: Optional[float] = None,
    ) -> Dict[str, Any]:
        if disaster_type not in self.disaster_types:
            disaster_type = "Earthquake"

        self.active_disaster = {
            "id": f"SIM-DIS-{int(time.time())}",
            "type": disaster_type,
            "severity": severity,
            "location": location,
            "latitude": lat,
            "longitude": lon,
            "started_at": time.strftime("%Y-%m-%d %H:%M:%S"),
            "status": "SIMULATED",
            "is_simulated": True,
        }

        await event_bus.broadcast_event(
            event_type="DISASTER_SIMULATION",
            source="Disaster Simulation Engine",
            severity="WARNING",
            data={"disaster": self.active_disaster},
        )

        task = asyncio.create_task(self._run_cascade(disaster_type, location, severity, lat, lon))
        task.add_done_callback(self._log_task_error)
        return self.active_disaster

    @staticmethod
    def _log_task_error(task: asyncio.Task) -> None:
        if not task.cancelled() and task.exception():
            logger.error(f"Disaster cascade task failed: {task.exception()}")

    async def _run_cascade(
        self,
        disaster_type: str,
        location: str,
        severity: int,
        lat: Optional[float],
        lon: Optional[float],
    ) -> None:
        for key in ("weather", "emergency", "geospatial", "traffic"):
            agent = agent_orchestrator.agents.get(key)
            if agent:
                await agent.execute_reasoning_cycle({
                    "task": f"SIMULATED DRILL: {disaster_type} at {location} (Severity {severity}/10)",
                    "is_simulated": True,
                    "lat": lat,
                    "lon": lon,
                })

    async def resolve_disaster(self) -> Dict[str, Any]:
        if self.active_disaster:
            self.active_disaster["status"] = "CONTAINED"
            self.active_disaster["ended_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
            res = self.active_disaster
            self.active_disaster = None
            await event_bus.broadcast_event(
                event_type="DISASTER_SIMULATION_RESOLVED",
                source="Disaster Simulation Engine",
                severity="INFO",
                data={"disaster": res},
            )
            return res
        return {"status": "NO_ACTIVE_SIMULATION"}


disaster_simulator = DisasterSimulator()

import asyncio
from typing import Any, Dict, List, Optional
from app.agents.base_agent import BaseAgent
from app.services.live_data_service import live_data_service
from app.services.location_intelligence_service import location_intelligence_service


async def _tool_weather(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    if lat is None or lon is None:
        return {"status": "LOCATION_REQUIRED"}
    return await live_data_service.fetch_weather_data(lat, lon)


async def _tool_air_quality(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    if lat is None or lon is None:
        return {"status": "LOCATION_REQUIRED"}
    return await live_data_service.fetch_air_quality_data(lat, lon)


async def _tool_quakes(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    return await live_data_service.fetch_earthquake_data(lat, lon)


async def _tool_gdacs(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    return await live_data_service.fetch_gdacs_alerts(lat, lon)


async def _tool_traffic(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    if lat is None or lon is None:
        return {"status": "LOCATION_REQUIRED"}
    return await live_data_service.fetch_live_traffic_flow(lat, lon)


async def _tool_emergency_ops(**kwargs) -> Dict[str, Any]:
    return await live_data_service.get_emergency_ops_summary()


async def _tool_nearby_hospitals(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    if lat is None or lon is None:
        return {"status": "LOCATION_REQUIRED"}
    return await location_intelligence_service.fetch_overpass_pois(lat, lon, 5.0, ["HOSPITALS", "EMERGENCY"])


async def _tool_nearby_safety(lat: Optional[float] = None, lon: Optional[float] = None, **kwargs) -> Dict[str, Any]:
    if lat is None or lon is None:
        return {"status": "LOCATION_REQUIRED"}
    return await location_intelligence_service.fetch_overpass_pois(lat, lon, 5.0, ["POLICE", "FIRE_STATIONS", "SHELTERS"])


class TrafficAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Traffic Intelligence Agent",
            department="Traffic & Transport",
            system_prompt="You are the Traffic Intelligence Agent. Analyze road network flow, congestion, and emergency corridor routing using verified telemetry.",
            allowed_tools=["fetch_live_traffic", "fetch_emergency_ops"],
        )
        self.register_tool("fetch_live_traffic", _tool_traffic)
        self.register_tool("fetch_emergency_ops", _tool_emergency_ops)


class EmergencyAnalysisAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Emergency Analysis Agent",
            department="Emergency Operations",
            system_prompt="You are the Emergency Analysis Agent. Triage incidents, assess severity, and recommend dispatch priorities for human operator approval.",
            critical_action_requires_human=True,
            allowed_tools=["fetch_emergency_ops", "fetch_nearby_safety"],
        )
        self.register_tool("fetch_emergency_ops", _tool_emergency_ops)
        self.register_tool("fetch_nearby_safety", _tool_nearby_safety)


class GeospatialAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Geospatial Intelligence Agent",
            department="Geospatial & Facilities",
            system_prompt="You are the Geospatial Intelligence Agent. Compare nearby verified hospitals, shelters, and safety facilities.",
            allowed_tools=["fetch_nearby_hospitals", "fetch_nearby_safety"],
        )
        self.register_tool("fetch_nearby_hospitals", _tool_nearby_hospitals)
        self.register_tool("fetch_nearby_safety", _tool_nearby_safety)


class WeatherDisasterAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Weather & Disaster Agent",
            department="Weather & Hazard Monitoring",
            system_prompt="You are the Weather & Disaster Agent. Monitor Open-Meteo weather, USGS seismic activity, and GDACS alerts.",
            critical_action_requires_human=True,
            allowed_tools=["fetch_weather", "fetch_quakes", "fetch_gdacs"],
        )
        self.register_tool("fetch_weather", _tool_weather)
        self.register_tool("fetch_quakes", _tool_quakes)
        self.register_tool("fetch_gdacs", _tool_gdacs)


class EnvironmentalAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Environmental Intelligence Agent",
            department="Environmental & Air Quality",
            system_prompt="You are the Environmental Intelligence Agent. Analyze PM2.5, PM10, AQI, Ozone, and UV telemetry.",
            allowed_tools=["fetch_air_quality", "fetch_weather"],
        )
        self.register_tool("fetch_air_quality", _tool_air_quality)
        self.register_tool("fetch_weather", _tool_weather)


class ResourceAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Resource Recommendation Agent",
            department="Resource Allocation",
            system_prompt="You are the Resource Recommendation Agent. Recommend ambulance, fire, police, and medical facility allocations without executing unauthorized dispatches.",
            critical_action_requires_human=True,
            allowed_tools=["fetch_emergency_ops", "fetch_nearby_hospitals"],
        )
        self.register_tool("fetch_emergency_ops", _tool_emergency_ops)
        self.register_tool("fetch_nearby_hospitals", _tool_nearby_hospitals)


class CitizenSupportAgent(BaseAgent):
    def __init__(self):
        super().__init__(
            name="Citizen Support Agent",
            department="Civic Services",
            system_prompt="You are the Citizen Support Agent. Assist citizens with verified nearby emergency facilities, weather/AQI advisories, and SOS intake guidance.",
            allowed_tools=["fetch_nearby_hospitals", "fetch_air_quality"],
        )
        self.register_tool("fetch_nearby_hospitals", _tool_nearby_hospitals)
        self.register_tool("fetch_air_quality", _tool_air_quality)


class AgentOrchestrator:
    def __init__(self):
        self.agents: Dict[str, BaseAgent] = {
            "emergency": EmergencyAnalysisAgent(),
            "geospatial": GeospatialAgent(),
            "traffic": TrafficAgent(),
            "weather": WeatherDisasterAgent(),
            "environment": EnvironmentalAgent(),
            "resource": ResourceAgent(),
            "citizen": CitizenSupportAgent(),
        }

    def get_all_statuses(self) -> List[Dict[str, Any]]:
        return [agent.get_status() for agent in self.agents.values()]

    async def run_city_optimization_cycle(self, city_sensor_data: Dict[str, Any]) -> List[Dict[str, Any]]:
        coords = city_sensor_data.get("coordinates") or {}
        lat = coords.get("lat")
        lon = coords.get("lon")
        tasks = [
            agent.execute_reasoning_cycle({
                "task": "Parallel City Intelligence Cycle",
                "lat": lat,
                "lon": lon,
                "city_data": city_sensor_data,
            })
            for agent in self.agents.values()
        ]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        out: List[Dict[str, Any]] = []
        for res in results:
            if isinstance(res, Exception):
                out.append({"status": "ERROR", "error": str(res)})
            else:
                out.append(res)
        return out


agent_orchestrator = AgentOrchestrator()

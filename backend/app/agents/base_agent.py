import json
import logging
import time
from collections import deque
from typing import Any, Awaitable, Callable, Deque, Dict, List, Optional

from app.core.ai_gateway import ai_gateway
from app.core.event_bus import event_bus
from app.core.security import human_approval_manager
from app.services.memory_service import memory_service

logger = logging.getLogger("BaseAgent")


class BaseAgent:
    def __init__(
        self,
        name: str,
        department: str,
        system_prompt: str,
        critical_action_requires_human: bool = False,
        allowed_tools: Optional[List[str]] = None,
    ):
        self.name = name
        self.department = department
        self.system_prompt = system_prompt
        self.critical_action_requires_human = critical_action_requires_human
        self.allowed_tools = set(allowed_tools or [])

        self.status = "ONLINE"
        self.health_score = 100
        self.tasks_completed = 0
        self.memory: Deque[Dict[str, Any]] = deque(maxlen=50)
        self.execution_logs: Deque[Dict[str, Any]] = deque(maxlen=100)
        self.tools: Dict[str, Callable[..., Awaitable[Any]]] = {}

    def register_tool(self, tool_name: str, tool_func: Callable[..., Awaitable[Any]]):
        if self.allowed_tools and tool_name not in self.allowed_tools:
            raise PermissionError(f"Agent '{self.name}' is not permitted to register tool '{tool_name}'")
        self.tools[tool_name] = tool_func

    def log(self, level: str, message: str, details: Optional[Dict[str, Any]] = None):
        self.execution_logs.append({
            "timestamp": time.strftime("%H:%M:%S"),
            "agent": self.name,
            "department": self.department,
            "level": level,
            "message": message,
            "details": details or {},
        })

    async def execute_reasoning_cycle(self, input_context: Dict[str, Any]) -> Dict[str, Any]:
        task_name = str(input_context.get("task", "Routine Optimization"))
        self.log("INFO", f"Starting reasoning cycle: {task_name}")

        # 1. RAG: retrieve relevant past incidents from persistent DB
        rag_hits = await memory_service.search_memory(self.department.split("&")[0].strip(), limit=3)

        # 2. Run permitted tools if coordinates are available
        tool_outputs: Dict[str, Any] = {}
        lat = input_context.get("lat")
        lon = input_context.get("lon")
        for tool_name, tool_fn in self.tools.items():
            try:
                tool_outputs[tool_name] = await tool_fn(lat=lat, lon=lon, context=input_context)
            except Exception as e:
                self.log("WARNING", f"Tool {tool_name} failed: {e}")

        # 3. Structured JSON reasoning via AI Gateway
        recent_mem = list(self.memory)[-3:]
        prompt = (
            f"Agent: {self.name} ({self.department})\n"
            f"Task: {task_name}\n"
            f"Context: {json.dumps(input_context, default=str)[:1500]}\n"
            f"Tool Telemetry: {json.dumps(tool_outputs, default=str)[:1500]}\n"
            f"Historical Incidents (RAG): {json.dumps(rag_hits, default=str)[:800]}\n"
            f"Recent Agent Memory: {json.dumps(recent_mem, default=str)[:600]}\n\n"
            "Return ONLY a JSON object with keys: "
            "assessment (string), recommended_actions (array of strings), "
            "risk_level (LOW|MODERATE|HIGH|CRITICAL), requires_human_approval (boolean), confidence (0.0-1.0). "
            "Never invent facilities or claim an action was dispatched without approval."
        )

        ai_res = await ai_gateway.generate_response(
            prompt=prompt,
            system_prompt=self.system_prompt,
            json_mode=True,
        )

        parsed: Dict[str, Any]
        try:
            parsed = json.loads(ai_res["content"])
        except Exception:
            parsed = {
                "assessment": ai_res["content"],
                "recommended_actions": [],
                "risk_level": "MODERATE",
                "requires_human_approval": False,
                "confidence": 0.5,
            }

        decision_text = parsed.get("assessment", str(ai_res["content"]))
        requires_human = bool(
            self.critical_action_requires_human
            and (
                parsed.get("requires_human_approval")
                or parsed.get("risk_level") in ("HIGH", "CRITICAL")
            )
        )

        approval_req = None
        if requires_human:
            approval_req = await human_approval_manager.request_approval(
                agent_name=self.name,
                action=f"{self.department} Directive: {task_name[:80]}",
                reason=decision_text,
                risk_level=parsed.get("risk_level", "HIGH"),
                payload={"recommended_actions": parsed.get("recommended_actions", [])},
            )
            self.log("WARNING", f"Paused for human operator approval: {approval_req['id']}")
        else:
            self.tasks_completed += 1

        self.memory.append({
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "task": task_name,
            "assessment": decision_text[:300],
            "risk_level": parsed.get("risk_level", "MODERATE"),
            "provider": ai_res.get("provider"),
        })

        await event_bus.broadcast_event(
            event_type="AGENT_DECISION",
            source=self.name,
            severity="WARNING" if requires_human else "INFO",
            data={
                "department": self.department,
                "decision": decision_text,
                "structured": parsed,
                "requires_human": requires_human,
                "approval_id": approval_req["id"] if approval_req else None,
                "ai_telemetry": {
                    "provider": ai_res.get("provider"),
                    "latency": ai_res.get("latency_sec"),
                    "tokens": ai_res.get("tokens"),
                },
            },
        )

        return {
            "agent": self.name,
            "department": self.department,
            "status": "AWAITING_APPROVAL" if requires_human else "ANALYZED",
            "decision": decision_text,
            "structured": parsed,
            "requires_human_approval": requires_human,
            "approval_req": approval_req,
        }

    def get_status(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "department": self.department,
            "status": self.status,
            "health_score": self.health_score,
            "tasks_completed": self.tasks_completed,
            "recent_logs": list(self.execution_logs)[-10:],
            "tools_count": len(self.tools),
            "tools": sorted(self.tools.keys()),
            "critical_action_requires_human": self.critical_action_requires_human,
        }

import json
import logging
import time
from typing import Any, Dict, List, Optional

import httpx
from app.config import settings

logger = logging.getLogger("AIGateway")


class AIGateway:
    def __init__(self):
        self.groq_api_key = settings.GROQ_API_KEY
        self.gemini_api_key = settings.GEMINI_API_KEY
        self.openai_api_key = settings.OPENAI_API_KEY

        self.total_tokens_used = 0
        self.total_calls = 0
        self.total_cost_usd = 0.0
        self.request_logs: List[Dict[str, Any]] = []

    async def generate_response(
        self,
        prompt: str,
        system_prompt: str = "You are an AI Smart City Intelligence Agent. Never fabricate real-world facilities, metrics, or dispatches.",
        provider_preference: str = "groq",
        temperature: float = 0.2,
        json_mode: bool = False,
    ) -> Dict[str, Any]:
        start_time = time.time()
        self.total_calls += 1

        providers = [provider_preference, "groq", "gemini", "openai"]
        unique_providers: List[str] = []
        for p in providers:
            if p and p not in unique_providers:
                unique_providers.append(p)

        last_error: Optional[str] = None
        for provider in unique_providers:
            try:
                if provider == "groq" and self.groq_api_key:
                    res = await self._call_groq(prompt, system_prompt, temperature, json_mode)
                    elapsed = round(time.time() - start_time, 3)
                    self._record_telemetry("groq", res["model"], res["tokens"], res["cost"], elapsed, True)
                    return {**res, "provider": "groq", "latency_sec": elapsed, "status": "LIVE"}
                if provider == "gemini" and self.gemini_api_key:
                    res = await self._call_gemini(prompt, system_prompt, temperature, json_mode)
                    elapsed = round(time.time() - start_time, 3)
                    self._record_telemetry("gemini", res["model"], res["tokens"], res["cost"], elapsed, True)
                    return {**res, "provider": "gemini", "latency_sec": elapsed, "status": "LIVE"}
                if provider == "openai" and self.openai_api_key:
                    res = await self._call_openai(prompt, system_prompt, temperature, json_mode)
                    elapsed = round(time.time() - start_time, 3)
                    self._record_telemetry("openai", res["model"], res["tokens"], res["cost"], elapsed, True)
                    return {**res, "provider": "openai", "latency_sec": elapsed, "status": "LIVE"}
            except Exception as e:
                logger.warning(f"AI Gateway provider {provider} failed: {e}")
                last_error = str(e)

        elapsed = round(time.time() - start_time, 3)
        fallback_content = self._honest_fallback(prompt, json_mode, last_error)
        tokens = len(prompt.split()) + len(fallback_content.split())
        self._record_telemetry("deterministic_fallback", "grounded_summary_v2", tokens, 0.0, elapsed, False)
        return {
            "content": fallback_content,
            "provider": "deterministic_fallback",
            "model": "grounded_summary_v2",
            "latency_sec": elapsed,
            "tokens": tokens,
            "cost": 0.0,
            "status": "UNAVAILABLE",
            "note": last_error or "No LLM API key configured (GROQ_API_KEY / GEMINI_API_KEY / OPENAI_API_KEY).",
        }

    async def _call_groq(self, prompt: str, system_prompt: str, temperature: float, json_mode: bool) -> Dict[str, Any]:
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers = {"Authorization": f"Bearer {self.groq_api_key}", "Content-Type": "application/json"}
        payload: Dict[str, Any] = {
            "model": "llama-3.3-70b-versatile",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            "temperature": temperature,
            "max_tokens": 1024,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}

        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code != 200:
                raise RuntimeError(f"Groq HTTP {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            tokens = data.get("usage", {}).get("total_tokens", len(content.split()))
            cost = (tokens / 1000.0) * 0.0006
            return {"content": content, "model": "llama-3.3-70b-versatile", "tokens": tokens, "cost": round(cost, 6)}

    async def _call_gemini(self, prompt: str, system_prompt: str, temperature: float, json_mode: bool) -> Dict[str, Any]:
        model = "gemini-2.5-flash"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.gemini_api_key}"
        gen_cfg: Dict[str, Any] = {"temperature": temperature, "maxOutputTokens": 1024}
        if json_mode:
            gen_cfg["responseMimeType"] = "application/json"

        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": gen_cfg,
        }
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code != 200:
                raise RuntimeError(f"Gemini HTTP {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            content = data["candidates"][0]["content"]["parts"][0]["text"]
            usage = data.get("usageMetadata", {})
            tokens = usage.get("totalTokenCount", len(prompt.split()) + len(content.split()))
            cost = (tokens / 1000.0) * 0.00015
            return {"content": content, "model": model, "tokens": tokens, "cost": round(cost, 6)}

    async def _call_openai(self, prompt: str, system_prompt: str, temperature: float, json_mode: bool) -> Dict[str, Any]:
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {self.openai_api_key}", "Content-Type": "application/json"}
        payload: Dict[str, Any] = {
            "model": "gpt-4o-mini",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            "temperature": temperature,
            "max_tokens": 1024,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code != 200:
                raise RuntimeError(f"OpenAI HTTP {resp.status_code}: {resp.text[:200]}")
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            tokens = data.get("usage", {}).get("total_tokens", len(content.split()))
            cost = (tokens / 1000.0) * 0.0003
            return {"content": content, "model": "gpt-4o-mini", "tokens": tokens, "cost": round(cost, 6)}

    @staticmethod
    def _honest_fallback(prompt: str, json_mode: bool, error: Optional[str]) -> str:
        msg = (
            "LLM reasoning is currently unavailable"
            + (f" ({error})" if error else " (no API key configured)")
            + ". Displaying verified telemetry and geospatial tool results only."
        )
        if json_mode:
            return json.dumps({
                "assessment": msg,
                "recommended_actions": ["Review verified telemetry cards", "Escalate to human operator if urgent"],
                "risk_level": "MODERATE",
                "requires_human_approval": False,
                "confidence": 0.0,
            })
        return msg

    def _record_telemetry(self, provider: str, model: str, tokens: int, cost: float, latency: float, success: bool):
        self.total_tokens_used += tokens
        self.total_cost_usd += cost
        self.request_logs.append({
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "provider": provider,
            "model": model,
            "tokens": tokens,
            "cost_usd": round(cost, 6),
            "latency_sec": latency,
            "success": success,
        })
        if len(self.request_logs) > 200:
            self.request_logs.pop(0)

    def get_telemetry(self) -> Dict[str, Any]:
        return {
            "total_calls": self.total_calls,
            "total_tokens_used": self.total_tokens_used,
            "total_cost_usd": round(self.total_cost_usd, 5),
            "recent_logs": self.request_logs[-30:],
            "providers": [
                {
                    "provider": "groq",
                    "model": "llama-3.3-70b-versatile",
                    "configured": bool(self.groq_api_key),
                    "status": "CONFIGURED" if self.groq_api_key else "UNCONFIGURED",
                },
                {
                    "provider": "gemini",
                    "model": "gemini-2.5-flash",
                    "configured": bool(self.gemini_api_key),
                    "status": "CONFIGURED" if self.gemini_api_key else "UNCONFIGURED",
                },
                {
                    "provider": "openai",
                    "model": "gpt-4o-mini",
                    "configured": bool(self.openai_api_key),
                    "status": "CONFIGURED" if self.openai_api_key else "UNCONFIGURED",
                },
            ],
        }


ai_gateway = AIGateway()

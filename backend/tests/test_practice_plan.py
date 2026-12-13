"""FR-15 personalized training schedule."""
import asyncio

from app.services.llm import FakeLLMProvider
from app.services.practice_plan import generate


def test_fr_15_accepts_supported_schedule_only():
    provider = FakeLLMProvider()
    facts = {"priorities": [{"area": "tactics"}, {"area": "middle"}]}
    days = [{"area": area, "exercise": "compare"} for area in
            ["tactics", "middle", "tactics", "middle", "tactics", "middle", "tactics"]]
    for candidate, expected in [(days, days), (days[:2], []),
                                (days[:6]+[dict(days[0], exercise="Qxh7")], []),
                                ([days[0]]*7, []), (days[:6]+[dict(days[0], area="end")], [])]:
        provider.set_responses([{"content": {"days": candidate}}])
        assert asyncio.run(generate(provider, facts)) == expected


def test_fr_15_timeout_leaves_local_plan_available(monkeypatch):
    async def immediate(_):
        return None

    monkeypatch.setattr(asyncio, "sleep", immediate)
    provider = FakeLLMProvider()
    provider.timeout_next()
    assert asyncio.run(generate(provider, {"priorities": [{"area": "lead"}]})) == []

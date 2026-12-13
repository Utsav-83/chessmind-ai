"""Select exercises for verified priorities. No model-generated chess facts."""
import asyncio
import json
import sys

from app.services.llm import LLMProvider, create_llm_provider

EXERCISES = {
    "compare": "Compare two decisions and explain your preference.",
    "recall": "Recall a previous decision without looking at the answer.",
    "reflect": "Identify one habit to change in the next game.",
    "apply": "Play a practice game and check if you applied the habit.",
}


async def generate(provider: LLMProvider, facts: dict) -> list[dict]:
    areas = [p["area"] for p in facts["priorities"]]
    if not areas:
        return []
    item = {"type": "object", "additionalProperties": False, "required": ["area", "exercise"],
            "properties": {"area": {"type": "string", "enum": areas},
                           "exercise": {"type": "string", "enum": list(EXERCISES)}}}
    schema = {"type": "object", "additionalProperties": False, "required": ["days"],
              "properties": {"days": {"type": "array", "items": item}}}
    messages = [
        {"role": "system", "content": "Design seven days of chess practice, one exercise per day. "
         "Cover every listed priority. Begin with the first priority and revisit it most often. "
         "Use spaced repetition and vary exercises to suit the observed style and error rates. "
         "Exercise definitions: " + json.dumps(EXERCISES)},
        {"role": "user", "content": json.dumps(facts)},
    ]
    try:
        response = await provider.generate_structured(messages, schema, timeout_seconds=12)
        days = response.content["days"]
        if not isinstance(days, list) or len(days) != 7:
            return []
        if any(set(day) != {"area", "exercise"} or day["exercise"] not in EXERCISES for day in days):
            return []
        order = [day["area"] for day in days]
        if set(order) != set(areas) or order[0] != areas[0]:
            return []
        if any(order.count(area) > order.count(areas[0]) for area in areas):
            return []
        return days
    except Exception:
        # Provider errors and invalid responses must not displace the offline schedule.
        return []


if __name__ == "__main__":
    try:
        schedule = asyncio.run(generate(create_llm_provider(), json.load(sys.stdin)))
    except Exception:
        schedule = []
    print(json.dumps(schedule))

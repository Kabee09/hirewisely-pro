"""
Phase 3 — LLM Question Generator
Parses a job description and generates interview Q&A pairs with
difficulty levels, domain tags, and follow-up prompts.
Supports OpenAI (primary) and Gemini (fallback).
"""
import json, re
from dataclasses import dataclass
from typing import Optional
from app.core.config import settings


@dataclass
class GeneratedQuestion:
    text: str
    expected_answer: str
    difficulty: str          # easy | medium | hard
    domain_tag: str
    follow_up: Optional[str] = None   # bonus follow-up question


SYSTEM_PROMPT = """You are a senior technical interviewer creating questions for a campus hiring drive.
Your questions must:
- Be practical and scenario-based, not just theoretical
- Include a thorough model answer (4-6 sentences)
- Cover a spread of difficulty: ~30% easy, 50% medium, 20% hard
- Have a short domain_tag (e.g. "python", "sql", "system-design", "os", "networking", "dsa", "ml")
- Optionally include a follow_up question to probe deeper

Return ONLY a raw JSON array. No markdown, no preamble. Schema per object:
{
  "question": "...",
  "expected_answer": "...",
  "difficulty": "easy|medium|hard",
  "domain_tag": "...",
  "follow_up": "..." or null
}"""


async def generate_questions_from_jd(
    jd_text: str,
    num_questions: int,
    domain: str,
) -> list[GeneratedQuestion]:
    """Try OpenAI first, then Gemini, then return fallback stubs."""
    if settings.OPENAI_API_KEY:
        try:
            return await _openai_generate(jd_text, num_questions, domain)
        except Exception as e:
            print(f"[QuestionGen] OpenAI failed: {e}")

    if settings.GEMINI_API_KEY:
        try:
            return await _gemini_generate(jd_text, num_questions, domain)
        except Exception as e:
            print(f"[QuestionGen] Gemini failed: {e}")

    return _fallback_questions(num_questions, domain)


async def _openai_generate(jd_text, num, domain) -> list[GeneratedQuestion]:
    import openai
    client = openai.AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
    user_msg = f"""Generate exactly {num} interview questions for a {domain} role.

Job Description:
{jd_text[:3000]}

Return a JSON array of {num} objects."""

    resp = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user",   "content": user_msg},
        ],
        temperature=0.7,
        max_tokens=4000,
    )
    raw = resp.choices[0].message.content
    return _parse_response(raw)


async def _gemini_generate(jd_text, num, domain) -> list[GeneratedQuestion]:
    import google.generativeai as genai
    genai.configure(api_key=settings.GEMINI_API_KEY)
    model = genai.GenerativeModel("gemini-1.5-flash")
    prompt = f"""{SYSTEM_PROMPT}

Generate exactly {num} interview questions for a {domain} role.
Job Description: {jd_text[:3000]}
Return ONLY a JSON array."""
    resp = await model.generate_content_async(prompt)
    return _parse_response(resp.text)


def _parse_response(raw: str) -> list[GeneratedQuestion]:
    # Strip any markdown fences
    clean = re.sub(r"```json|```", "", raw).strip()
    # Extract JSON array even if there's stray text
    match = re.search(r"\[.*\]", clean, re.DOTALL)
    if match:
        clean = match.group(0)
    data = json.loads(clean)
    return [
        GeneratedQuestion(
            text=q["question"],
            expected_answer=q.get("expected_answer", ""),
            difficulty=q.get("difficulty", "medium"),
            domain_tag=q.get("domain_tag", "general"),
            follow_up=q.get("follow_up"),
        )
        for q in data
    ]


def _fallback_questions(num: int, domain: str) -> list[GeneratedQuestion]:
    """Placeholder questions when no LLM key is configured."""
    templates = [
        ("Explain the core principles of {domain} with a real-world example.", "medium"),
        ("How would you debug a performance issue in a {domain} application?", "hard"),
        ("What are the key differences between synchronous and asynchronous processing?", "medium"),
        ("Describe a challenging {domain} project you've worked on and how you approached it.", "medium"),
        ("What best practices do you follow when writing production-grade {domain} code?", "easy"),
        ("How does memory management work in {domain} environments?", "hard"),
        ("Explain the CAP theorem and its relevance to distributed systems.", "hard"),
        ("What is the time complexity of binary search and when would you use it?", "easy"),
        ("Describe how you'd design a URL shortener at scale.", "hard"),
        ("What is the difference between unit and integration tests?", "easy"),
    ]
    result = []
    for i in range(num):
        t, diff = templates[i % len(templates)]
        result.append(GeneratedQuestion(
            text=t.replace("{domain}", domain),
            expected_answer=f"A strong answer would cover the key concepts of {domain}, "
                            "demonstrate practical experience, discuss trade-offs, "
                            "and reference real scenarios or examples.",
            difficulty=diff,
            domain_tag=domain,
        ))
    return result

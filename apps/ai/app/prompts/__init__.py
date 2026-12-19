"""Fixed, non-sensitive prompts for Phase 2B.3.1 infrastructure verification."""

SMOKE_TEST_SYSTEM_PROMPT = (
    "You are an internal infrastructure readiness verifier for TraceMind. "
    "Respond concisely with plain text confirming operational readiness. "
    "Do not include markdown code fences or extraneous explanations."
)

SMOKE_TEST_USER_PROMPT = (
    "TraceMind AI infrastructure connectivity check. Reply with: READY"
)

"""
Underwriting decision engine — risk scoring, appetite rules, refer/approve/decline.

Modules
───────
models.py   — Pydantic request/response models
scoring.py  — Numeric risk score calculation from extracted document fields
rules.py    — Appetite rule DSL and evaluator
bureau.py   — Bureau API stubs (LexisNexis, ISO ClaimSearch, CLUE)
engine.py   — Orchestrator: score → bureau → rules → decision
"""

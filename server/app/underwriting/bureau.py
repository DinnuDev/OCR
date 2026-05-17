"""
Bureau API stubs — LexisNexis, ISO ClaimSearch, CLUE.

In production, replace the stub bodies with real HTTP calls to the bureau APIs.
Each function returns a BureauHit.  The `raw` field carries the full API
response for audit purposes.

Configuration (env vars):
  LEXISNEXIS_API_URL / LEXISNEXIS_API_KEY
  ISO_CLAIMSEARCH_URL / ISO_CLAIMSEARCH_KEY
  CLUE_API_URL / CLUE_API_KEY
"""
from __future__ import annotations

import os
from typing import Any, Dict, Optional

from .models import BureauHit


def _bureau_enabled(service: str) -> bool:
    key_var = f"{service.upper()}_API_KEY"
    return bool(os.environ.get(key_var, "").strip())


async def lookup_lexisnexis(
    applicant_name: Optional[str],
    fields: Dict[str, Any],
) -> BureauHit:
    """Check LexisNexis for adverse media, sanctions, and identity verification.

    Stub: returns no-hit when API key is absent.
    """
    if not _bureau_enabled("lexisnexis"):
        return BureauHit(
            source="lexisnexis",
            hit=False,
            summary="LexisNexis lookup skipped — LEXISNEXIS_API_KEY not configured.",
        )

    # TODO: replace with real LexisNexis Instant ID / ThreatMetrix call.
    # Example endpoint: POST https://api.lexisnexis.com/v1/identity/verify
    return BureauHit(
        source="lexisnexis",
        hit=False,
        summary="LexisNexis: no adverse findings (stub).",
    )


async def lookup_iso_claimsearch(
    applicant_name: Optional[str],
    fields: Dict[str, Any],
) -> BureauHit:
    """Check ISO ClaimSearch for prior insurance claims.

    Stub: returns no-hit when API key is absent.
    """
    if not _bureau_enabled("iso_claimsearch"):
        return BureauHit(
            source="iso_claimsearch",
            hit=False,
            summary="ISO ClaimSearch lookup skipped — ISO_CLAIMSEARCH_API_KEY not configured.",
        )

    # TODO: replace with real ISO ClaimSearch SOAP/REST call.
    return BureauHit(
        source="iso_claimsearch",
        hit=False,
        summary="ISO ClaimSearch: no prior claims found (stub).",
    )


async def lookup_clue(
    applicant_name: Optional[str],
    fields: Dict[str, Any],
) -> BureauHit:
    """Check CLUE (Comprehensive Loss Underwriting Exchange) for property loss history.

    Stub: returns no-hit when API key is absent.
    """
    if not _bureau_enabled("clue"):
        return BureauHit(
            source="clue",
            hit=False,
            summary="CLUE lookup skipped — CLUE_API_KEY not configured.",
        )

    # TODO: replace with real LexisNexis CLUE Property call.
    return BureauHit(
        source="clue",
        hit=False,
        summary="CLUE: no loss history found (stub).",
    )


async def run_all_bureau_lookups(
    applicant_name: Optional[str],
    fields: Dict[str, Any],
) -> list[BureauHit]:
    """Run all bureau lookups in sequence and return results."""
    results = []
    for fn in (lookup_lexisnexis, lookup_iso_claimsearch, lookup_clue):
        results.append(await fn(applicant_name, fields))
    return results

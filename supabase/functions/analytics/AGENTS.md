# analytics
- Thin adapter only: session check, deal access under the caller's RLS, API key, 2 s timeout, one retry, timing row — no bond maths, so it moves to another host unchanged.
- Configuration only from ANALYTICS_BASE_URL and ANALYTICS_API_KEY; missing secrets return the same fallback as an outage.
- Never log or store request bodies (pre-pricing terms can be inside information): request id, outcome, status and milliseconds only.

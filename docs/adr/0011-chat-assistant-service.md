# 0011. Chat assistant as a separate Python service

- Status: Accepted
- Date: 2026-12-20

## Context

Customers ask the same things before ordering: what is available, what fits a budget, where we deliver. The
owner wants a chat that answers them from the website's data, and wants to choose the model provider and enter
the API keys in the admin panel. The tools for this (LangChain, LangGraph, LangSmith) are Python.

## Decision

- **A service of its own**, the `Mrittika_rag_agent` repository. It reads the menu from this API's public routes
  like any other client and has no database access.
- **The browser talks only to this API** (`POST /api/v1/chat`), which applies the limits, adds the model settings
  and calls the agent with a shared token (`CHATBOT_AGENT_URL`, `CHATBOT_AGENT_TOKEN`).
- **Keys live here, sealed.** `PUT /admin/chatbot` stores them with AES-256-GCM under `SETTINGS_ENCRYPTION_KEY` in
  a `SiteSetting` row outside the settings registry. They are sent to the agent with each request, never to a
  browser; the agent keeps none.
- **Prices do not come from the model.** The agent filters the live menu by budget, size and stock in code,
  and replaces any reply that quotes an amount missing from that data.
- **It works without a model.** With no key, over the daily budget, or while the provider is down, the agent
  answers from built-in rules.

## Consequences

- One more process to run and monitor. Without `CHATBOT_AGENT_URL` the website shows no chat and nothing else
  changes.
- Customers' messages go to the model provider the owner chose, and to LangSmith if its key is set. Neither
  this API nor the agent stores them.
- Losing `SETTINGS_ENCRYPTION_KEY` means entering the keys again.

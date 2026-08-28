#!/bin/bash
#Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
set -e
pnpm install --frozen-lockfile
pnpm --filter db push-force

#!/usr/bin/env bash
set -euo pipefail

REPO="${1:-mage-obsidian/storefront}"
REVIEWER_LOGIN="${2:-}"
RULESET_NAME="Protect master"

if [[ -n "$REVIEWER_LOGIN" ]]; then
    REVIEWER_ID="$(gh api "users/${REVIEWER_LOGIN}" --jq '.id')"
else
    REVIEWER_ID="$(gh api user --jq '.id')"
fi

gh api --method PATCH "repos/${REPO}" \
    -H "Accept: application/vnd.github+json" \
    --input - <<'JSON'
{
  "security_and_analysis": {
    "secret_scanning": {
      "status": "enabled"
    },
    "secret_scanning_push_protection": {
      "status": "enabled"
    }
  }
}
JSON

gh api --method PUT "repos/${REPO}/environments/release" \
    -H "Accept: application/vnd.github+json" \
    --input - <<JSON
{
  "wait_timer": 0,
  "prevent_self_review": false,
  "reviewers": [
    {
      "type": "User",
      "id": ${REVIEWER_ID}
    }
  ]
}
JSON

RULESET_PAYLOAD="$(cat <<JSON
{
  "name": "${RULESET_NAME}",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [
    {
      "actor_id": 5,
      "actor_type": "RepositoryRole",
      "bypass_mode": "always"
    }
  ],
  "conditions": {
    "ref_name": {
      "include": ["refs/heads/master"],
      "exclude": []
    }
  },
  "rules": [
    {
      "type": "deletion"
    },
    {
      "type": "non_fast_forward"
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "Monorepo consistency" },
          { "context": "PHP packages (PHP 8.3)" },
          { "context": "PHP packages (PHP 8.4)" },
          { "context": "PHP packages (PHP 8.5)" },
          { "context": "PHP static analysis" },
          { "context": "Island harnesses (Node 22)" },
          { "context": "Island harnesses (Node 24)" },
          { "context": "Vue TypeScript check" }
        ]
      }
    }
  ]
}
JSON
)"

EXISTING_RULESET_ID="$(gh api "repos/${REPO}/rulesets" --jq ".[] | select(.name == \"${RULESET_NAME}\") | .id" | head -n 1 || true)"

if [[ -n "$EXISTING_RULESET_ID" ]]; then
    printf '%s\n' "$RULESET_PAYLOAD" | gh api --method PUT "repos/${REPO}/rulesets/${EXISTING_RULESET_ID}" \
        -H "Accept: application/vnd.github+json" \
        --input -
else
    printf '%s\n' "$RULESET_PAYLOAD" | gh api --method POST "repos/${REPO}/rulesets" \
        -H "Accept: application/vnd.github+json" \
        --input -
fi

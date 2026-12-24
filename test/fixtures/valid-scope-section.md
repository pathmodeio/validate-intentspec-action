---
id: scope-section
status: draft
objective: Shoppers abandon a basket when an expired card empties it.
evidence:
  - type: metric
    excerpt: Checkout dashboard, basket loss after a card error
    anchors: ["constraint:1"]
---

# Keep the basket

## Outcomes

- A shopper with an expired card keeps the basket
  and can add another card

## Constraints

- Never charge a card
  unless the shopper confirms the amount
- Never store a card number

## Scope

**In scope:**
- Card payments

**Out of scope:**
- Invoices

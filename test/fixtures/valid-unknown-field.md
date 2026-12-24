---
id: "unknown-field"
status: "draft"
objective: "Analysts re-filter the weekly export by hand every Monday"
outcomes:
  - "The export contains only the filtered rows"
edgecases:
  - scenario: "Empty dataset"
    expectedBehavior: "Show a message and create no file"
x-team: "payments"
---

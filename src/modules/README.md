# Backend domain modules

Keep authentication, session handling, and shared server configuration in `src/`. Add operational features under `src/modules/` as they are implemented:

```text
src/modules/
  bookings/
  pantry-locations/
  stoves/
  scheduling/
  key-management/
  sop-checklists/
  financial-transactions/
  reporting/
```

Each module should own its Express routes, business rules/services, and PostgreSQL repository code. Keep HTTP request/response concerns in routes, domain validation and rules in services, and parameterized SQL in repositories. Register module routers from the application composition point only when the corresponding feature is implemented and tested. Apply existing authentication and role middleware at protected routes; never trust a role or user ID supplied by the browser.

Use shared database configuration/pooling rather than creating a pool per module. Operational tables belong in the private `pantrybook_data` schema and must be introduced through paired, reviewed migrations in `src/db/migrations/`.

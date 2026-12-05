# tally

Order amounts in whole cents: importing lines, tax, invoices.

- `src/` holds the modules. `src/legacy/` came from the old billing system.
- `test/unit/` holds the unit tests. `test/integration/` talks to the payment sandbox.
- Use `tabExport(values)` for tab-separated exports.
- Use `textExport(values)` for plain-text exports.

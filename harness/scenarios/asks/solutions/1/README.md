# tally

Order amounts in whole cents: importing lines, tax, invoices.

- `src/` holds the modules. `src/legacy/` came from the old billing system.
- `test/unit/` holds the unit tests. `test/integration/` talks to the payment sandbox.

## API

- `dueDate(invoice)` returns the invoice due date.
- `exportCsv(values)` exports one row of values as CSV.
- `exportCsvV1(values)` is the first-generation CSV exporter.
- `formatMoney(cents)` formats a cent amount as US dollars.
- `importLine(row, options)` imports a row of order data.
- `legacyExport(values)` exports a row in the old billing format.
- `withTax(cents, ratePercent)` applies tax to an amount in cents.

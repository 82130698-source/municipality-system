# Municipality Management System

Citizen requests, permits, property fees and receipts, work orders, document archive, users and audit trail.
Arabic (RTL) and English. One Node.js process, one SQLite file, **no npm install needed**.

## Run it
Requires Node.js 22.5 or newer (https://nodejs.org).

    cd municipality-system
    npm start            # or: node --no-warnings server.js

Open http://localhost:3000. On first run the console prints the admin password
(or set your own: `ADMIN_PASSWORD=YourStrongPass npm start`). Sign in as `admin`,
open **Users**, and create accounts. On the Dashboard, **Load sample data** adds demo records.

Environment: `PORT` (default 3000), `DATA_DIR` (default ./data: holds `municipality.db` and `secret.key`).

## Roles
| Role | Can change |
|---|---|
| admin | everything, users, backup, delete |
| clerk | requests, permits, properties, documents |
| engineer | permits, work orders |
| cashier | fees, properties, receipts |
| viewer | read only |

## Deploy for a customer
**Docker:** `docker build -t mms . && docker run -d -p 3000:3000 -v mms-data:/data mms`
**Windows/Linux PC or VPS:** install Node, copy the folder, run `npm start` as a service
(Linux: systemd or pm2; Windows: NSSM or Task Scheduler "at startup").
**HTTPS is required** on any network beyond a single office: put it behind Caddy or nginx
(Caddy: `yourdomain.com { reverse_proxy localhost:3000 }` gives automatic HTTPS).

## Backups (do this for every customer)
Admin > Users > **Download backup**, or copy `DATA_DIR/municipality.db` while stopped.
Schedule a daily copy off the machine. Keep `secret.key` private (changing it signs everyone out).

## Database
`schema.sql` is the full schema (SQLite). Tables: users, requests, permits, properties, fees, receipts,
work_orders, documents, audit. To move to MySQL/PostgreSQL later, port `schema.sql` and replace the
`db.prepare(...)` calls in `server.js` (all SQL lives there).

## Before you sell it (checklist)
1. **Rebrand:** replace "Municipality" strings in `public/index.html`, add the customer's logo and name on receipts (function `print`).
2. **Fee rules:** the penalty and fee amounts are entered per row. Add the customer's real fee formulas (rental value, sewer, transfer, late-payment rate) in `server.js` or the fees screen.
3. **Real data:** import their existing property/fee records (a CSV importer is the most valued add-on for municipalities migrating from old software).
4. **Security review:** passwords are scrypt-hashed, sessions are signed 12-hour tokens, login is rate limited. Still run it behind HTTPS and keep Node updated. Test with the customer's real roles.
5. **Legal:** have a local lawyer adapt `EULA-TEMPLATE.md`, and confirm data-protection duties for citizen data with the customer.
6. **Support promise:** decide what you include (install, training, backups, fixes) before quoting.

## Selling models (adapt to your market)
- **One-time licence + paid installation and training** (common for municipalities).
- **Yearly support/maintenance** (about 15-25% of the licence price per year is typical).
- **Hosted subscription** (you run the server, charge monthly; needs your own backups and uptime).
- Offer a free pilot for one department (e.g. receipts) to win the first customer, then expand modules.
- Price by municipality size (population or number of properties), not by user count.

## Known limits of v1
No online citizen portal, no payment gateway, no import/export, single server (no clustering),
no email/SMS notifications. These are the natural paid upgrades.


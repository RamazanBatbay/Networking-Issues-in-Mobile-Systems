import subprocess
import os
import re
import sys

def main():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    docs_dir = os.path.join(base_dir, "docs")
    html_path = os.path.join(docs_dir, "M1_Conceptual_Design_Report.html")
    pdf_path = os.path.join(docs_dir, "M1_Conceptual_Design_Report.pdf")

    html_content = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
    @page {
        size: A4;
        margin: 22mm 18mm 22mm 18mm;
        @bottom-right {
            content: "Page " counter(page);
            font-size: 9pt;
            color: #666;
        }
    }
    body {
        font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
        color: #1a1a1a;
        line-height: 1.5;
        font-size: 10.5pt;
        background: #fff;
        margin: 0;
        padding: 0;
    }
    @page wide {
        size: A4 landscape;
        margin: 18mm 22mm 18mm 22mm;
        @bottom-right {
            content: "Page " counter(page);
            font-size: 9pt;
            color: #666;
        }
    }
    .wide-page {
        page: wide;
    }
    @page :first {
        @bottom-right { content: none; }
    }
    .cover-page {
        page-break-after: always;
        height: 250mm;
        text-align: center;
    }
    .cover-university {
        display: inline-block;
        margin-top: 15mm;
        padding-bottom: 6px;
        border-bottom: 2px solid #1e3a8a;
        font-size: 14pt;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 1px;
        color: #1e3a8a;
    }
    .cover-subject {
        margin-top: 32mm;
    }
    .cover-course {
        font-size: 20pt;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: #1e3a8a;
        line-height: 1.2;
        margin: 0 0 14px 0;
    }
    .cover-project {
        font-size: 19pt;
        font-weight: 700;
        font-style: italic;
        color: #0f172a;
        margin: 0 0 12px 0;
    }
    .cover-part {
        font-size: 13pt;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 1px;
        color: #475569;
        margin: 0 0 10px 0;
    }
    .cover-milestone {
        font-size: 15pt;
        font-weight: 600;
        font-style: italic;
        color: #2563eb;
        margin: 0;
    }
    .cover-block {
        margin-top: 24mm;
    }
    .cover-label {
        font-size: 11pt;
        color: #475569;
        margin: 0 0 8px 0;
    }
    .cover-name {
        font-size: 13pt;
        font-weight: 700;
        color: #0f172a;
        margin: 0;
    }
    .cover-repo {
        margin-top: 24mm;
        font-size: 10.5pt;
        color: #0f172a;
    }
    .cover-repo a {
        color: #2563eb;
        text-decoration: none;
    }
    .page-break {
        page-break-before: always;
    }
    h1, h2, h3 {
        break-after: avoid;
    }
    tr, figure, .code-box, .alert-box {
        break-inside: avoid;
    }
    h1 {
        font-size: 18pt;
        font-weight: 800;
        color: #1e3a8a;
        border-bottom: 1.5px solid #cbd5e1;
        padding-bottom: 6px;
        margin-top: 30px;
        margin-bottom: 14px;
    }
    h2 {
        font-size: 13pt;
        font-weight: 700;
        color: #0f172a;
        margin-top: 22px;
        margin-bottom: 10px;
    }
    h3 {
        font-size: 11pt;
        font-weight: 600;
        color: #1e293b;
        margin-top: 16px;
        margin-bottom: 8px;
    }
    p {
        margin: 0 0 10px 0;
        text-align: justify;
    }
    table {
        width: 100%;
        border-collapse: collapse;
        margin: 14px 0 20px 0;
        font-size: 9pt;
    }
    th, td {
        border: 1px solid #cbd5e1;
        padding: 7px 10px;
        text-align: left;
        vertical-align: top;
    }
    th {
        background-color: #f1f5f9;
        color: #0f172a;
        font-weight: 700;
    }
    tr:nth-child(even) td {
        background-color: #f8fafc;
    }
    .badge {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 4px;
        font-size: 8pt;
        font-weight: 700;
    }
    .badge-high { background: #fee2e2; color: #991b1b; }
    .badge-med { background: #fef3c7; color: #92400e; }
    .badge-metric { background: #e0e7ff; color: #3730a3; font-family: monospace; }
    .alert-box {
        background: #f0fdf4;
        border-left: 4px solid #16a34a;
        border-radius: 4px;
        padding: 10px 14px;
        margin: 12px 0;
        font-size: 9.5pt;
    }
    .alert-warn {
        background: #fffbeb;
        border-left: 4px solid #d97706;
    }
    .code-box {
        background: #0f172a;
        color: #f8fafc;
        border-radius: 6px;
        padding: 12px 16px;
        font-family: Consolas, Monaco, 'Courier New', monospace;
        font-size: 8.5pt;
        line-height: 1.4;
        overflow-x: auto;
        margin: 12px 0;
    }
    figure {
        margin: 14px 0 18px 0;
        text-align: center;
    }
    figure svg {
        display: block;
        width: 100%;
        height: auto;
        margin: 0 auto;
    }
    figure svg p {
        margin: 0;
        text-align: center;
        line-height: normal;
    }
    figure.tall svg {
        max-height: 190mm;
    }
    figure.wide-fit svg {
        max-height: 130mm;
    }
    figcaption {
        margin-top: 8px;
        font-size: 9pt;
        font-style: italic;
        color: #475569;
    }
    .info-table td:first-child {
        width: 170px;
        font-weight: 600;
        color: #475569;
    }
    ul, ol {
        margin: 0 0 12px 0;
        padding-left: 20px;
    }
    li {
        margin-bottom: 4px;
    }
</style>
</head>
<body>

<!-- COVER PAGE -->
<div class="cover-page">
    <div class="cover-university">University of Economics and Human Sciences in Warsaw</div>

    <div class="cover-subject">
        <div class="cover-course">Networking Issues in Mobile Systems</div>
        <div class="cover-project">"Mobile Currency Exchange System (Project A)"</div>
        <div class="cover-part">Part 1 – Conceptual Design</div>
        <div class="cover-milestone">Milestone M1 Revision</div>
    </div>

    <div class="cover-block">
        <div class="cover-label">For</div>
        <div class="cover-name">Prof. Marcin Kacprowicz</div>
    </div>

    <div class="cover-block">
        <div class="cover-label">By</div>
        <div class="cover-name">Ramazan Batbay / 54813</div>
    </div>

    <div class="cover-repo">Git Repository: <a href="https://github.com/RamazanBatbay/Networking-Issues-in-Mobile-Systems">https://github.com/RamazanBatbay/Networking-Issues-in-Mobile-Systems</a></div>
</div>

<!-- SECTION 1 & 2 -->
<h1>1. General Information</h1>
<table class="info-table">
    <thead>
        <tr><th>Field</th><th>Details</th></tr>
    </thead>
    <tbody>
        <tr><td>Project Name</td><td>Mobile Currency Exchange System (Project A)</td></tr>
        <tr><td>Project Authors</td><td>Ramazan Batbay (Student ID: 54813)</td></tr>
        <tr><td>Field of Study</td><td>Computer Science</td></tr>
        <tr><td>Year / Semester</td><td>Academic Year 2026/2027, Semester 7</td></tr>
        <tr><td>Supervisor</td><td>Prof. Marcin Kacprowicz</td></tr>
        <tr><td>Submission Date</td><td>Week 04 – Milestone M1 Checkpoint</td></tr>
    </tbody>
</table>
<p>
This project document establishes the formal conceptual design, system modeling, database schema, REST API contract, and network resilience mechanisms for <strong>Project A: Mobile Currency Exchange System</strong> as part of the <em>Networking Issues in Mobile Systems</em> curriculum.
</p>
<p>
The core challenge in mobile distributed systems is the intrinsic unreliability of wireless links: cellular handover drops, unpredictable latency jitter, dead zones, and dropped response acknowledgments. This design details an authoritative architecture that guarantees strict financial data consistency and seamless user recovery under adverse conditions.
</p>

<h1>2. Project Description</h1>

<h2>2.1. Project Objective</h2>
<p>
The objective is to architect and deliver an integrated mobile-service-database application that enables users to securely authenticate, fund simulated multi-currency wallets (base currency PLN), inspect official current and historical exchange rates sourced from the <strong>National Bank of Poland (NBP) API</strong>, and execute foreign currency purchase and sale transactions (EUR, USD, GBP, CHF).
</p>
<p>
The application treats network degradation as a primary operating condition rather than an edge-case failure, implementing explicit detection of connection loss, strict request timeouts (5.0s), exponential backoff retries for safe reads, client-side idempotency generation, and server-side duplicate transaction deduplication.
</p>

<h2>2.2. Project Scope</h2>
<ul>
    <li><strong>Mobile Client Tier (React Native / Expo + TypeScript):</strong> Cross-platform UI interface, active network status observation (<code>@react-native-community/netinfo</code>), local SQLite/storage rate caching with freshness cues, UUIDv4 idempotency key generation, and offline action blocking.</li>
    <li><strong>Web Service Tier (Node.js + Express + TypeScript):</strong> Authoritative business logic, JWT authentication, NBP API rate proxying with in-memory caching, schema validation, and an Idempotency Middleware that intercepts repeated transactions to guarantee exact-once execution.</li>
    <li><strong>Authoritative Database Tier (Relational DB / SQLite / PostgreSQL):</strong> Transactional store maintaining <code>USERS</code>, <code>WALLETS</code>, <code>TRANSACTIONS</code>, and <code>IDEMPOTENCY_KEYS</code> with ACID isolation (<code>SERIALIZABLE</code>), primary/foreign key constraints, and check constraints preventing negative balances.</li>
    <li><strong>External Data Boundary:</strong> National Bank of Poland (NBP) Web API (<code>http://api.nbp.pl/</code>) providing Tables A and C official exchange rates.</li>
</ul>

<!-- SECTION 3 -->
<h1>3. System Requirements</h1>

<h2>3.1. Functional Requirements</h2>
<table>
    <thead>
        <tr>
            <th style="width: 50px;">ID</th>
            <th style="width: 170px;">Function Name</th>
            <th>Description & Acceptance Criteria</th>
            <th style="width: 70px;">Priority</th>
        </tr>
    </thead>
    <tbody>
        <tr>
            <td><strong>F1</strong></td>
            <td>User Registration</td>
            <td>New users create accounts with email, password, and full name. Server hashes password with BCrypt (cost factor 10) and initializes an empty PLN wallet. Duplicate email returns HTTP 409.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F2</strong></td>
            <td>User Authentication</td>
            <td>Users log in with email and password to receive a signed JWT token valid for 24 hours. Protected endpoints enforce Bearer authentication.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F3</strong></td>
            <td>Simulated Account Funding</td>
            <td>User tops up simulated virtual PLN balance via <code>POST /api/wallet/fund</code>. Funding is strictly virtual and identified as simulated in receipts and transaction logs.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F4</strong></td>
            <td>Fetch Live Rates (NBP)</td>
            <td>System fetches official rates from NBP API (Tables A & C). Server caches rates for 1 hour; mobile client caches for 15 minutes with explicit timestamp indicators.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F5</strong></td>
            <td>Historical Rates & Trends</td>
            <td>Users inspect historical rate trends (7-day / 30-day) for EUR, USD, GBP, CHF to evaluate market trajectories.</td>
            <td><span class="badge badge-med">Medium</span></td>
        </tr>
        <tr>
            <td><strong>F6</strong></td>
            <td>Currency Buy Operation</td>
            <td>User converts PLN into target currency at authoritative NBP rate. Deducts PLN, credits foreign currency atomically, and logs a permanent ledger record.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F7</strong></td>
            <td>Currency Sell Operation</td>
            <td>User converts held foreign currency back to PLN. Validates sufficient balance, deducts foreign currency, and credits PLN atomically.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F8</strong></td>
            <td>Wallet Balances Overview</td>
            <td>Displays real-time balances for all currencies (PLN, EUR, USD, GBP, CHF) alongside total estimated portfolio value in PLN.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F9</strong></td>
            <td>Transaction Audit Ledger</td>
            <td>Chronological audit history of all funding, buy, and sell actions with transaction IDs, applied rates, timestamps, and idempotency references.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
        <tr>
            <td><strong>F10</strong></td>
            <td>Offline Rate Inspection</td>
            <td>When device network is severed, users can browse the most recently cached NBP rates with a prominent visual freshness/cached cue.</td>
            <td><span class="badge badge-high">High</span></td>
        </tr>
    </tbody>
</table>

<h2>3.2. Non-Functional Requirements</h2>
<table>
    <thead>
        <tr>
            <th style="width: 50px;">ID</th>
            <th style="width: 170px;">Name</th>
            <th>Description</th>
            <th style="width: 120px;">Category</th>
            <th style="width: 150px;">Target Metric</th>
        </tr>
    </thead>
    <tbody>
        <tr>
            <td><strong>N1</strong></td>
            <td>Normal Response Time</td>
            <td>Rapid response under healthy 4G/5G/Wi-Fi wireless links.</td>
            <td>Performance</td>
            <td><span class="badge badge-metric">p95 &le; 2.0 s</span></td>
        </tr>
        <tr>
            <td><strong>N2</strong></td>
            <td>Client Request Timeout</td>
            <td>Strict client socket timeout to prevent indefinite UI freezing.</td>
            <td>Network Resiliency</td>
            <td><span class="badge badge-metric">Strictly 5.0 s</span></td>
        </tr>
        <tr>
            <td><strong>N3</strong></td>
            <td>Read Retry Policy</td>
            <td>Exponential backoff retry loops for safe read endpoints (<code>GET</code>).</td>
            <td>Network Resiliency</td>
            <td><span class="badge badge-metric">3 retries (1s, 2s, 4s)</span></td>
        </tr>
        <tr>
            <td><strong>N4</strong></td>
            <td>Write Duplicate Protection</td>
            <td>Deduplication engine using client UUIDv4 <code>X-Idempotency-Key</code>.</td>
            <td>Data Integrity</td>
            <td><span class="badge badge-metric">100% Deduplication</span></td>
        </tr>
        <tr>
            <td><strong>N5</strong></td>
            <td>Local Cache & Freshness</td>
            <td>Client rate cache TTL with visible observation timestamp.</td>
            <td>Offline Usability</td>
            <td><span class="badge badge-metric">TTL = 15 minutes</span></td>
        </tr>
        <tr>
            <td><strong>N6</strong></td>
            <td>Offline Detection Speed</td>
            <td>UI transitions to offline state upon disconnection.</td>
            <td>Mobile Awareness</td>
            <td><span class="badge badge-metric">&le; 1.0 s</span></td>
        </tr>
        <tr>
            <td><strong>N7</strong></td>
            <td>Reconnection Sync</td>
            <td>Automatic state reconciliation upon network restoration.</td>
            <td>Synchronization</td>
            <td><span class="badge badge-metric">&le; 3.0 s after online</span></td>
        </tr>
        <tr>
            <td><strong>N8</strong></td>
            <td>Security & Authorisation</td>
            <td>JWT session validation and BCrypt password encryption.</td>
            <td>Security</td>
            <td><span class="badge badge-metric">JWT + BCrypt (cost 10)</span></td>
        </tr>
    </tbody>
</table>

<h2>3.3. Safe Reads vs. Authoritative Writes & Offline Policy</h2>
<div class="alert-box">
    <strong>Safe Reads (Idempotent):</strong> Endpoints such as <code>GET /rates</code> and <code>GET /wallet/balances</code> do not modify server state. When dropped or timed out, the client safely retries them up to 3 times or falls back to local storage cache with a visual timestamp cue.
</div>
<div class="alert-box alert-warn">
    <strong>Authoritative Writes & Offline Decision:</strong> Financial operations (<code>POST /trade/buy</code>, <code>POST /trade/sell</code>, <code>POST /wallet/fund</code>) change authoritative balances. In accordance with course guidelines, <strong>data-changing write actions are BLOCKED while offline</strong>. Queuing trades offline introduces extreme exchange rate drift and slippage risks. The client disables submit buttons and displays an explicit offline dialog. The app <em>never claims success without authoritative server confirmation</em>.
</div>

<!-- SECTION 4 -->
<h1>4. UML Diagrams</h1>

<h2>4.1. Use Case Diagram</h2>
<p>
The use case model delineates user-facing interactions, backend services, external NBP data proxying, and core architectural rules (authentication, idempotency validation, cache inspection, and atomic database commits).
</p>
<figure class="tall" data-src="diagrams/use_case.svg">
{{svg:use_case}}
<figcaption>Figure 1. Use case diagram: the mobile user, use cases F1–F10 and the included system rules.</figcaption>
</figure>

<div class="wide-page" style="break-before: page;">
<h2>4.2. Class Diagram</h2>
<p>
The class diagram defines the structural organization of the client and service layers across the wireless network boundary. The <code>MobileApiClient</code> communicates with the <code>WebServiceRouter</code> over HTTP REST across the wireless segment; Figure 2 shows the mobile client tier and Figure 3 the web service tier.
</p>
<figure class="wide-fit" data-src="diagrams/class_diagram_client.svg">
{{svg:class_diagram_client}}
<figcaption>Figure 2. Class diagram: mobile client tier.</figcaption>
</figure>
</div>

<div class="wide-page" style="break-before: page;">
<figure data-src="diagrams/class_diagram_service.svg">
{{svg:class_diagram_service}}
<figcaption>Figure 3. Class diagram: web service tier.</figcaption>
</figure>
</div>

<!-- SECTION 5 -->

<div class="wide-page" style="break-before: page;">
<h1>5. Database Design</h1>

<h2>5.1. Entity-Relationship Diagram (ERD)</h2>
<p>
The database enforces strict third normal form (3NF) relational design with foreign key constraints, uniqueness rules, and check constraints to prevent race conditions or balance corruption.
</p>
<figure data-src="diagrams/erd.svg">
{{svg:erd}}
<figcaption>Figure 4. Entity-relationship diagram: USERS, WALLETS, TRANSACTIONS and IDEMPOTENCY_KEYS.</figcaption>
</figure>
</div>

<h2>5.2. Data Dictionary & Table Definitions</h2>

<h3>Table 1: <code>USERS</code></h3>
<table>
    <thead>
        <tr><th>Column</th><th>Data Type</th><th>Constraints</th><th>Description</th></tr>
    </thead>
    <tbody>
        <tr><td><code>id</code></td><td>INTEGER</td><td>PRIMARY KEY, AUTOINCREMENT</td><td>Unique internal user identifier</td></tr>
        <tr><td><code>email</code></td><td>VARCHAR(255)</td><td>UNIQUE, NOT NULL</td><td>User login and contact email</td></tr>
        <tr><td><code>password_hash</code></td><td>VARCHAR(255)</td><td>NOT NULL</td><td>BCrypt hashed password (cost factor 10)</td></tr>
        <tr><td><code>full_name</code></td><td>VARCHAR(255)</td><td>NOT NULL</td><td>Legal / display name of user</td></tr>
        <tr><td><code>created_at</code></td><td>TIMESTAMP</td><td>DEFAULT CURRENT_TIMESTAMP</td><td>Account registration timestamp</td></tr>
        <tr><td><code>updated_at</code></td><td>TIMESTAMP</td><td>DEFAULT CURRENT_TIMESTAMP</td><td>Profile modification timestamp</td></tr>
    </tbody>
</table>

<h3>Table 2: <code>WALLETS</code></h3>
<table>
    <thead>
        <tr><th>Column</th><th>Data Type</th><th>Constraints</th><th>Description</th></tr>
    </thead>
    <tbody>
        <tr><td><code>id</code></td><td>INTEGER</td><td>PRIMARY KEY, AUTOINCREMENT</td><td>Unique wallet record ID</td></tr>
        <tr><td><code>user_id</code></td><td>INTEGER</td><td>FOREIGN KEY -> USERS(id) ON DELETE CASCADE</td><td>Owning user ID</td></tr>
        <tr><td><code>currency_code</code></td><td>VARCHAR(3)</td><td>NOT NULL (PLN, EUR, USD, GBP, CHF)</td><td>ISO 4217 3-letter currency code</td></tr>
        <tr><td><code>balance</code></td><td>NUMERIC(14, 4)</td><td>NOT NULL, CHECK (balance >= 0)</td><td>Authoritative balance (strictly non-negative)</td></tr>
        <tr><td><code>updated_at</code></td><td>TIMESTAMP</td><td>DEFAULT CURRENT_TIMESTAMP</td><td>Last balance update timestamp</td></tr>
    </tbody>
</table>

<h3>Table 3: <code>TRANSACTIONS</code></h3>
<table>
    <thead>
        <tr><th>Column</th><th>Data Type</th><th>Constraints</th><th>Description</th></tr>
    </thead>
    <tbody>
        <tr><td><code>id</code></td><td>INTEGER</td><td>PRIMARY KEY, AUTOINCREMENT</td><td>Authoritative ledger transaction ID</td></tr>
        <tr><td><code>user_id</code></td><td>INTEGER</td><td>FOREIGN KEY -> USERS(id) ON DELETE CASCADE</td><td>Initiating user ID</td></tr>
        <tr><td><code>transaction_type</code></td><td>VARCHAR(10)</td><td>NOT NULL, CHECK (type IN ('FUND','BUY','SELL'))</td><td>Nature of transaction</td></tr>
        <tr><td><code>source_currency</code></td><td>VARCHAR(3)</td><td>NOT NULL</td><td>Debited currency code</td></tr>
        <tr><td><code>source_amount</code></td><td>NUMERIC(14, 4)</td><td>NOT NULL, CHECK (amount > 0)</td><td>Total amount debited</td></tr>
        <tr><td><code>target_currency</code></td><td>VARCHAR(3)</td><td>NOT NULL</td><td>Credited currency code</td></tr>
        <tr><td><code>target_amount</code></td><td>NUMERIC(14, 4)</td><td>NOT NULL, CHECK (amount > 0)</td><td>Total amount credited</td></tr>
        <tr><td><code>exchange_rate</code></td><td>NUMERIC(10, 6)</td><td>NOT NULL</td><td>Authoritative NBP rate applied</td></tr>
        <tr><td><code>idempotency_key</code></td><td>VARCHAR(64)</td><td>UNIQUE, FOREIGN KEY -> IDEMPOTENCY_KEYS(key)</td><td>Client operation token</td></tr>
        <tr><td><code>executed_at</code></td><td>TIMESTAMP</td><td>DEFAULT CURRENT_TIMESTAMP</td><td>Server transaction commit time</td></tr>
    </tbody>
</table>

<h3>Table 4: <code>IDEMPOTENCY_KEYS</code></h3>
<table>
    <thead>
        <tr><th>Column</th><th>Data Type</th><th>Constraints</th><th>Description</th></tr>
    </thead>
    <tbody>
        <tr><td><code>key</code></td><td>VARCHAR(64)</td><td>PRIMARY KEY</td><td>Client-generated UUIDv4 token</td></tr>
        <tr><td><code>user_id</code></td><td>INTEGER</td><td>FOREIGN KEY -> USERS(id)</td><td>User who generated the key</td></tr>
        <tr><td><code>request_path</code></td><td>VARCHAR(255)</td><td>NOT NULL</td><td>Endpoint targeted (e.g. <code>/api/trade/buy</code>)</td></tr>
        <tr><td><code>request_hash</code></td><td>VARCHAR(64)</td><td>NOT NULL</td><td>SHA-256 payload checksum for mismatch detection</td></tr>
        <tr><td><code>status_code</code></td><td>INTEGER</td><td>NOT NULL</td><td>Committed HTTP response code (200, 400)</td></tr>
        <tr><td><code>response_body</code></td><td>TEXT</td><td>NOT NULL</td><td>Exact JSON response body cached for replay</td></tr>
        <tr><td><code>created_at</code></td><td>TIMESTAMP</td><td>DEFAULT CURRENT_TIMESTAMP</td><td>First processing timestamp</td></tr>
        <tr><td><code>expires_at</code></td><td>TIMESTAMP</td><td>NOT NULL</td><td>24-hour expiration timestamp</td></tr>
    </tbody>
</table>

<!-- SECTION 6 -->
<h1>6. System Architecture</h1>

<h2>6.1. Architecture Overview & Communication Path</h2>
<figure class="tall" data-src="diagrams/architecture_overview.svg">
{{svg:architecture_overview}}
<figcaption>Figure 5. System architecture and logical data flow across the wireless segment.</figcaption>
</figure>

<h2>6.2. Authoritative Decision Marker</h2>
<div class="alert-box">
    <strong>Authoritative Marker:</strong> The <strong>Server-Side Database & Trade Execution Service</strong> is the sole authoritative decider of operation success. The mobile client is an untrusted node and never deducts funds optimistically. An action is confirmed only upon receiving an authoritative HTTP 200 receipt or by discovering the outcome via idempotency lookup after reconnection.
</div>

<h2>6.3. Sequence Flows</h2>

<h3>Flow A: Safe Read (Rate Fetching with Cache Fallback)</h3>
<ol>
    <li>Mobile App requests <code>GET /api/rates/latest</code> with Bearer JWT.</li>
    <li>Server inspects in-memory cache. If fresh (< 1h), returns rates immediately (< 50ms). If expired, queries NBP API, refreshes cache, and responds with HTTP 200 + server timestamp.</li>
    <li>Mobile Client saves rates to local storage and updates UI with a green <em>"Live NBP Rates"</em> badge.</li>
    <li>If offline or network drops, Mobile HTTP client catches error, loads rates from local storage, and displays an amber <em>"Offline — Rates cached at HH:mm:ss"</em> warning.</li>
</ol>

<h3>Flow B: Authoritative Write (Currency Purchase with Idempotency Protection)</h3>
<ol>
    <li>User enters purchase amount (e.g., 100 EUR) and taps "Buy EUR".</li>
    <li>Client disables button, starts 5.0s timer, generates UUIDv4 <code>X-Idempotency-Key: K1</code>, and sends <code>POST /api/trade/buy</code>.</li>
    <li>Server <code>IdempotencyMiddleware</code> queries DB. If <code>K1</code> exists, it immediately replays stored response.</li>
    <li>If <code>K1</code> is new, <code>TradeService</code> initiates an ACID transaction: verifies PLN balance, deducts 435.55 PLN, credits 100 EUR, writes to <code>TRANSACTIONS</code>, stores response in <code>IDEMPOTENCY_KEYS</code>, and commits.</li>
    <li>Server returns HTTP 200 OK + Trade Receipt JSON. Client cancels timer, updates local balance display, and shows success modal.</li>
</ol>

<h3>Flow C: Interrupted Action & Authoritative Outcome Discovery</h3>
<ol>
    <li>Client sends <code>POST /api/trade/buy</code> with <code>Key: K2</code>. Server executes trade and commits to DB.</li>
    <li><strong>Wireless connection drops before HTTP 200 response reaches mobile device!</strong></li>
    <li>Client socket timer expires at 5.0s. Client records intent locally as <code>PENDING_VERIFICATION</code> with key <code>K2</code>.</li>
    <li>Upon network restoration, <code>NetworkObserver</code> triggers sync: Client re-submits <code>POST /api/trade/buy</code> with <strong>identical key <code>K2</code></strong>.</li>
    <li>Server identifies <code>K2</code> in <code>IDEMPOTENCY_KEYS</code>. It <strong>skips trade execution</strong> (zero double charge!) and returns the stored 200 OK receipt.</li>
    <li>Client reconciles wallet store with receipt and notifies user: <em>"Transaction confirmed: 100 EUR purchased."</em></li>
</ol>

<!-- SECTION 7, 8, 9 -->
<h1>7. Project Implementation Plan</h1>

<table>
    <thead>
        <tr>
            <th style="width: 70px;">Stage</th>
            <th>Description</th>
            <th style="width: 140px;">Deadline</th>
            <th style="width: 130px;">Responsible Person</th>
        </tr>
    </thead>
    <tbody>
        <tr>
            <td><strong>Stage 1</strong></td>
            <td>Requirements analysis, conceptual design, M1 report, UML & ERD diagrams.</td>
            <td>Week 04 (M1 Checkpoint)</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 2</strong></td>
            <td>Database initialization, Web Service skeleton (Express + TypeScript + JWT).</td>
            <td>Week 05–06</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 3</strong></td>
            <td>NBP API integration, server caching, and wallet business logic.</td>
            <td>Week 07–08 (M2 Prototype)</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 4</strong></td>
            <td>Mobile client UI foundation (React Native Expo, screens, navigation).</td>
            <td>Week 08 (M2 Prototype)</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 5</strong></td>
            <td>Network resiliency engine: 5.0s timeout, exponential retries, local cache.</td>
            <td>Week 09–10</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 6</strong></td>
            <td>Idempotency deduplication engine, double-request prevention, ACID safety.</td>
            <td>Week 11–12</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 7</strong></td>
            <td>Offline mode, status banners, reconnection sync, failure test suite.</td>
            <td>Week 13 (M3 Application)</td>
            <td>Student Team</td>
        </tr>
        <tr>
            <td><strong>Stage 8</strong></td>
            <td>End-to-end integration, user manual, presentation slides, live demo.</td>
            <td>Week 14–15 (M4 Final)</td>
            <td>Student Team</td>
        </tr>
    </tbody>
</table>

<h1>8. Conclusions and Possible Extensions</h1>
<h2>8.1. Summary</h2>
<p>
The conceptual design for the Mobile Currency Exchange System establishes a robust architectural blueprint specifically engineered for unstable mobile networks. By combining client-side local caching with freshness cues, hard 5.0-second request timeouts, safe read retries, and server-side idempotency deduplication, the system guarantees that user balances and exchange transactions remain authoritative and consistent.
</p>

<h2>8.2. Potential Extensions</h2>
<ul>
    <li><strong>Exchange Rate Alert Push Notifications:</strong> Client registers target currency thresholds to receive push alerts via WebSockets or FCM when NBP rates reach favorable values.</li>
    <li><strong>Automated Limit Orders:</strong> Users queue conditional trade intents that execute automatically on the server when exchange rates cross pre-set parameters.</li>
    <li><strong>Biometric Transaction Authorization:</strong> Mobile client authenticates trade executions using device biometric hardware (Fingerprint / FaceID).</li>
    <li><strong>Multi-Region Relational Replication:</strong> High-availability backend replication across cloud zones with automated failover.</li>
</ul>

<h1>9. Sources</h1>
<ol>
    <li><strong>National Bank of Poland (NBP) Web API Documentation:</strong> <code>https://api.nbp.pl/</code></li>
    <li><strong>IETF RFC 9110:</strong> <em>HTTP Semantics</em> (Section 9.2.2 Idempotent Methods), obsoleting RFC 7231.</li>
    <li><strong>IETF Internet-Draft:</strong> <em>The Idempotency-Key HTTP Header Field</em> (<code>draft-ietf-httpapi-idempotency-key-header</code>).</li>
    <li><strong>React Native NetInfo Documentation:</strong> <code>https://github.com/react-native-netinfo/react-native-netinfo</code></li>
    <li><strong>Express Security Best Practices:</strong> <code>https://expressjs.com/en/advanced/best-practice-security.html</code></li>
    <li><strong>SQLite Documentation:</strong> <em>Isolation In SQLite</em>, <code>https://www.sqlite.org/isolation.html</code></li>
</ol>
</body>
</html>
"""

    # Inline the diagrams rendered by scripts/render_diagrams.py
    diagrams_dir = os.path.join(docs_dir, "diagrams")

    def inline_svg(match):
        with open(os.path.join(diagrams_dir, f"{match.group(1)}.svg"), encoding="utf-8") as f:
            return f.read()

    html_content = re.sub(r"\{\{svg:(\w+)\}\}", inline_svg, html_content)

    with open(html_path, "w", encoding="utf-8") as f:
        f.write(html_content)
    print(f"Generated HTML report at: {html_path}")

    chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    edge_path = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
    browser = chrome_path if os.path.exists(chrome_path) else edge_path

    cmd = [
        browser,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_path}",
        f"file:///{html_path.replace(os.sep, '/')}"
    ]

    print("Compiling PDF report...")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if os.path.exists(pdf_path):
        size = os.path.getsize(pdf_path)
        print(f"SUCCESS: M1 Conceptual Design Report PDF generated at: {pdf_path} ({size} bytes)")
    else:
        print(f"ERROR: PDF generation failed. Return code: {res.returncode}, stderr: {res.stderr}")

if __name__ == "__main__":
    main()


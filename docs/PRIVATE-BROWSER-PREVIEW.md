# Private browser preview — GitHub Codespaces (not a production deployment)

This is an optional, owner-operated staging preview. It has **not** been deployed. It uses the existing Node/SQLite app and no additional AI API key. GitHub Codespaces usage may count toward your quota; verify billing and configure a zero-spend budget before creating one.

1. In GitHub, open branch `main` in `jalildrahmane-del/jr-roofing-intelligence`.
2. Select **Code > Codespaces > Create codespace on this branch**. This starts a cloud environment and may consume billable usage; only do this after checking your budget.
3. Open the **Ports** tab. Verify port **3000** visibility is **Private**, not Public. If absent, add port 3000 and set it to Private.
4. In the terminal, run `bash scripts/start-private-preview.sh`. Confirm the private port when prompted and choose your own password if required; never paste it into chat. Open its forwarded HTTPS URL and sign in as `owner`.
5. To review on your phone, open the same private HTTPS URL while signed in to your GitHub account. The Codespace must be running; GitHub may ask you to authenticate again.
6. Stop the Codespace after reviewing to reduce compute usage. Keep a backup before deleting it; the SQLite database lives inside the Codespace and may be lost if the Codespace is deleted.

Security: the built server binds to loopback by default, including when a Codespaces environment is detected. The launcher explicitly enables the private-preview mode only after the owner confirms private port visibility; the server rejects unsupported deployment modes or missing confirmation before opening the database. Local requests must arrive from loopback and use a localhost Host header. Forwarded writes must use the exact HTTPS origin; session cookies on the forwarded host are Secure. The owner confirmation is not a machine-verified private-port attestation: GitHub's private port authentication must enforce actual access and the application does not trust forwarded headers as authentication. **Never make port 3000 Public**. Use fictional data only, and do not treat this as approved production hosting. Do not share a forwarded URL with others expecting it to grant them access: private forwarding is tied to the owner.

Limitations: temporary environment, not always-on hosting, no automatic backups, no shared user-access provisioning, and no production security acceptance. A separate hosting/security design is needed before inviting staff or using real project data.

Issue #58 status: this gate improves the existing owner preview. It does not implement a staged production Access/JWT verifier, managed HTTPS termination, storage-volume controls, or real-data release. These remain separate unverified release criteria. No staging, public tunnel, third-party domain or paid service is provisioned by this code.

## External weather data transfer (disabled by default)

The optional weather forecast is a separate external-data boundary. No
weather lookup is made automatically on opening Workforce or switching
projects. Selecting **Load forecast** or **Refresh forecast** explicitly
acknowledges the disclosure and submits a same-origin JSON POST for the saved
project's postcode, not the device's GPS location. Legacy GET requests are
rejected; links, navigation and browser prefetches cannot trigger a transfer. By default the
server blocks this external lookup before network I/O or serving cached
forecast results.

For a separately approved **synthetic-only** weather exercise, the server
operator would need to set `JR_SYNTHETIC_WEATHER_TRANSFER_CONFIRMED=1` in
the server environment. The browser cannot enable that setting. Do not set
it during the default private preview or use a real project address; the
current application cannot determine whether a postcode is a real customer's
location. A deliberate authorised request with the setting enabled would
transmit the postcode to postcodes.io and the returned coordinates to
Open-Meteo. Server requests reject redirects and apply a timeout. Results
are cached in server memory for 15 minutes (a maximum of 100 keys; expired
entries removed on subsequent lookups). These services' terms, privacy,
external transfer and any charges require separate operator verification
and approval; this gate is not a claim of compliance, consent or production
readiness. No flag has been enabled by this change. Disable the flag and
restart the preview to clear its in-memory cache. Never treat the forecast
as authorisation to work or a substitute for actual site observations and
manufacturer limits.

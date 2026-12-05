# DiscoveryOne on QNAP with Cloudflare Tunnel

Target: `https://d1.csjsecurity.com` on the NAS at `192.168.82.102`.
The expected Linux repository path is
`/share/SSD_Container/DiscoveryOne-Universal-GitHub`; verify it on your NAS.

The default Compose file uses the separate `d1_nas` project with fresh
database, application settings, logs, backups, and upload volumes. The older
`ediscovery_auth` volumes and repo-local runtime folders are not reused or deleted.
Rerunning these commands reuses `d1_nas` storage; it does not reset that new stack.
The base file includes the LAN HTTPS port and a private Caddy HTTPS listener;
the optional overlay adds the outbound Cloudflare connector. No router port
forwarding is needed. Do not forward the NAS administration ports, Docker API,
database, backend, or app port from the Internet.

## 1. Check the NAS and existing installation

Run these Linux commands in the NAS SSH terminal with Docker access:

```sh
cd /share/SSD_Container/DiscoveryOne-Universal-GitHub
uname -m
docker version
docker compose version
docker compose ls
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
free -m
df -h .
```

The base Compose file requires **Compose 2.24.0 or newer** for optional `env_file`
entries. Update Container Station/Compose if needed. Successful image pulls must
confirm support for the NAS CPU, especially the existing ClamAV image. Account
for ClamAV signatures and the frontend build when checking available memory and
disk. Scanner initialization can take several minutes.

This deployment intentionally starts fresh. Use the `d1_nas` project name in all
commands, including Container Station if used later. Before first startup, set
strong `POSTGRES_PASSWORD` and `HEALTHCHECK_SECRET` values in a private repo-root
`.env`. Once the new database exists, retain that file and password for subsequent
starts. PostgreSQL does not change an initialized database password when `.env`
changes. The app generates and persists its own session and encryption keys.
Keep the Cloudflare token out of `.env`, which is passed to several services.

Define a command shortcut in each NAS shell session:

```sh
dc() { docker compose -p d1_nas -f docker-compose.yml -f docker-compose.cloudflare.yml "$@"; }
```

## 2. Validate and start the local app

```sh
docker compose up --build -d
docker compose ps -a
```

Proceed only when each command succeeds. The frontend builds assets once, so
**Exited (0)** is expected. Caddy waits for the build and backend health. The
`e2e` test runner is behind the `test` profile and is omitted from normal startup.
The tunnel remains off until started explicitly using its overlay and profile.

The NAS network probe failed at MTU 1500, succeeded at 1400, and failed again
after restoring 1500. The base file therefore sets MTU 1400 on both DiscoveryOne
bridges. The networks on this NAS have already been recreated and verified with
that setting. If repairing older networks, `prepare-nas-network.sh` replaces only
project-owned networks that have
no attached containers and need the MTU change, then validates Caddy and checks
HTTP/HTTPS downloads. It refuses to detach containers or remove an in-use network.
It does not remove images or volumes or restart Docker.

The backend and frontend build definitions use `network: host`, so dependency
downloads use the NAS network path that passed the connectivity probes. Running
services stay on their MTU-1400 bridges. Normal Compose builds use the standard
builder; no custom builder or resource limits are configured by these files.
Do not use the older `scripts/build-nas.sh` workaround for normal deployment: it
uses the restricted builder and native snapshotter that made builds unusually
slow. Its separate cache is not automatically reused by the standard builder.
Stop an active old-script build before starting the Compose command above.
No pruning or network-preparation script is needed for routine builds.

Open `https://192.168.82.102:48080` on your LAN (substitute your existing
`HTTPS_PORT` if different). The private origin certificate produces a local
browser warning. Complete first-time setup locally if needed; retrieve its code
privately with `dc logs backend | grep 'One-time setup code'`.

Use these values in Setup or the existing application's System settings:

| Setting | Value |
| --- | --- |
| Public app URL | `https://d1.csjsecurity.com` |
| Allowed hosts | `d1.csjsecurity.com`, `192.168.82.102` |
| TLS mode | Self-signed (Caddy internal CA at the origin) |
| TLS common name, if requested | `d1.csjsecurity.com` |

Cloudflare provides the trusted browser-facing certificate. Caddy's separate
origin certificate is verified by the tunnel. The Caddyfile controls actual proxy
TLS; the setup wizard's TLS fields do not rewrite it.

## 3. Export the public origin CA

```sh
mkdir -p deploy/certs/cloudflare-origin
dc cp caddy:/data/caddy/pki/authorities/local/root.crt deploy/certs/cloudflare-origin/root.crt
chmod 755 deploy/certs deploy/certs/cloudflare-origin
chmod 644 deploy/certs/cloudflare-origin/root.crt
```

Only this public certificate goes into the connector. Never copy the CA private
key into this directory. Preserve `caddy-data`; if its CA is regenerated, repeat
the export and restart `cloudflared`.

## 4. Configure Cloudflare

1. Confirm `csjsecurity.com` is an active zone in your Cloudflare account. If DNS
   is hosted elsewhere, inventory and copy all existing records, including mail
   records, before changing nameservers at the registrar. Registration can stay
   with the current registrar.
2. For approved-user access, first create a self-hosted public application for the
   **entire** `d1.csjsecurity.com` hostname in **Zero Trust > Access controls >
   Applications**. Allow only intended email addresses or identity-provider
   groups. Configure an identity provider or email one-time PIN. DiscoveryOne
   still uses its own login and roles.
3. In **Networking > Tunnels**, create a remotely managed tunnel named `d1-nas`.
   Choose Docker and copy only the tunnel token from the install command. Do not
   run that separate command; Compose manages the connector.

If a public DiscoveryOne login page is intended, omit Access only after verifying
local setup and authentication. A tunnel alone does not restrict visitors.

## 5. Save the token and start the connector

Use a **Bash** shell in the repo root on the NAS:

```bash
umask 077
mkdir -p secrets
chmod 700 secrets
if [ -e secrets/cloudflare-tunnel-token ]; then
    printf '%s\n' 'Token already exists; keep it or rotate it deliberately.'
else
    read -r -s -p 'Paste the Cloudflare tunnel token: ' D1_TUNNEL_TOKEN
    printf '\n'
    if [ -n "$D1_TUNNEL_TOKEN" ]; then
        printf '%s' "$D1_TUNNEL_TOKEN" > secrets/cloudflare-tunnel-token
        chmod 444 secrets/cloudflare-tunnel-token
    else
        printf '%s\n' 'Empty token; no file created.'
    fi
    unset D1_TUNNEL_TOKEN
fi
```

The host directory is owner-only (`700`). File mode `444` lets the non-root
connector read its single-file Compose secret mount; other ordinary NAS users
cannot traverse the host directory. `secrets/` and `deploy/certs/` are already
excluded from Git. Keep tokens and setup codes out of chat and tickets.

```sh
test -s secrets/cloudflare-tunnel-token
test -s deploy/certs/cloudflare-origin/root.crt
dc --profile tunnel pull cloudflared
dc --profile tunnel up -d cloudflared
dc --profile tunnel logs --tail=50 cloudflared
```

Proceed only if both `test` commands succeed. Confirm the tunnel is healthy in
Cloudflare. Restrictive firewalls must allow Cloudflare's documented tunnel
destinations on outbound TCP/UDP 7844. The connector is pinned to `2026.10.0`;
`CLOUDFLARED_TAG` in `.env` can select a reviewed newer version.

## 6. Add the hostname route

Under the tunnel's **Routes**, add a **Published application**:

| Setting | Value |
| --- | --- |
| Hostname | `d1.csjsecurity.com` |
| Service URL | `https://caddy:8443` |
| HTTP Host Header | `d1.csjsecurity.com` |
| Origin Server Name | `d1.csjsecurity.com` |
| CA Pool | `/etc/cloudflared/origin-ca/root.crt` |
| Disable TLS certificate verification / No TLS Verify | **Off** |
| Protect with Access | **On**, matching your Access application, for approved users |

Use `caddy`, not `localhost`: the connector is a separate container. Do not publish
port 8443 on the NAS. LAN access still uses port 48080 by default.

For a fully hosted zone, Cloudflare creates the tunnel DNS record when the route
is added. Inspect any existing `d1` record before replacing it. Configure an HTTPS
redirect for this hostname. In **Rules > Redirect Rules**, create and deploy this
Single Redirect:

| Setting | Value |
| --- | --- |
| Rule name | `D1 HTTPS only` |
| Match | Wildcard pattern |
| Request URL | `http://d1.csjsecurity.com/*` |
| Target URL | `https://d1.csjsecurity.com/${1}` |
| Status code | **308**, preserving the HTTP method |
| Preserve query string | **Enabled** |

Use zone-wide **Always Use HTTPS** only if appropriate for the other sites in the
zone. Exclude app/API responses from any custom "Cache Everything" rule.

The Compose backend sets `FORWARDED_ALLOW_IPS=*` for Uvicorn, so it uses Caddy's
`X-Forwarded-Proto: https` when creating redirects and absolute URLs. The app's
separate `TRUST_PROXY_HEADERS` setting only handles client IPs; it does not fix
the ASGI scheme. Uvicorn 0.30.6 does not support CIDR proxy allowlists.

This wildcard trusts **every peer that can reach the backend**, including the
NAS host and containers on its network. Keep backend port 8000 unpublished and
keep untrusted containers off that network. The standalone image retains
Uvicorn's localhost-only trust default; other deployments must configure their
own trusted proxy addresses. The tunnel uses HTTPS to Caddy even for public
HTTP requests, so this backend setting does not replace the edge redirect.

## 7. Verify the live deployment

After `docker compose up --build -d`, verify both transport controls without real
credentials. Do not add `-L`: inspect each redirect before following it.

```sh
curl -sS -D - -o /dev/null \
  'http://d1.csjsecurity.com/api/auth/token/?transport_check=1'
# Expect 308 and Location: https://d1.csjsecurity.com/api/auth/token/?transport_check=1

curl -sS -D - -o /dev/null \
  --data 'username=transport-test&password=dummy-only' \
  'https://d1.csjsecurity.com/api/auth/token/?transport_check=1'
# Expect 307 and Location: https://d1.csjsecurity.com/api/auth/token?transport_check=1

curl -sS -D - \
  --data 'username=transport-test&password=dummy-only' \
  'https://d1.csjsecurity.com/api/auth/token'
# Expect 401 Invalid credentials (or the configured Access/SSO gate).
```

If Cloudflare Access gates the API, perform the origin checks from an approved
session; a redirect to the Access login alone does not verify the origin fix.
Clients must start with HTTPS: an edge redirect cannot encrypt credentials that
a client has already sent in an initial HTTP request.

- From cellular or another external connection, confirm trusted HTTPS, the Access
  gate if configured, and the DiscoveryOne login.
- Sign in, refresh a deep link, sign out, and upload a small file. Confirm ClamAV
  is healthy and audit entries show the actual external client IP.
- With Access enabled, confirm an unapproved identity is blocked.
- Update configured OIDC/Slack callback URLs for the new hostname.
- Whole-site Access also gates DocuSign callbacks and NTP acknowledgement links.
  Configure only the specific integration access needed, keeping endpoint
  signature/token validation. Do not bypass Access for all `/api/*`.
- Check current Cloudflare upload-size and request-timeout limits against your
  large imports and email-conversion jobs.

Offline YAML checks do not establish successful container startup, origin TLS,
authentication, DNS, or external reachability. Perform the live checks above.

## Operations and recovery

If package downloads stall during a NAS build, stop the build and check outbound
connectivity before retrying:

```sh
sh scripts/check-nas-network.sh
```

If host networking succeeds but the tunnel bridge stalls, compare packet sizes
with `sh scripts/check-nas-mtu.sh`. It tests the original MTU, a smaller MTU, and
the original MTU again against one fixed IPv4 address. Only its disposable
container gets `NET_ADMIN`; the script requires the project's bridge network and
does not mount host files or change NAS interfaces. Downloads have individual
timeouts. The script does not persist an MTU change or repair firewall/routing
rules. A failed baseline, successful smaller-MTU test, and failed restored test
support an MTU-related cause; inconsistent results need further diagnosis.

Stop Internet access while keeping the local app running:

```sh
dc --profile tunnel stop cloudflared
```

After reviewing repository updates, rebuild the default project:

```sh
docker compose up --build -d
dc --profile tunnel up -d cloudflared
```

For Caddyfile-only edits, validate and explicitly reload the proxy:

```sh
dc exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
dc exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Use `dc ps -a` and targeted logs for troubleshooting. Back up the database along
with `backend-data` (including encryption keys), `nas-uploads`, `nas-backups`, and
relevant configuration. These volumes belong to the `d1_nas` project. A database
backup alone is insufficient. Preserve
`caddy-data` or re-export its public CA after recovery. Never use `down -v` for
routine updates.

## References

- [Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)
- [Origin TLS settings](https://developers.cloudflare.com/tunnel/reference/origin-parameters/)
- [Tunnel run parameters](https://developers.cloudflare.com/tunnel/reference/run-parameters/)
- [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)
- [Compose environment files](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)

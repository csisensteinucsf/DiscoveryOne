#!/bin/sh
# Small connectivity probes only: no builds, pruning, or network changes.
set -eu

docker image inspect python:3.12-slim >/dev/null

if [ "$#" -eq 0 ]; then
    set -- host d1_nas_default d1_nas_tunnel
fi
d1_probe_failed=0
for d1_probe_network in "$@"; do
    printf '\n--- Network: %s ---\n' "$d1_probe_network"
    if ! docker network inspect "$d1_probe_network" \
        --format 'Driver={{.Driver}} Subnets={{json .IPAM.Config}} Options={{json .Options}}'; then
        printf 'Network is unavailable; skipping its probe.\n'
        d1_probe_failed=1
        continue
    fi

    if docker run --rm -i --pull=never \
        --network "$d1_probe_network" --cpus=0.5 --memory=128m \
        --read-only --cap-drop=ALL --security-opt=no-new-privileges:true \
        python:3.12-slim python -u - <<'PY'
import signal
import socket
import struct
import fcntl
import time
import urllib.request


def timed_out(*_):
    raise TimeoutError("Probe exceeded 10 seconds")


signal.signal(signal.SIGALRM, timed_out)
with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as control:
    for _, name in socket.if_nameindex():
        if name != "lo":
            request = struct.pack("16si", name.encode(), 0).ljust(40, b"\0")
            result = fcntl.ioctl(control, 0x8921, request)
            print(f"Interface {name}: MTU {struct.unpack_from('i', result, 16)[0]}")
failed = False

for scheme in ("http", "https"):
    url = f"{scheme}://deb.debian.org/debian/dists/trixie/InRelease"
    started = time.monotonic()
    signal.alarm(10)
    try:
        with urllib.request.urlopen(url, timeout=7) as response:
            data = response.read()
            if response.status != 200 or not data:
                failed = True
            print(
                f"{scheme}: HTTP {response.status}, {len(data)} bytes, "
                f"{time.monotonic() - started:.1f} seconds"
            )
    except Exception as error:
        failed = True
        print(
            f"{scheme}: FAILED after {time.monotonic() - started:.1f}s: "
            f"{type(error).__name__}: {error}"
        )
    finally:
        signal.alarm(0)
raise SystemExit(1 if failed else 0)
PY
    then
        :
    else
        d1_probe_failed=1
    fi
done

printf '\nProbes complete. No application settings were changed.\n'
exit "$d1_probe_failed"

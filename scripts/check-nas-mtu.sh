#!/bin/sh
# Compare packet sizes inside one disposable container, on this project's bridge.
set -eu

d1_probe_network=d1_nas_tunnel
docker image inspect python:3.12-slim >/dev/null
d1_probe_driver=$(docker network inspect "$d1_probe_network" --format '{{.Driver}}')
if [ "$d1_probe_driver" != bridge ]; then
    printf 'STOP: %s must be a bridge network for this test.\n' "$d1_probe_network"
    exit 1
fi

printf 'Testing %s in a disposable container; allow about one minute.\n' "$d1_probe_network"
printf 'Only the probe container receives NET_ADMIN; no host network or volumes are mounted.\n'

docker run --rm -i --pull=never \
    --network "$d1_probe_network" --cpus=0.5 --memory=128m \
    --read-only --cap-drop=ALL --cap-add=NET_ADMIN \
    --security-opt=no-new-privileges:true \
    python:3.12-slim python -u - <<'PY'
import fcntl
import http.client
import signal
import socket
import ssl
import struct
import time


def timed_out(*_):
    raise TimeoutError("Probe exceeded 8 seconds")


signal.signal(signal.SIGALRM, timed_out)
hostname = "deb.debian.org"
path = "/debian/dists/trixie/InRelease"
interfaces = [name for _, name in socket.if_nameindex() if name != "lo"]
if len(interfaces) != 1:
    raise SystemExit(f"STOP: Expected one container interface; found {interfaces}")
interface = interfaces[0]

with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as control:
    def mtu(value=None):
        request = struct.pack("16si", interface.encode(), value or 0).ljust(40, b"\0")
        result = fcntl.ioctl(control, 0x8921 if value is None else 0x8922, request)
        return struct.unpack_from("i", result, 16)[0]

    original = mtu()
    smaller = 1400 if original > 1400 else 1280
    if original <= smaller:
        raise SystemExit(f"MTU is already {original}; a smaller-MTU test was skipped.")

    signal.alarm(8)
    try:
        address = socket.getaddrinfo(hostname, 443, socket.AF_INET, socket.SOCK_STREAM)[0][4][0]
    finally:
        signal.alarm(0)
    print(f"Interface: {interface}; original MTU: {original}")
    print(f"Fixed IPv4 destination: {hostname} -> {address}; TLS verification enabled")
    context = ssl.create_default_context()
    results = []

    try:
        for label, size in (("baseline", original), ("smaller", smaller), ("restored", original)):
            mtu(size)
            print(f"\n--- {label}: MTU {mtu()} ---")
            phase = []
            for scheme, port in (("http", 80), ("https", 443)):
                started = time.monotonic()
                stage = "TCP connection"
                connection = None
                signal.alarm(8)
                try:
                    connection = socket.create_connection((address, port), timeout=5)
                    if scheme == "https":
                        stage = "TLS handshake"
                        connection = context.wrap_socket(connection, server_hostname=hostname)
                    stage = "HTTP request/response headers"
                    connection.sendall(
                        f"GET {path} HTTP/1.1\r\nHost: {hostname}\r\nConnection: close\r\n\r\n".encode("ascii")
                    )
                    with http.client.HTTPResponse(connection) as response:
                        response.begin()
                        stage = "response body"
                        data = response.read()
                        success = response.status == 200 and len(data) > 0
                        print(f"{scheme}: HTTP {response.status}, {len(data)} bytes, "
                              f"{time.monotonic() - started:.1f} seconds")
                        phase.append(success)
                except Exception as error:
                    print(f"{scheme}: FAILED at {stage} after {time.monotonic() - started:.1f}s: "
                          f"{type(error).__name__}: {error}")
                    phase.append(False)
                finally:
                    signal.alarm(0)
                    if connection is not None:
                        connection.close()
            results.append(phase)
    finally:
        mtu(original)

    print("\nResult: baseline / smaller / restored")
    for index, scheme in enumerate(("http", "https")):
        print(f"{scheme}: " + " / ".join("PASS" if phase[index] else "FAIL" for phase in results))
    print("FAIL / PASS / FAIL supports a packet-size problem; other patterns need further checks.")
PY

printf '\nProbe finished. The temporary container was removed.\n'

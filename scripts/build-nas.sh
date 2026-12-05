#!/bin/sh
# Build only DiscoveryOne images with bounded CPU/RAM and working networking.
set -eu
cd "$(CDPATH= cd "$(dirname "$0")/.." && pwd)"

docker info >/dev/null
docker buildx version
docker compose -p d1_nas -f docker-compose.yml -f docker-compose.cloudflare.yml config --quiet

d1_build_network=d1_nas_build
d1_builder=d1-nas-builder
d1_builder_container=buildx_buildkit_d1-nas-builder0

if ! docker network inspect "$d1_build_network" >/dev/null 2>&1; then
    docker network create --driver bridge \
        --label com.discoveryone.purpose=nas-build \
        --opt com.docker.network.driver.mtu=1400 "$d1_build_network"
fi
d1_network_settings=$(docker network inspect "$d1_build_network" \
    --format '{{.Driver}}|{{index .Labels "com.discoveryone.purpose"}}|{{index .Options "com.docker.network.driver.mtu"}}')
if [ "$d1_network_settings" != 'bridge|nas-build|1400' ]; then
    printf 'STOP: Existing %s does not match the expected build network.\n' "$d1_build_network"
    exit 1
fi

sh scripts/check-nas-network.sh "$d1_build_network"

if ! docker buildx inspect "$d1_builder" >/dev/null 2>&1; then
    docker buildx create --name "$d1_builder" --node d1-nas-builder0 \
        --driver docker-container \
        --driver-opt "network=$d1_build_network" \
        --driver-opt memory=2g --driver-opt memory-swap=2g \
        --driver-opt cpu-period=100000 --driver-opt cpu-quota=100000 \
        --driver-opt restart-policy=no \
        --buildkitd-config deploy/nas/buildkitd.toml
fi
if ! docker buildx inspect --bootstrap "$d1_builder"; then
    printf '\nSTOP: Docker could not start the dedicated builder. No application build was submitted.\n'
    docker ps -a --filter "name=^/$d1_builder_container$" \
        --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
    printf 'For a ZFS mount error, inspect/recreate only this failed builder; do not run a system prune.\n'
    exit 1
fi

# Verify actual limits before submitting work to an existing or new builder.
d1_builder_settings=$(docker inspect "$d1_builder_container" \
    --format '{{.HostConfig.NetworkMode}}|{{.HostConfig.Memory}}|{{.HostConfig.MemorySwap}}|{{.HostConfig.CpuPeriod}}|{{.HostConfig.CpuQuota}}')
if [ "$d1_builder_settings" != 'd1_nas_build|2147483648|2147483648|100000|100000' ]; then
    printf 'STOP: Builder network/resource limits did not match expectations: %s\n' "$d1_builder_settings"
    exit 1
fi

# Stop this builder after success, failure, or Ctrl+C, retaining its build cache.
trap 'docker buildx stop "$d1_builder" >/dev/null 2>&1 || :' 0
trap 'exit 130' INT
trap 'exit 143' TERM

printf '\nChecking downloads inside an actual build step before installing packages.\n'
docker buildx build --builder "$d1_builder" --no-cache \
    --output type=cacheonly --progress plain - <<'DOCKERFILE'
FROM python:3.12-slim
RUN python -u -c 'import signal, urllib.request; signal.alarm(20); [print(scheme, len(urllib.request.urlopen(scheme + "://deb.debian.org/debian/dists/trixie/InRelease", timeout=7).read()), "bytes", flush=True) for scheme in ("http", "https")]'
DOCKERFILE

printf '\nBuilding backend with a 1-CPU quota and 2-GiB memory limit.\n'
docker buildx build --builder "$d1_builder" --load --progress plain \
    --tag d1_nas-backend:latest ./backend

printf '\nBuilding frontend using the same limits.\n'
docker buildx build --builder "$d1_builder" --load --progress plain \
    --tag d1_nas-frontend:latest ./frontend

printf '\nDiscoveryOne images built and loaded. Application containers have not been started.\n'

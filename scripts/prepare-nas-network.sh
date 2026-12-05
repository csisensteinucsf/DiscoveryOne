#!/bin/sh
# Apply the confirmed MTU workaround only to unused DiscoveryOne networks.
set -eu
cd "$(CDPATH= cd "$(dirname "$0")/.." && pwd)"

dc() {
    docker compose -p d1_nas -f docker-compose.yml -f docker-compose.cloudflare.yml "$@"
}

docker info >/dev/null
dc config --quiet
docker image inspect caddy:2 python:3.12-slim >/dev/null

# Check both networks before changing either; never detach any container.
for d1_network_suffix in default tunnel; do
    d1_network="d1_nas_$d1_network_suffix"
    if docker network inspect "$d1_network" >/dev/null 2>&1; then
        d1_owner=$(docker network inspect "$d1_network" --format '{{index .Labels "com.docker.compose.project"}}')
        d1_role=$(docker network inspect "$d1_network" --format '{{index .Labels "com.docker.compose.network"}}')
        d1_driver=$(docker network inspect "$d1_network" --format '{{.Driver}}')
        d1_mtu=$(docker network inspect "$d1_network" --format '{{index .Options "com.docker.network.driver.mtu"}}')
        if [ "$d1_owner" != d1_nas ] || [ "$d1_role" != "$d1_network_suffix" ] || [ "$d1_driver" != bridge ]; then
            printf 'STOP: %s is not the expected DiscoveryOne bridge.\n' "$d1_network"
            exit 1
        fi
        if [ "$d1_mtu" != 1400 ]; then
            d1_attached=$(docker network inspect "$d1_network" --format '{{len .Containers}}')
            if [ "$d1_attached" != 0 ]; then
                printf 'STOP: %s has attached containers. No networks have been changed.\n' "$d1_network"
                docker network inspect "$d1_network" --format '{{range .Containers}}{{println .Name}}{{end}}'
                exit 1
            fi
        fi
    fi
done

for d1_network in d1_nas_default d1_nas_tunnel; do
    if docker network inspect "$d1_network" >/dev/null 2>&1; then
        d1_mtu=$(docker network inspect "$d1_network" --format '{{index .Options "com.docker.network.driver.mtu"}}')
        if [ "$d1_mtu" != 1400 ]; then
            printf 'Replacing unused network %s with the MTU 1400 configuration.\n' "$d1_network"
            docker network rm "$d1_network"
        fi
    fi
done

# Compose creates its networks with the correct labels/configuration hash.
# This runs only the already-pulled Caddy binary to validate its config.
dc run --rm --no-deps --pull never caddy caddy validate \
    --config /etc/caddy/Caddyfile --adapter caddyfile

for d1_network in d1_nas_default d1_nas_tunnel; do
    d1_mtu=$(docker network inspect "$d1_network" --format '{{index .Options "com.docker.network.driver.mtu"}}')
    if [ "$d1_mtu" != 1400 ]; then
        printf 'STOP: %s was not created with MTU 1400.\n' "$d1_network"
        exit 1
    fi
done

sh scripts/check-nas-network.sh d1_nas_default d1_nas_tunnel
printf '\nBoth DiscoveryOne networks passed their download checks.\n'

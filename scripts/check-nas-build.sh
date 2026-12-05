#!/bin/sh
# Read-only process/I/O samples from the dedicated builder. No signals or changes.
set -eu
d1_builder_container=buildx_buildkit_d1-nas-builder0

docker inspect "$d1_builder_container" \
    --format 'Status={{.State.Status}} OOMKilled={{.State.OOMKilled}} Started={{.State.StartedAt}}'

docker exec -i "$d1_builder_container" sh <<'SH'
for sample in 1 2; do
    printf '\n--- Sample %s ---\n' "$sample"
    date -u
    builder_found=0
    installer_found=0
    for process in /proc/[0-9]*; do
        name=$(cat "$process/comm" 2>/dev/null) || continue
        case "$name" in
            buildkitd|python*|pip*|buildkit-runc|runc|gcc|cc1|cc1plus)
                printf '\nProcess %s (PID %s)\n' "$name" "${process##*/}"
                grep -E '^(State|PPid|VmRSS):' "$process/status" 2>/dev/null || :
                cat "$process/io" 2>/dev/null || :
                if [ "$name" = buildkitd ]; then
                    builder_found=1
                    blocked=0
                    for task in "$process"/task/*; do
                        if grep -q '^State:.*D' "$task/status" 2>/dev/null; then
                            blocked=$((blocked + 1))
                            printf 'Blocked thread %s; wait function: ' "${task##*/}"
                            cat "$task/wchan" 2>/dev/null || :
                            printf '\n'
                            cat "$task/stack" 2>/dev/null || :
                        fi
                    done
                    printf 'BuildKit threads in uninterruptible wait: %s\n' "$blocked"
                else
                    installer_found=1
                fi
                ;;
        esac
    done
    if [ "$builder_found" -eq 0 ]; then
        printf '\nNo buildkitd process was visible in this sample.\n'
    fi
    if [ "$installer_found" -eq 0 ]; then
        printf 'No Python, pip, compiler, or runc process was visible in this sample.\n'
    fi
    if [ "$sample" -eq 1 ]; then
        sleep 10
    fi
done
SH

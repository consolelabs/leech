#!/bin/sh
# What launch.c runs when Leech.app starts. Finder gives an app none of the PATH and keys that a shell sets up, so this
# asks the person's shell for them, for 5 seconds at most, and then becomes leech.
here=$(cd "$(dirname "$0")/../MacOS" && pwd)
# sh itself calls the terminal "dumb" when there is none.
if [ "${TERM:-dumb}" = dumb ] && box=$(mktemp -d); then
  # Only this user can read the folder, and it's gone before leech starts.
  LEECH_ENV="$box/env" "${SHELL:-/bin/zsh}" -lic '/bin/sh -c "export -p" > "$LEECH_ENV"; /usr/bin/touch "$LEECH_ENV.done"' </dev/null >/dev/null 2>&1 &
  asked=$! tries=0
  while [ ! -e "$box/env.done" ] && [ $tries -lt 50 ] && kill -0 $asked 2>/dev/null; do sleep 0.1; tries=$((tries + 1)); done
  [ -e "$box/env.done" ] && . "$box/env"
  kill $asked 2>/dev/null
  rm -rf "$box"
  unset LEECH_ENV OLDPWD
fi
exec "$here/leech-desktop" "$@"

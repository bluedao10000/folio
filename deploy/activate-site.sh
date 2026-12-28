#!/usr/bin/env bash
# Invoked over SSH by production.sh. The web root is a bind mount.
set -euo pipefail
stage=$1
site=$2
action=$3
[[ -d $stage && -f $site/index.html && -f $site/folio-assets.html ]] || exit 1
pending="$site/../.folio-pending"
home_pending="$site/.folio-home-pending"
exec 9>"$site/../.folio-site.lock"
flock -w 20 9
install_entry() {
  local name
  for name in index.html folio-assets.html; do
    install -m 0644 "$1/$name" "$site/.$name.next"
    mv -f "$site/.$name.next" "$site/$name"
  done
}
case "$action" in
  activate)
    [[ ! -e $stage/previous && ! -s $pending ]] || exit 1
    mkdir "$stage/previous"
    cp "$site/index.html" "$site/folio-assets.html" "$stage/previous/"
    # Hashed chunks are immutable. Preserve old chunks for open tabs and rollback.
    for asset in "$stage"/assets/*; do
      [[ -f $asset && ! -L $asset ]] || exit 1
      target="$site/assets/${asset##*/}"
      if [[ -e $target ]]; then
        cmp -s "$asset" "$target" || { echo "Asset collision: $target" >&2; exit 1; }
      else
        install -m 0644 "$asset" "$target"
      fi
    done
    systemd-run --quiet --on-active=8m /bin/bash "$stage/activate-site.sh" "$stage" "$site" rollback
    printf '%s\n' "$stage" > "$pending.next"
    mv -f "$pending.next" "$pending"
    # The gateway can see only the site mount. Keep the private stage path outside it.
    printf '1\n' > "$home_pending.next"
    mv -f "$home_pending.next" "$home_pending"
    install_entry "$stage"
    ;;
  commit|rollback)
    if [[ $(cat "$pending" 2>/dev/null || true) != "$stage" ]]; then
      [[ $action == rollback ]] && exit 0
      exit 1
    fi
    if [[ $action == rollback ]]; then
      install_entry "$stage/previous"
      echo "Restored previous entry files" >&2
    else
      cmp "$stage/index.html" "$site/index.html"
      cmp "$stage/folio-assets.html" "$site/folio-assets.html"
    fi
    # Disarm the timer before making the verified or restored entry cacheable.
    : > "$pending"
    rm -f "$home_pending"
    ;;
  *) exit 2 ;;
esac

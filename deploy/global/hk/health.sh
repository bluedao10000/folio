set -eu
probe() {
  curl -fsS --max-time 8 --resolve story2u.xyz:443:127.0.0.1 --cacert /etc/folio-hk/root.pem https://story2u.xyz/healthz | grep -qx ok
}
if ! probe && ! probe; then
  status=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 6 -H 'Host: story2u.xyz' http://127.0.0.1:4380/healthz) || status=000
  case "$status" in
    503)
      # A rejected translation release leaves the last valid snapshot in memory.
      echo "Translation release rejected. Verify the current pointer or roll back before restarting." >&2
      exit 1 ;;
    200) nginx -t && systemctl restart nginx ;;
    *) docker restart folio-hk-reader-1 ;;
  esac
  sleep 4
  probe
fi
openssl x509 -in /etc/folio-hk/tls.pem -checkend 2592000 -noout
test "$(df --output=pcent /var/lib/folio-hk|tail -1|tr -dc 0-9)" -lt 90
systemctl is-active --quiet folio-sync.timer
/opt/folio-hk/node -e 'let s=require("/var/lib/folio-hk/sync.json"); if(s.failures || Date.now()-(s.fullCheck||0)>86400000) throw Error("Translation sync stale or failed")'
curl -fsS --max-time 10 -H 'Host: story2u.xyz' http://127.0.0.1:4380/reader-auth/state >/dev/null

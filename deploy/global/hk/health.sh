set -eu
probe() {
  curl -fsS --max-time 8 --resolve story2u.xyz:443:127.0.0.1 --cacert /etc/folio-hk/root.pem https://story2u.xyz/healthz | grep -qx ok
}
if ! probe && ! probe; then
  if ! curl -fsS --max-time 6 -H 'Host: story2u.xyz' http://127.0.0.1:4380/healthz >/dev/null; then
    docker restart folio-hk-reader-1
  else
    nginx -t && systemctl restart nginx
  fi
  sleep 4
  probe
fi
openssl x509 -in /etc/folio-hk/tls.pem -checkend 2592000 -noout
test "$(df --output=pcent /var/lib/folio-hk|tail -1|tr -dc 0-9)" -lt 90
systemctl is-active --quiet folio-sync.timer
/opt/folio-hk/node -e 'let s=require("/var/lib/folio-hk/sync.json"); if(s.failures || Date.now()-(s.fullCheck||0)>86400000) throw Error("Translation sync stale or failed")'
curl -fsS --max-time 10 -H 'Host: story2u.xyz' http://127.0.0.1:4380/reader-auth/state >/dev/null

"""EDGE-STATUS-01: a home-page burst must not prevent sign-in or change private routes."""
import json


def check_status_limit(conn, site):
    def request(path, method="GET", headers=None):
        conn.request(method, path, b"{}" if method == "POST" else None, headers or {})
        response = conn.getresponse()
        return response.status, response.headers, response.read()

    episode = "/reader-auth/roleplay/harbor-frequency/episode-2"
    route = episode + "/status"
    cast = route + "?characters=pilot%2Ccaptain"
    preview = route + "?preview=1&scene=harbor&character=pilot"
    previous = 0
    checks = (cast, preview, preview, cast)
    for path in checks:
        status, headers, body = request(path)
        assert status == 200 and headers["Cache-Control"] == "private, no-store", (status, headers)
        data = json.loads(body)
        assert data["revision"] > previous, "stale roleplay status"
        previous = data["revision"]
        if path == preview:
            assert data["preview"] == {"id": "harbor", "character": "pilot"}
        else:
            assert data["characters"] == ["pilot"] and "preview" not in data
    assert request(route, "HEAD")[0] == 405
    assert request(route, "POST")[0] == 404

    # Same IP and TLS connection. Stop as soon as the independent read limit is reached.
    for accepted in range(len(checks), 64):
        status, _, _ = request(cast)
        if status == 429:
            break
        assert status == 200, status
    else:
        raise AssertionError("roleplay status did not rate-limit a local burst")
    status, headers, _ = request("/reader-auth/wechat/start", "POST", {
        "Content-Type": "application/json", "Origin": "https://" + site,
    })
    assert status == 200 and "HttpOnly" in headers["Set-Cookie"] and "Secure" in headers["Set-Cookie"], status
    assert request(episode + "/sessions/00000000-0000-4000-8000-000000000002")[0] == 401
    assert request(episode + "/status/extra")[0] == 404
    assert accepted >= 31, "status reads lost the original burst allowance"
    print("PASS EDGE-STATUS-01 roleplay status limit, live previews and independent sign-in")

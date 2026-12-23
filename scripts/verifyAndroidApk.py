import hashlib, json, sys, zipfile
from pathlib import Path

apk = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("dist/CSA-RPG-com-Cartas-0.1.0.apk")
with zipfile.ZipFile(apk) as z:
    root="assets/public/"
    manifest=json.loads(z.read(root+"client-manifest.json"))
    assert manifest["schemaVersion"] == 1
    assert manifest["entry"] == "index.html"
    for f in manifest["files"]:
        data=z.read(root+f["path"])
        assert len(data)==f["bytes"],f["path"]
        assert hashlib.sha256(data).hexdigest()==f["sha256"],f["path"]
    config=z.read(root+"config.js").decode()
    assert '"standalone":true' in config and '"cardArena":true' in config
    assert '"onlineServerPort":null' in config
    assert 'shared/engine/match/MatchHost.js' in [f["path"] for f in manifest["files"]]
    native=json.loads(z.read("assets/capacitor.config.json"))
    assert native["appId"]=="com.csa.rpg.cartas"
    assert native["server"]["androidScheme"]=="https"
    assert "url" not in native["server"]
    print(f"PASS: {len(manifest['files'])} client files verified in actual APK, local WebView origin, no remote bootstrap.")

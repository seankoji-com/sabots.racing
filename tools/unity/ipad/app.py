"""Local checks for the single River Check test product. This file never talks to a device."""
import base64
import datetime
import hashlib
import json
import plistlib
from pathlib import Path
import re
import subprocess

IDENTIFIER = "com.seankoji.rivercheck.b26122801"
DISPLAY = "River Check"


def require(valid, reason):
    if not valid:
        raise RuntimeError(reason)


def command(args):
    return subprocess.check_output([str(a) for a in args], stderr=subprocess.PIPE)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def file_digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def validate_info(info):
    require(info.get("CFBundleIdentifier") == IDENTIFIER, "Unexpected bundle. Refusing to continue.")
    require(info.get("CFBundleDisplayName") == DISPLAY, "Expected the River Check test app.")
    require(info.get("UIDeviceFamily") == [2], "The target must be iPad only.")
    require(info.get("CFBundleSupportedPlatforms") == ["iPhoneOS"], "A real iPad build is required.")
    require(info.get("CFBundlePackageType") == "APPL", "Unexpected product type.")
    require(info.get("CFBundleVersion") == "1", "Unexpected build.")
    require(not info.get("UIBackgroundModes") and not info.get("CFBundleURLTypes"),
            "Background execution and external URL handlers are outside this test.")
    name = info["CFBundleExecutable"]
    require(isinstance(name, str) and Path(name).name == name and name not in ("", ".", ".."),
            "Unexpected app executable.")


def verify_payload(app):
    require(app.suffix == ".app" and app.is_dir() and not app.is_symlink(), "Expected an app directory.")
    for p in app.rglob("*"):
        require(not p.is_symlink(), "Unexpected symlink in test product.")
        require(p.suffix.lower() not in {".app", ".appex", ".xpc", ".p12", ".key", ".pem"},
                "Unexpected nested target or key material.")
    info = plistlib.loads((app / "Info.plist").read_bytes())
    validate_info(info)
    exe = app / info["CFBundleExecutable"]
    require(command(["lipo", "-archs", exe]).strip() == b"arm64", "Expected device arm64.")
    lib = app / "Frameworks/UnityFramework.framework/UnityFramework"
    require(lib.is_file(), "Missing UnityFramework.")
    linked = command(["otool", "-L", lib])
    for framework in (b"/JavaScriptCore.framework/", b"/WebKit.framework/"):
        require(framework in linked, "Missing native framework dependency.")
    root = app / "Data/Raw/RiverCheck"
    plan = read_json(root / "plan.json")
    require(plan["identifier"] == IDENTIFIER and plan["displayName"] == DISPLAY and not plan["quick"],
            "The bundle contains the wrong workload.")
    steps = plan["steps"]
    require(len(steps) == 17 and sum(s["end"] for s in steps) == 815*60, "Expected 17 full-length trials.")
    require(all(s["engine"] == ("three" if i%2 == 0 else "unity") for i, s in enumerate(steps)),
            "The players do not alternate.")
    require([s["number"] for s in steps if s["adaptive"]] == [9], "Wrong adaptive trial.")
    for path in ("index.html", "run.js", "helm.js", "environment/lane-cove.bin", "environment/lane-cove.json", "sailor.glb"):
        require((root / "Web" / path).is_file(), "Incomplete Three.js player.")
    return dict(identifier=IDENTIFIER, name=DISPLAY, build=info["CFBundleVersion"],
                replay=plan["digest"], three=plan["webHash"], native=plan["helmHash"])


def manifest(app):
    return {str(path.relative_to(app)):file_digest(path)
            for path in sorted(app.rglob("*")) if path.is_file()}


def certificates(listing):
    """The certificates in `security find-certificate -a -Z -p` output, each with the name macOS signs by."""
    found = re.findall(r"^SHA-1 hash: ([A-F0-9]{40})$.*?^-----BEGIN CERTIFICATE-----$(.*?)^-----END CERTIFICATE-----$",
                       listing, re.MULTILINE | re.DOTALL)
    return {base64.b64decode(body): name for name, body in found}


def development(profile, device, identities, now):
    # Return only a compatible local signing identity and minimum app-specific
    # entitlements. Never include passwords, private keys or a device list.
    permissions = profile.get("Entitlements", {})
    if (not permissions.get("get-task-allow") or "iOS" not in profile.get("Platform", []) or
            profile.get("ExpirationDate", datetime.datetime.min) <= now or
            device.upper() not in {s.upper() for s in profile.get("ProvisionedDevices", [])}):
        return None
    prefix = profile.get("ApplicationIdentifierPrefix", [])
    team = profile.get("TeamIdentifier", [])
    if len(prefix) != 1 or len(team) != 1:
        return None
    appid = prefix[0] + "." + IDENTIFIER
    allowed = permissions.get("application-identifier", "")
    if allowed != appid and not (allowed.endswith(".*") and appid.startswith(allowed[:-1])):
        return None
    if permissions.get("com.apple.developer.team-identifier") != team[0]:
        return None
    for cert in profile.get("DeveloperCertificates", []):
        identity = identities.get(cert)
        if identity:
            return identity, {"application-identifier": appid, "get-task-allow": True,
                              "com.apple.developer.team-identifier": team[0]}
    return None


def local_profile(device):
    require(re.fullmatch(r"[A-Fa-f0-9]{8}-[A-Fa-f0-9]{16}|[A-Fa-f0-9]{40}", device),
            "Supply the target device identifier locally.")
    index = command(["security", "find-identity", "-v", "-p", "codesigning"]).decode()
    valid = set(re.findall(r'\b([A-F0-9]{40}) "(?:Apple Development|iPhone Developer):', index))
    require(valid, "No valid local Apple Development identity.")
    known = certificates(command(["security", "find-certificate", "-a", "-Z", "-p"]).decode())
    identities = {cert: name for cert, name in known.items() if name in valid}
    now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    eligible = []
    for folder in ("Library/Developer/Xcode/UserData/Provisioning Profiles", "Library/MobileDevice/Provisioning Profiles"):
        for path in (Path.home()/folder).glob("*.mobileprovision"):
            if not path.is_file() or path.is_symlink():
                continue
            profile = plistlib.loads(command(["security", "cms", "-D", "-i", path]))
            match = development(profile, device, identities, now)
            if match:
                eligible.append((profile["ExpirationDate"], path, match))
    require(eligible, "No local development profile covers River Check and this device. Nothing was registered.")
    _, path, (identity, entitlements) = max(eligible, key=lambda row:row[0])
    return path, identity, entitlements

#!/usr/bin/env python3
"""Sign only the isolated, verified River Check build with an existing local profile."""
import argparse
import json
from pathlib import Path
import plistlib
import subprocess
from app import command, local_profile, manifest, read_json, require, verify_payload


def sign(folder, device):
    original = folder / "Unsigned" / "River Check.app"
    stamp = read_json(folder / "product.json")
    require(verify_payload(original) == stamp["app"], "Unexpected app or replay.")
    require(manifest(original) == stamp["files"], "The exported app changed in transit.")
    require(not (original / "embedded.mobileprovision").exists(), "Expected an unsigned test build.")
    destination = folder / "Signed"
    require(not destination.exists(), "Signed already exists. A fresh signing directory is required.")
    profile, identity, entitlements = local_profile(device)
    destination.mkdir()
    app = destination / "River Check.app"
    command(["ditto", original, app])
    rights = destination / "entitlements.plist"
    rights.write_bytes(plistlib.dumps(entitlements))
    (app / "embedded.mobileprovision").write_bytes(profile.read_bytes())
    # Sign only our new copy. Leaf libraries precede their containing frameworks.
    nested = [f for f in app.rglob("*") if f.suffix in {".framework", ".dylib"}]
    for target in sorted(nested, key=lambda p:len(p.parts), reverse=True):
        command(["codesign", "--force", "--sign", identity, "--timestamp=none", target])
    command(["codesign", "--force", "--sign", identity, "--timestamp=none", "--entitlements", rights,
             "--generate-entitlement-der", app])
    command(["codesign", "--verify", "--deep", "--strict", app])
    actual = plistlib.loads(command(["codesign", "--display", "--entitlements", "-", app]))
    require(actual == entitlements, "Unexpected entitlements after signing.")
    require(verify_payload(app) == stamp["app"], "Test product changed during signing.")
    (destination / "verified.json").write_text(json.dumps(stamp["app"],indent=2)+"\n")
    print("Verified local development signature for", stamp["app"]["identifier"])
    print(app)
    print("No device operation was performed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", required=True, help="Local identifier of the intended iPad")
    args = parser.parse_args()
    try:
        sign(Path(__file__).resolve().parent, args.device)
    except subprocess.CalledProcessError as error:
        # Do not expose the identity listing or profile data.
        raise SystemExit(f"{Path(error.cmd[0]).name} exited with status {error.returncode}. Signing stopped.")

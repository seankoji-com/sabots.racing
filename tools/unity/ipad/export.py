#!/usr/bin/env python3
"""Build for a generic iOS destination and prepare an offline signing package."""
import json
from pathlib import Path
import shutil
import subprocess
from app import command, manifest, require, verify_payload


def build():
    work = Path(".artifacts/unity-port/river-check").resolve()
    project = work/"stage-ipad/.artifacts/unity-port/iPad/Unity-iPhone.xcodeproj"
    require(project.is_dir(),"Export the iOS project first.")
    package = work/"River-Check-For-MacBook"
    archive = work/"River-Check-For-MacBook.zip"
    require(not package.exists() and not archive.exists(),"Keep the existing package. Use a fresh export directory.")
    derived = work/"DerivedData"
    with (work/"xcodebuild.log").open("wb") as log:
        subprocess.run(["xcodebuild", "-project", str(project), "-scheme", "Unity-iPhone",
                        "-configuration","Release","-destination","generic/platform=iOS","-jobs","4",
                        "-derivedDataPath",str(derived),"-disableAutomaticPackageResolution","-skipPackageUpdates",
                        "CODE_SIGNING_ALLOWED=NO","CODE_SIGNING_REQUIRED=NO","COMPILER_INDEX_STORE_ENABLE=NO",
                        "ONLY_ACTIVE_ARCH=NO","build"],stdout=log,stderr=subprocess.STDOUT,check=True)
    products = list((derived/"Build/Products/Release-iphoneos").glob("*.app"))
    require(len(products)==1,"Expected exactly one generic iPad output.")
    details = verify_payload(products[0])
    bundle = package/"Unsigned/River Check.app"
    bundle.parent.mkdir(parents=True)
    command(["ditto",products[0],bundle])
    require(verify_payload(bundle)==details,"Copied build differs.")
    for file in ["app.py","sign.py"]:
        shutil.copyfile(Path(__file__).parent/file,package/file)
    (package/"product.json").write_text(json.dumps({"app":details,"files":manifest(bundle)},indent=2)+"\n")
    (package/"Instructions.txt").write_text(
        "River Check is a separate, unsigned development build. It has no installer.\n"
        "From this folder on the signing Mac, run python3 -B sign.py --device followed\n"
        "by the intended iPad identifier. This checks the payload and signs a new copy\n"
        "in Signed using the existing local Apple Development identity and profile.\n"
        "It makes no device calls and no provisioning requests. Stop if the profile\n"
        "does not cover both River Check and this iPad. Keep the Signed folder private.\n"
        "Wait for separate clearance before installing, launching or copying any logs.\n")
    command(["ditto","-c","-k","--sequesterRsrc","--keepParent",package,archive])
    command(["unzip","-tq",archive])
    print("Verified isolated unsigned product",details["identifier"],archive)


if __name__ == "__main__":
    build()

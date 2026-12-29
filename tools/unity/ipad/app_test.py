"""Safety checks on in-memory examples, without a keychain or device."""
import base64
import datetime
import unittest
from app import DISPLAY, IDENTIFIER, certificates, development, validate_info


class ProductTests(unittest.TestCase):
    def test_only_the_isolated_product_passes(self):
        target = dict(CFBundleIdentifier=IDENTIFIER, CFBundleDisplayName=DISPLAY,
                      UIDeviceFamily=[2], CFBundleSupportedPlatforms=["iPhoneOS"],
                      CFBundlePackageType="APPL", CFBundleVersion="1", CFBundleExecutable="River Check")
        validate_info(target)
        for change in (dict(CFBundleIdentifier="com.seankoji.tomtom"), dict(CFBundleDisplayName="sabots.racing"),
                       dict(UIDeviceFamily=[1, 2]), dict(CFBundleSupportedPlatforms=["iPhoneSimulator"]),
                       dict(CFBundleURLTypes=[{}]), dict(UIBackgroundModes=["audio"]),
                       dict(CFBundleExecutable="../SomethingElse")):
            with self.assertRaises(RuntimeError):
                validate_info({**target, **change})

    def test_provision_requires_a_current_device_profile_and_local_development_identity(self):
        now = datetime.datetime(2026, 12, 28)
        certificate = b"unit test"
        identity = "AB" * 20
        listing = "".join(f"SHA-256 hash: {'0' * 64}\nSHA-1 hash: {name}\n-----BEGIN CERTIFICATE-----\n"
                          f"{base64.encodebytes(body).decode()}-----END CERTIFICATE-----\n"
                          for name, body in [("CD" * 20, b"another" * 20), (identity, certificate)])
        self.assertEqual(certificates(listing), {b"another" * 20: "CD" * 20, certificate: identity})
        rights = {"get-task-allow": True, "application-identifier": "TEST."+IDENTIFIER,
                  "com.apple.developer.team-identifier": "TEAM"}
        profile = dict(Platform=["iOS"], Entitlements=rights, TeamIdentifier=["TEAM"],
                       ExpirationDate=now + datetime.timedelta(days=1),
                       ApplicationIdentifierPrefix=["TEST"], ProvisionedDevices=["DEVICE"],
                       DeveloperCertificates=[certificate])

        def eligible(**changes):
            return development({**profile, **changes}, "DEVICE", {certificate: identity}, now)
        self.assertEqual(eligible(), (identity, rights))
        for pattern in ["TEST.*", "TEST.com.seankoji.*"]:
            match = eligible(Entitlements={**rights, "application-identifier": pattern})
            self.assertEqual(match, (identity, rights))
        for change in [{"get-task-allow": False}, {"application-identifier": "TEST.com.seankoji.tomtom"},
                       {"application-identifier": "OTHER.*"}, {"com.apple.developer.team-identifier": "OTHER"}]:
            self.assertIsNone(eligible(Entitlements={**rights, **change}))
        self.assertIsNone(eligible(ExpirationDate=now))
        self.assertIsNone(eligible(DeveloperCertificates=[]))
        self.assertIsNone(eligible(ProvisionedDevices=[]))
        self.assertIsNone(eligible(Platform=["OSX"]))
        self.assertIsNone(development(profile, "DEVICE", {}, now))


if __name__ == "__main__":
    unittest.main()

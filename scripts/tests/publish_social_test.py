#!/usr/bin/env python3
"""Tests for publish_social.py SSL context resolution and media URL normalization."""

import os
import ssl
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import publish_social  # noqa: E402


class PublishSocialTests(unittest.TestCase):
    def test_build_ssl_context_handles_empty_and_invalid_ssl_cert_file(self):
        for env_val in (None, "", "   ", "/nonexistent/ca-bundle.pem"):
            with self.subTest(SSL_CERT_FILE=env_val):
                env_patch = {} if env_val is None else {"SSL_CERT_FILE": env_val}
                removed = ["SSL_CERT_FILE"] if env_val is None else []
                cleaned_env = {k: v for k, v in os.environ.items() if k not in removed}
                cleaned_env.update(env_patch)
                with mock.patch.dict(os.environ, cleaned_env, clear=True):
                    ctx = publish_social._build_ssl_context()
                    self.assertEqual(ctx.verify_mode, ssl.CERT_REQUIRED)
                    self.assertTrue(ctx.check_hostname)
                    with self.assertRaises(urllib.error.HTTPError) as cm:
                        publish_social._urlopen("https://graph.facebook.com/v19.0/me", timeout=10)
                    self.assertEqual(cm.exception.code, 400)
                    cm.exception.close()

    def test_normalize_media_url(self):
        self.assertEqual(publish_social._normalize_media_url(""), "")
        self.assertEqual(
            publish_social._normalize_media_url("/images/blog/gsb-20/garmin-gsb-20-product.jpg"),
            "https://www.rogerwilcoaviation.com/images/blog/gsb-20/garmin-gsb-20-product.jpg",
        )
        self.assertEqual(
            publish_social._normalize_media_url(
                "https://rogerwilcoaviation.com/images/blog/gsb-20/garmin-gsb-20-product.jpg"
            ),
            "https://www.rogerwilcoaviation.com/images/blog/gsb-20/garmin-gsb-20-product.jpg",
        )
        self.assertEqual(
            publish_social._normalize_media_url(
                "https://www.rogerwilcoaviation.com/images/blog/gsb-20/garmin-gsb-20-product.jpg"
            ),
            "https://www.rogerwilcoaviation.com/images/blog/gsb-20/garmin-gsb-20-product.jpg",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
